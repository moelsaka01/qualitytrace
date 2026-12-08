// End-to-end test of the service against an in-memory fake of the Jira and Confluence REST APIs.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createService, UserError } from '../src/lib/service.js';
import { textToAdf } from '../src/lib/text.js';

const route = (strings, ...values) =>
  strings.reduce((acc, s, i) => acc + s + (i < values.length ? encodeURIComponent(values[i]) : ''), '');

// Like a real fetch Response: an empty body makes json() throw, exactly as Jira's 201/204 replies do.
function response(status, body) {
  const text = body == null ? '' : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
    json: async () => JSON.parse(text),
  };
}

function fakeAtlassian() {
  const issues = new Map();
  const properties = new Map();
  const links = [];
  const pages = [];
  const calls = [];
  let nextId = 100;

  const addIssue = (key, summary, description, created) =>
    issues.set(key, {
      id: String(nextId++),
      key,
      fields: {
        summary,
        description: textToAdf(description),
        created,
        status: { name: 'Open' },
        project: { key: key.split('-')[0], id: '1' },
        issuetype: { name: 'Bug' },
        components: [],
        labels: [],
      },
    });

  addIssue('QA-1', 'Cracked housing PN-4471-B', 'Housing cracked at boss after torque at station 4. Lot 2291.', '2026-12-01T00:00:00Z');
  addIssue('QA-2', 'Housing crack on PN-4471-B', 'Crack at boss, suspected over-torque at station 4.', '2026-07-10T00:00:00Z');
  addIssue('QA-3', 'Paint blistering on cover', 'Salt spray failure on cover panel paint.', '2026-06-01T00:00:00Z');

  async function requestJira(path, init = {}) {
    const method = init.method || 'GET';
    calls.push(`${method} ${path}`);
    const body = init.body ? JSON.parse(init.body) : null;
    let m;
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/properties\/([^/?]+)$/))) {
      const id = `${decodeURIComponent(m[1])}/${m[2]}`;
      if (method === 'PUT') {
        const existed = properties.has(id);
        properties.set(id, body);
        return response(existed ? 200 : 201, null); // Jira replies with an empty body
      }
      return properties.has(id) ? response(200, { key: m[2], value: properties.get(id) }) : response(404, {});
    }
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)\?/))) {
      const issue = issues.get(decodeURIComponent(m[1]));
      return issue ? response(200, issue) : response(404, { errorMessages: ['Issue does not exist'] });
    }
    if (path === '/rest/api/3/search/jql' && method === 'POST') {
      const exclude = body.jql.match(/^key != (\S+)/)[1];
      assert.ok(body.jql.includes('text ~'), 'search must use text search');
      const hideCapa = body.jql.includes('labels NOT IN (qualitytrace)');
      return response(200, {
        issues: [...issues.values()].filter(
          (i) => i.key !== exclude && !(hideCapa && i.fields.labels.includes('qualitytrace')),
        ),
      });
    }
    if ((m = path.match(/^\/rest\/api\/3\/issue\/createmeta\/([^/]+)\/issuetypes$/))) {
      return response(200, { issueTypes: [{ id: '5', name: 'Sub-task', subtask: true }, { id: '7', name: 'Epic' }, { id: '10', name: 'Task' }] });
    }
    if (path === '/rest/api/3/issue' && method === 'POST') {
      assert.equal(body.fields.issuetype.id, '10');
      const key = `QA-${issues.size + 1}`;
      addIssue(key, body.fields.summary, '', '2026-12-08T00:00:00Z');
      issues.get(key).fields.labels = body.fields.labels || [];
      return response(201, { key, id: '999' });
    }
    if (path === '/rest/api/3/issueLink' && method === 'POST') {
      links.push(body);
      return response(201, null);
    }
    return response(500, { message: `unexpected ${method} ${path}` });
  }

  async function requestConfluence(path, init = {}) {
    const method = init.method || 'GET';
    calls.push(`${method} ${path}`);
    if (path.startsWith('/wiki/api/v2/spaces?keys=')) {
      const key = decodeURIComponent(path.split('=')[1]);
      return response(200, { results: key === 'QUAL' ? [{ id: '42', key: 'QUAL' }] : [] });
    }
    if (path === '/wiki/api/v2/pages' && method === 'POST') {
      const body = JSON.parse(init.body);
      if (pages.some((p) => p.title === body.title)) return response(400, { message: 'A page with this title already exists' });
      const page = { id: String(500 + pages.length), ...body };
      pages.push(page);
      return response(200, { id: page.id, _links: { base: 'https://acme.atlassian.net/wiki', webui: `/spaces/QUAL/pages/${page.id}` } });
    }
    return response(500, {});
  }

  return { requestJira, requestConfluence, issues, properties, links, pages, calls };
}

const NOW = () => new Date('2026-12-08T12:00:00Z');

test('full 8D flow: overview, recurrence, risk, root cause, actions, report', async () => {
  const fake = fakeAtlassian();
  const svc = createService({ route, requestJira: fake.requestJira, requestConfluence: fake.requestConfluence, now: NOW });

  const overview = await svc.getOverview('QA-1', { siteUrl: 'https://acme.atlassian.net' });
  assert.equal(overview.issue.summary, 'Cracked housing PN-4471-B');
  assert.equal(overview.issue.url, 'https://acme.atlassian.net/browse/QA-1');
  assert.equal(overview.progress.completed, 1); // only D2 (description)

  const similar = await svc.findSimilar('QA-1');
  assert.equal(similar.similar[0].key, 'QA-2');
  assert.ok(!similar.similar.some((s) => s.key === 'QA-3'));
  assert.equal(similar.recentCount, 1);
  assert.equal(similar.suggestedOccurrence, 4);
  assert.ok(similar.keywords.includes('4471'));

  const risk = await svc.saveRisk('QA-1', { severity: 8, occurrence: similar.suggestedOccurrence, detection: 6 });
  assert.equal(risk.rpn, 192);
  assert.equal(risk.priority, 'Medium');

  await svc.saveRootCause('QA-1', {
    whys: '1. Housing cracked\n2. Over-torqued\n3. Wrong torque program loaded after changeover',
    rootCause: 'Changeover checklist does not verify the torque program',
    escapePoint: 'End-of-line test does not check boss integrity',
  });

  const { created } = await svc.addActions('QA-1', 'Containment: Sort lot 2291\nCorrective: Lock torque program per part number');
  assert.deepEqual(created.map((c) => c.type), ['containment', 'corrective']);
  assert.ok(created.every((c) => /^QA-\d+$/.test(c.issueKey)));
  assert.equal(fake.links.length, 2);
  assert.equal(fake.links[0].outwardIssue.key, 'QA-1');

  // The CAPA tasks mention the same part and station, but they are fixes, not repeats (regression).
  const afterActions = await svc.findSimilar('QA-1');
  const createdKeys = created.map((c) => c.issueKey);
  assert.ok(!afterActions.similar.some((s) => createdKeys.includes(s.key)), 'CAPA tasks must not count as recurrence');
  assert.equal(afterActions.recentCount, 1);

  const record = await svc.saveFields('QA-1', { team: 'Ana (QE), Ben (Prod)' });
  assert.equal(record.whys.length, 3);
  assert.equal(record.actions.length, 2);
  assert.equal(record.risk.rpn, 192);

  const report = await svc.publishReport('QA-1', 'QUAL', { siteUrl: 'https://acme.atlassian.net' });
  assert.equal(report.url, 'https://acme.atlassian.net/wiki/spaces/QUAL/pages/500');
  assert.ok(fake.pages[0].body.value.includes('Changeover checklist'));
  assert.ok(fake.pages[0].body.value.includes('QA-2'), 'report lists the similar incident');

  // Publishing again with the same title falls back to a dated title.
  const again = await svc.publishReport('QA-1', 'QUAL');
  assert.match(again.title, /\(2026-12-08 12:00\)$/);

  const final = await svc.getOverview('QA-1');
  assert.deepEqual(
    final.progress.items.filter((i) => i.done).map((i) => i.id),
    ['D1', 'D2', 'D3', 'D4', 'D5'],
  );
  assert.equal(final.record.report.pageId, '501');
});

test('helpful errors for bad input', async () => {
  const fake = fakeAtlassian();
  const svc = createService({ route, requestJira: fake.requestJira, requestConfluence: fake.requestConfluence, now: NOW });
  await assert.rejects(svc.getOverview('QA-404'), UserError);
  await assert.rejects(svc.getOverview('not a key'), UserError);
  await assert.rejects(svc.publishReport('QA-1', 'NOPE'), /not found/);
  await assert.rejects(svc.addActions('QA-1', '   '), /No actions/);
  await assert.rejects(svc.saveRootCause('QA-1', { whys: 'a', rootCause: ' ' }), /root cause/i);
  await assert.rejects(svc.saveRisk('QA-1', { severity: 11, occurrence: 1, detection: 1 }), /1 to 10/);
  // Nothing was written by the failed calls.
  assert.equal(fake.properties.size, 0);
});
