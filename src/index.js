// Resolver for the Jira issue panel (UI Kit frontend calls these via invoke()).

import Resolver from '@forge/resolver';
import { forgeService } from './lib/forge.js';
import { UserError } from './lib/service.js';
import { RatingError } from './lib/risk.js';

const resolver = new Resolver();
const service = forgeService();

/** Issue key comes from the panel's context, never from the client payload. */
function issueKeyOf(req) {
  const key = req.context?.extension?.issue?.key;
  if (!key) throw new UserError('This panel must be opened from a Jira issue.');
  return key;
}

function siteUrlOf(req) {
  return req.context?.siteUrl || req.payload?.siteUrl || undefined;
}

/** Wrap a handler so the UI gets { ok, data } or { ok:false, error } instead of a thrown error. */
function define(name, fn) {
  resolver.define(name, async (req) => {
    try {
      return { ok: true, data: await fn(req) };
    } catch (e) {
      const expected = e instanceof UserError || e instanceof RatingError;
      if (!expected) console.error(`${name} failed`, e);
      return { ok: false, error: e.message || 'Something went wrong.' };
    }
  });
}

define('getOverview', (req) => service.getOverview(issueKeyOf(req), { siteUrl: siteUrlOf(req) }));
define('findSimilar', (req) => service.findSimilar(issueKeyOf(req), { siteUrl: siteUrlOf(req) }));
define('saveFields', (req) => service.saveFields(issueKeyOf(req), req.payload?.fields || {}));
define('saveRisk', (req) => service.saveRisk(issueKeyOf(req), req.payload || {}));
define('saveRootCause', (req) => service.saveRootCause(issueKeyOf(req), req.payload || {}));
define('addActions', (req) =>
  service.addActions(issueKeyOf(req), req.payload?.actions || [], { createIssues: req.payload?.createIssues !== false }),
);
define('removeAction', (req) => service.removeAction(issueKeyOf(req), Number(req.payload?.index)));
define('publishReport', (req) => service.publishReport(issueKeyOf(req), req.payload?.spaceKey, { siteUrl: siteUrlOf(req) }));

export const handler = resolver.getDefinitions();
