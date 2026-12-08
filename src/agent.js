// Rovo agent action handlers. Each returns plain text the agent turns into its reply.
// Errors are returned as text (not thrown) so the agent can explain them to the user.

import { forgeService } from './lib/forge.js';
import { UserError } from './lib/service.js';
import { RatingError } from './lib/risk.js';

const service = forgeService();

function resolveIssueKey(payload) {
  const key = (payload?.issueKey || payload?.context?.jira?.issueKey || '').trim();
  if (!key) throw new UserError('No issue given. Ask the user which Jira issue (e.g. QA-42) to work on.');
  return key;
}

function siteUrlOf(payload) {
  const url = payload?.context?.jira?.url;
  if (!url) return undefined;
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}

function action(fn) {
  return async (payload) => {
    try {
      return await fn(payload);
    } catch (e) {
      const expected = e instanceof UserError || e instanceof RatingError;
      if (!expected) console.error(e);
      return `Error: ${e.message}`;
    }
  };
}

const pct = (score) => `${Math.round(score * 100)}%`;

export const getRecord = action(async (payload) => {
  const { issue, record, progress } = await service.getOverview(resolveIssueKey(payload), {
    siteUrl: siteUrlOf(payload),
  });
  return JSON.stringify(
    {
      issue: {
        key: issue.key,
        summary: issue.summary,
        status: issue.status,
        type: issue.issueType,
        components: issue.components,
        created: issue.created,
        description: issue.description.slice(0, 3000),
      },
      eightD: {
        progress: `${progress.completed}/${progress.total}`,
        disciplines: progress.items.map((d) => `${d.id} ${d.name}: ${d.done ? 'done' : 'open'}`),
        team: record.team || null,
        containment: record.containment || null,
        risk: record.risk,
        fiveWhys: record.whys,
        rootCause: record.rootCause || null,
        escapePoint: record.escapePoint || null,
        actions: record.actions,
        validation: record.validation || null,
        prevention: record.prevention || null,
        closure: record.closure || null,
        report: record.report,
      },
    },
    null,
    1,
  );
});

export const findSimilar = action(async (payload) => {
  const result = await service.findSimilar(resolveIssueKey(payload), { siteUrl: siteUrlOf(payload) });
  if (!result.similar.length) {
    return `No similar past incidents were found for ${result.issueKey} (searched for: ${result.keywords.join(', ') || 'no usable terms'}). Suggested FMEA occurrence rating: ${result.suggestedOccurrence}.`;
  }
  const lines = result.similar.map(
    (s) =>
      `- ${s.key} (${pct(s.score)} similar, ${s.status}, created ${(s.created || '').slice(0, 10)}): ${s.summary}` +
      ` | shared terms: ${s.sharedTerms.join(', ')}` +
      (s.sharedIdentifiers.length ? ` | shared part/lot identifiers: ${s.sharedIdentifiers.join(', ')}` : ''),
  );
  return [
    `Similar incidents to ${result.issueKey}: ${result.similar.length} found, ${result.recentCount} in the last 12 months.`,
    `Suggested FMEA occurrence rating from this recurrence: ${result.suggestedOccurrence}/10.`,
    ...lines,
  ].join('\n');
});

export const scoreRisk = action(async (payload) => {
  const key = resolveIssueKey(payload);
  const risk = await service.saveRisk(key, payload);
  return `Saved risk for ${key}: Severity ${risk.severity} x Occurrence ${risk.occurrence} x Detection ${risk.detection} = RPN ${risk.rpn}. Action priority: ${risk.priority}. ${risk.reason}`;
});

export const saveRootCause = action(async (payload) => {
  const key = resolveIssueKey(payload);
  const record = await service.saveRootCause(key, {
    whys: payload.whys,
    rootCause: payload.rootCause,
    escapePoint: payload.escapePoint,
  });
  return `Saved the root cause analysis on ${key} (${record.whys.length} whys). Root cause: ${record.rootCause}`;
});

export const createActions = action(async (payload) => {
  const key = resolveIssueKey(payload);
  const { created, record } = await service.addActions(key, payload.actions);
  return [
    `Created ${created.length} action(s) linked to ${key}:`,
    ...created.map((a) => `- ${a.issueKey || '(not created)'} [${a.type}] ${a.text}`),
    `The incident now has ${record.actions.length} action(s) in total.`,
  ].join('\n');
});

export const publishReport = action(async (payload) => {
  const key = resolveIssueKey(payload);
  const report = await service.publishReport(key, payload.spaceKey, { siteUrl: siteUrlOf(payload) });
  return `Published the 8D report for ${key} to Confluence space ${report.spaceKey}: "${report.title}"${report.url ? ` - ${report.url}` : ''}`;
});
