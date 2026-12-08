// Business logic shared by the issue panel (resolver) and the Rovo agent actions.
// All product API access goes through injected `deps` so this module can be tested without Forge:
//   deps.route            tagged template that builds a safe product path (Forge `route`)
//   deps.requestJira      (path, init) => Promise<Response-like>
//   deps.requestConfluence(path, init) => Promise<Response-like>
//   deps.now              () => Date   (optional)

import { adfToText, textToAdf, extractKeywords, extractIdentifiers, isIdentifier } from './text.js';
import { rankSimilar, countRecent } from './similarity.js';
import { computeRisk, suggestOccurrence } from './risk.js';
import {
  RECORD_PROPERTY,
  normalizeRecord,
  disciplineStatus,
  applyFieldUpdate,
  parseWhys,
  parseActions,
  ACTION_TYPES,
} from './record.js';
import { buildReportHtml, reportTitle } from './report.js';

export class UserError extends Error {}

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
const SPACE_KEY = /^~?[A-Za-z0-9_-]{1,255}$/;
const ISSUE_FIELDS = ['summary', 'description', 'status', 'created', 'project', 'issuetype', 'components', 'labels'];
const JSON_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };
const CAPA_LABEL = 'qualitytrace';

export function validateIssueKey(key) {
  const k = String(key ?? '').trim().toUpperCase();
  if (!ISSUE_KEY.test(k)) throw new UserError(`"${key}" is not a valid Jira issue key (expected something like QA-42).`);
  return k;
}

async function check(res, what) {
  if (res.ok) {
    // Several Jira endpoints (issue properties, issue links) answer 200/201 with an empty body.
    const text = await res.text();
    return text.trim() ? JSON.parse(text) : null;
  }
  let detail = '';
  try {
    const body = JSON.parse(await res.text());
    detail = [...(body.errorMessages || []), ...Object.values(body.errors || {}), body.message, body.title]
      .filter(Boolean)
      .join('; ');
  } catch {
    /* body was not JSON */
  }
  const err = new Error(`${what} failed (HTTP ${res.status})${detail ? `: ${detail}` : ''}`);
  err.status = res.status;
  throw err;
}

/** Turn identifiers like "pn4471b" into searchable digit runs ("4471"); keep plain words. */
export function keywordsToJqlTerms(keywords) {
  const terms = new Set();
  for (const k of keywords) {
    if (isIdentifier(k)) {
      for (const run of k.match(/\d{3,}/g) || []) terms.add(run);
    } else if (/^[a-z0-9]+$/.test(k)) {
      terms.add(k);
    }
  }
  return [...terms].slice(0, 8);
}

/** Identifiers are searched as exact phrases; only [A-Z0-9_.-] survive, so they are JQL-safe. */
export function buildSimilarJql(issueKey, terms, identifiers = []) {
  const safeIds = identifiers.filter((id) => /^[A-Z0-9_.-]+$/.test(id));
  const clauses = [
    ...safeIds.map((id) => `text ~ "\\"${id}\\""`),
    ...terms.map((t) => `text ~ "${t}"`),
  ].join(' OR ');
  // CAPA tasks this app creates carry the "qualitytrace" label: they describe the fix, not a repeat
  // of the defect, so they must never count as recurrence.
  return `key != ${issueKey} AND (labels IS EMPTY OR labels NOT IN (${CAPA_LABEL})) AND (${clauses}) ORDER BY created DESC`;
}

function issueText(issue) {
  // Summary is repeated to weigh it more than the (often long, noisy) description.
  return [issue.summary, issue.summary, issue.description, ...(issue.components || []), ...(issue.labels || [])].join('\n');
}

function mapIssue(raw, siteUrl) {
  const f = raw.fields || {};
  return {
    key: raw.key,
    id: raw.id,
    summary: f.summary || '',
    description: adfToText(f.description).trim(),
    status: f.status?.name || '',
    created: f.created || null,
    projectKey: f.project?.key || raw.key.split('-')[0],
    projectId: f.project?.id || null,
    issueType: f.issuetype?.name || '',
    components: (f.components || []).map((c) => c.name),
    labels: f.labels || [],
    url: siteUrl ? `${siteUrl.replace(/\/$/, '')}/browse/${raw.key}` : null,
  };
}

export function createService(deps) {
  const { route } = deps;
  const now = deps.now || (() => new Date());
  const jira = (path, init = {}) => deps.requestJira(path, { headers: JSON_HEADERS, ...init });
  const confluence = (path, init = {}) => deps.requestConfluence(path, { headers: JSON_HEADERS, ...init });

  async function getIssue(issueKey, siteUrl) {
    const key = validateIssueKey(issueKey);
    const res = await jira(route`/rest/api/3/issue/${key}?fields=${ISSUE_FIELDS.join(',')}`);
    if (res.status === 404) throw new UserError(`Issue ${key} was not found, or you do not have permission to view it.`);
    return mapIssue(await check(res, `Reading issue ${key}`), siteUrl);
  }

  async function getRecord(issueKey) {
    const res = await jira(route`/rest/api/3/issue/${issueKey}/properties/${RECORD_PROPERTY}`);
    if (res.status === 404) return normalizeRecord(null);
    const body = await check(res, `Reading the 8D record of ${issueKey}`);
    return normalizeRecord(body?.value);
  }

  async function saveRecord(issueKey, record) {
    const value = { ...normalizeRecord(record), updatedAt: now().toISOString() };
    const res = await jira(route`/rest/api/3/issue/${issueKey}/properties/${RECORD_PROPERTY}`, {
      method: 'PUT',
      body: JSON.stringify(value),
    });
    await check(res, `Saving the 8D record of ${issueKey}`);
    return value;
  }

  async function findSimilar(issueKey, { siteUrl, issue: knownIssue } = {}) {
    const issue = knownIssue || (await getIssue(issueKey, siteUrl));
    const keywords = extractKeywords(`${issue.summary}\n${issue.summary}\n${issue.description}`, 10);
    const terms = keywordsToJqlTerms(keywords);
    const identifiers = extractIdentifiers(`${issue.summary}\n${issue.description}`);
    if (!terms.length && !identifiers.length) {
      return { issueKey: issue.key, keywords, similar: [], recentCount: 0, suggestedOccurrence: suggestOccurrence(0) };
    }
    const res = await jira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      body: JSON.stringify({
        jql: buildSimilarJql(issue.key, terms, identifiers),
        fields: ISSUE_FIELDS,
        maxResults: 50,
      }),
    });
    const body = await check(res, 'Searching for similar incidents');
    const candidates = (body.issues || []).map((raw) => {
      const c = mapIssue(raw, siteUrl);
      return { ...c, text: issueText(c) };
    });
    const ranked = rankSimilar(issueText(issue), candidates, { limit: 10 }).map(
      ({ text, description, ...rest }) => rest,
    );
    const recentCount = countRecent(ranked, { now: now().getTime() });
    return {
      issueKey: issue.key,
      keywords: [...identifiers, ...terms],
      similar: ranked,
      recentCount,
      suggestedOccurrence: suggestOccurrence(recentCount),
    };
  }

  async function getOverview(issueKey, { siteUrl } = {}) {
    const issue = await getIssue(issueKey, siteUrl);
    const record = await getRecord(issue.key);
    return {
      issue,
      record,
      progress: disciplineStatus(record, { hasDescription: !!issue.description }),
    };
  }

  async function updateRecord(issueKey, mutate) {
    const key = validateIssueKey(issueKey);
    const record = await getRecord(key);
    const next = await mutate(record);
    return saveRecord(key, next);
  }

  async function saveFields(issueKey, fields) {
    return updateRecord(issueKey, (r) => applyFieldUpdate(r, fields));
  }

  async function saveRisk(issueKey, ratings) {
    const risk = computeRisk(ratings); // throws RatingError on bad input
    const saved = await updateRecord(issueKey, (r) => ({ ...r, risk: { ...risk, updatedAt: now().toISOString() } }));
    return saved.risk;
  }

  async function saveRootCause(issueKey, { whys, rootCause, escapePoint }) {
    const whyList = Array.isArray(whys) ? whys : parseWhys(whys);
    if (!String(rootCause ?? '').trim()) throw new UserError('A root cause statement is required.');
    return updateRecord(issueKey, (r) =>
      applyFieldUpdate(r, {
        whys: whyList,
        rootCause: String(rootCause),
        ...(typeof escapePoint === 'string' ? { escapePoint } : {}),
      }),
    );
  }

  async function pickIssueType(projectKey) {
    const res = await jira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`);
    const body = await check(res, `Reading issue types of project ${projectKey}`);
    const types = (body.issueTypes || body.values || []).filter((t) => !t.subtask);
    const preferred = types.find((t) => /^task$/i.test(t.name)) || types.find((t) => !/epic/i.test(t.name));
    if (!preferred) throw new UserError(`Project ${projectKey} has no issue type that can hold a CAPA action.`);
    return preferred.id;
  }

  async function createActionIssue(parent, issueTypeId, action) {
    const label = action.type[0].toUpperCase() + action.type.slice(1);
    const res = await jira(route`/rest/api/3/issue`, {
      method: 'POST',
      body: JSON.stringify({
        fields: {
          project: { key: parent.projectKey },
          issuetype: { id: issueTypeId },
          summary: `[${label}] ${action.text}`.slice(0, 250),
          description: textToAdf(
            `${label} action from the 8D investigation of ${parent.key} (${parent.summary}).\n\n${action.text}`,
          ),
          labels: [CAPA_LABEL, `capa-${action.type}`],
        },
      }),
    });
    const created = await check(res, `Creating the ${action.type} action`);
    // Link back to the incident. A missing "Relates" link type should not lose the created task.
    try {
      const link = await jira(route`/rest/api/3/issueLink`, {
        method: 'POST',
        body: JSON.stringify({
          type: { name: 'Relates' },
          inwardIssue: { key: created.key },
          outwardIssue: { key: parent.key },
        }),
      });
      await check(link, `Linking ${created.key} to ${parent.key}`);
    } catch (e) {
      console.warn(e.message);
    }
    return created.key;
  }

  /** @param {string|{type:string,text:string}[]} actions */
  async function addActions(issueKey, actions, { createIssues = true } = {}) {
    const list = (typeof actions === 'string' ? parseActions(actions) : actions || [])
      .map((a) => ({ type: ACTION_TYPES.includes(a.type) ? a.type : 'corrective', text: String(a.text ?? '').trim() }))
      .filter((a) => a.text);
    if (!list.length) throw new UserError('No actions given. Send one action per line, e.g. "Corrective: add a torque check".');
    if (list.length > 10) throw new UserError('Create at most 10 actions at a time.');

    const issue = await getIssue(issueKey);
    const typeId = createIssues ? await pickIssueType(issue.projectKey) : null;
    const created = [];
    for (const action of list) {
      const key = createIssues ? await createActionIssue(issue, typeId, action) : null;
      created.push({ ...action, issueKey: key, createdAt: now().toISOString() });
    }
    const record = await updateRecord(issue.key, (r) => ({ ...r, actions: [...r.actions, ...created] }));
    return { created, record };
  }

  async function removeAction(issueKey, index) {
    return updateRecord(issueKey, (r) => ({ ...r, actions: r.actions.filter((_, i) => i !== index) }));
  }

  async function getSpaceId(spaceKey) {
    const keyStr = String(spaceKey ?? '').trim();
    if (!SPACE_KEY.test(keyStr)) throw new UserError(`"${spaceKey}" is not a valid Confluence space key.`);
    const res = await confluence(route`/wiki/api/v2/spaces?keys=${keyStr}`);
    const body = await check(res, `Looking up Confluence space ${keyStr}`);
    const space = (body.results || [])[0];
    if (!space) throw new UserError(`Confluence space "${keyStr}" was not found, or you cannot see it.`);
    return space.id;
  }

  async function createPage(spaceId, title, html) {
    return confluence(route`/wiki/api/v2/pages`, {
      method: 'POST',
      body: JSON.stringify({ spaceId, status: 'current', title, body: { representation: 'storage', value: html } }),
    });
  }

  async function publishReport(issueKey, spaceKey, { siteUrl } = {}) {
    const issue = await getIssue(issueKey, siteUrl);
    const [record, similar, spaceId] = await Promise.all([
      getRecord(issue.key),
      findSimilar(issue.key, { siteUrl, issue }).catch(() => ({ similar: [] })),
      getSpaceId(spaceKey),
    ]);
    const html = buildReportHtml(issue, record, similar.similar, { generatedAt: now().toISOString() });
    let title = reportTitle(issue);
    let res = await createPage(spaceId, title, html);
    if (res.status === 400 || res.status === 409) {
      // Most likely a page with this title already exists in the space: publish a dated revision.
      title = `${title.slice(0, 230)} (${now().toISOString().slice(0, 16).replace('T', ' ')})`;
      res = await createPage(spaceId, title, html);
    }
    const page = await check(res, 'Publishing the 8D report');
    const links = page._links || {};
    const url = links.webui ? `${links.base || (siteUrl ? `${siteUrl.replace(/\/$/, '')}/wiki` : '')}${links.webui}` : null;
    const report = { pageId: page.id, title, url, spaceKey: String(spaceKey).trim(), publishedAt: now().toISOString() };
    await updateRecord(issue.key, (r) => ({ ...r, report }));
    return report;
  }

  return {
    getIssue,
    getRecord,
    getOverview,
    findSimilar,
    saveFields,
    saveRisk,
    saveRootCause,
    addActions,
    removeAction,
    publishReport,
  };
}
