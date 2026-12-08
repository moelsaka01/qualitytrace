// Wires the service to the real Forge product APIs. Calls run as the current user, so the app
// can only read and change what that user is allowed to in Jira and Confluence.

import api, { route } from '@forge/api';
import { createService } from './service.js';

export function forgeService() {
  return createService({
    route,
    requestJira: (path, init) => api.asUser().requestJira(path, init),
    requestConfluence: (path, init) => api.asUser().requestConfluence(path, init),
  });
}
