// Builds the 8D report as Confluence storage-format XHTML.

import { normalizeRecord, disciplineStatus } from './record.js';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const p = (text) =>
  text && String(text).trim()
    ? String(text)
        .split(/\r?\n/)
        .filter((l) => l.trim())
        .map((l) => `<p>${escapeHtml(l)}</p>`)
        .join('')
    : '<p><em>Not recorded.</em></p>';

const statusMacro = (title, colour) =>
  `<ac:structured-macro ac:name="status"><ac:parameter ac:name="title">${escapeHtml(title)}</ac:parameter>` +
  `<ac:parameter ac:name="colour">${colour}</ac:parameter></ac:structured-macro>`;

const PRIORITY_COLOUR = { High: 'Red', Medium: 'Yellow', Low: 'Green' };

export function reportTitle(issue) {
  return `8D Report - ${issue.key}: ${issue.summary}`.slice(0, 255);
}

/**
 * @param {{key:string, summary:string, description:string, status?:string, url?:string}} issue
 * @param {object} record  8D record
 * @param {{key:string, summary?:string, score:number, status?:string, created?:string}[]} similar
 */
export function buildReportHtml(issue, record, similar = [], { generatedAt = new Date().toISOString() } = {}) {
  const r = normalizeRecord(record);
  const status = disciplineStatus(r, { hasDescription: !!(issue.description && issue.description.trim()) });
  const out = [];

  // Confluence and Jira share the site's host, so a root-relative /browse link works without the site URL.
  const jiraLink = (key, url) =>
    /^[A-Z][A-Z0-9_]+-\d+$/.test(key || '')
      ? `<a href="${escapeHtml(url || `/browse/${key}`)}">${escapeHtml(key)}</a>`
      : escapeHtml(key || '');
  const issueRef = jiraLink(issue.key, issue.url);
  out.push(
    `<p>Incident ${issueRef} &middot; Status: ${escapeHtml(issue.status || 'Unknown')} &middot; ` +
      `8D progress: ${status.completed}/${status.total} &middot; Generated ${escapeHtml(generatedAt.slice(0, 10))} by QualityTrace</p>`,
  );

  out.push('<table><tbody>');
  out.push('<tr><th>Discipline</th><th>Status</th></tr>');
  for (const d of status.items) {
    out.push(
      `<tr><td>${d.id} ${escapeHtml(d.name)}</td><td>${statusMacro(d.done ? 'Done' : 'Open', d.done ? 'Green' : 'Grey')}</td></tr>`,
    );
  }
  out.push('</tbody></table>');

  out.push('<h2>D1 Team</h2>', p(r.team));
  out.push('<h2>D2 Problem description</h2>', `<p><strong>${escapeHtml(issue.summary)}</strong></p>`, p(issue.description));

  out.push('<h3>Risk assessment (FMEA)</h3>');
  if (r.risk) {
    out.push(
      '<table><tbody><tr><th>Severity</th><th>Occurrence</th><th>Detection</th><th>RPN</th><th>Action priority</th></tr>' +
        `<tr><td>${r.risk.severity}</td><td>${r.risk.occurrence}</td><td>${r.risk.detection}</td><td>${r.risk.rpn}</td>` +
        `<td>${statusMacro(r.risk.priority, PRIORITY_COLOUR[r.risk.priority] || 'Grey')}</td></tr></tbody></table>`,
      p(r.risk.reason),
    );
  } else {
    out.push('<p><em>Not scored.</em></p>');
  }

  out.push('<h3>Similar past incidents</h3>');
  if (similar.length) {
    out.push('<table><tbody><tr><th>Issue</th><th>Summary</th><th>Similarity</th><th>Created</th></tr>');
    for (const s of similar) {
      out.push(
        `<tr><td>${jiraLink(s.key, s.url)}</td><td>${escapeHtml(s.summary || '')}</td>` +
          `<td>${Math.round(s.score * 100)}%</td><td>${escapeHtml((s.created || '').slice(0, 10))}</td></tr>`,
      );
    }
    out.push('</tbody></table>');
  } else {
    out.push('<p>No similar incidents found.</p>');
  }

  const actionsOf = (type) => r.actions.filter((a) => a.type === type);
  const actionList = (list) =>
    list.length
      ? `<ul>${list.map((a) => `<li>${escapeHtml(a.text)}${a.issueKey ? ` (${jiraLink(a.issueKey)})` : ''}</li>`).join('')}</ul>`
      : '';

  out.push('<h2>D3 Containment</h2>', r.containment ? p(r.containment) : '', actionList(actionsOf('containment')));
  if (!r.containment && !actionsOf('containment').length) out.push('<p><em>Not recorded.</em></p>');

  out.push('<h2>D4 Root cause</h2>');
  if (r.whys.length) out.push(`<ol>${r.whys.map((w) => `<li>${/^why\b/i.test(w) ? '' : 'Why? '}${escapeHtml(w)}</li>`).join('')}</ol>`);
  out.push(`<p><strong>Root cause:</strong> ${r.rootCause ? escapeHtml(r.rootCause) : '<em>Not yet determined.</em>'}</p>`);
  if (r.escapePoint) out.push(`<p><strong>Escape point:</strong> ${escapeHtml(r.escapePoint)}</p>`);

  out.push('<h2>D5 Corrective actions</h2>', actionList(actionsOf('corrective')) || '<p><em>None yet.</em></p>');
  out.push('<h2>D6 Implement &amp; validate</h2>', p(r.validation));
  out.push('<h2>D7 Prevent recurrence</h2>', r.prevention ? p(r.prevention) : '', actionList(actionsOf('preventive')));
  if (!r.prevention && !actionsOf('preventive').length) out.push('<p><em>Not recorded.</em></p>');
  out.push('<h2>D8 Close &amp; recognise</h2>', p(r.closure));

  return out.join('\n');
}
