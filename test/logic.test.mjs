import { test } from 'node:test';
import assert from 'node:assert/strict';

import { adfToText, textToAdf, tokenize, extractKeywords, extractIdentifiers, stem } from '../src/lib/text.js';
import { rankSimilar, countRecent } from '../src/lib/similarity.js';
import { computeRisk, suggestOccurrence, RatingError } from '../src/lib/risk.js';
import { normalizeRecord, disciplineStatus, parseWhys, parseActions, applyFieldUpdate } from '../src/lib/record.js';
import { buildReportHtml, escapeHtml } from '../src/lib/report.js';
import { keywordsToJqlTerms, buildSimilarJql, validateIssueKey } from '../src/lib/service.js';

test('adfToText flattens paragraphs, breaks and nested lists', () => {
  const doc = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Crack on ' }, { type: 'text', text: 'housing' }] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Lot 2291' }] }] }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'a' }, { type: 'hardBreak' }, { type: 'text', text: 'b' }] },
    ],
  };
  assert.equal(adfToText(doc), 'Crack on housing\nLot 2291\n\na\nb\n');
  assert.equal(adfToText(null), '');
  assert.equal(adfToText('plain'), 'plain');
});

test('textToAdf round-trips through adfToText', () => {
  assert.equal(adfToText(textToAdf('one\ntwo')).trim(), 'one\ntwo');
});

test('tokenize keeps identifiers whole, drops stopwords and stems words', () => {
  const tokens = tokenize('Customer reported cracked housings on PN-4471-B, lot 2291, 3 parts');
  assert.ok(tokens.includes('pn4471b'));
  assert.ok(tokens.includes('crack'));
  assert.ok(tokens.includes(stem('housing')));
  assert.equal(stem('housings'), stem('housing'), 'plural and singular must match');
  assert.ok(tokens.includes('2291'));
  assert.ok(!tokens.includes('customer'));
  assert.ok(!tokens.includes('3'));
  assert.equal(stem('cracking'), 'crack');
  assert.equal(stem('boxes'), 'box');
  assert.equal(stem('bus'), 'bus');
});

test('extractKeywords puts identifiers first and returns surface forms', () => {
  const kw = extractKeywords('Porosity in weld seam. Weld porosity found on bracket PN-881. Weld repaired.');
  assert.equal(kw[0], 'pn881');
  assert.ok(kw.includes('weld'));
  assert.ok(kw.includes('porosity'));
});

test('keywordsToJqlTerms converts identifiers to digit runs and builds safe JQL', () => {
  assert.deepEqual(keywordsToJqlTerms(['pn4471b', 'crack', 'lot22']), ['4471', 'crack']);
  const notCapa = '(labels IS EMPTY OR labels NOT IN (qualitytrace))';
  assert.equal(
    buildSimilarJql('QA-1', ['4471', 'crack']),
    `key != QA-1 AND ${notCapa} AND (text ~ "4471" OR text ~ "crack") ORDER BY created DESC`,
  );
  assert.equal(
    buildSimilarJql('QA-1', ['crack'], ['PN-4471-B', 'BAD"ID']),
    `key != QA-1 AND ${notCapa} AND (text ~ "\\"PN-4471-B\\"" OR text ~ "crack") ORDER BY created DESC`,
  );
});

test('validateIssueKey normalises and rejects junk (JQL injection guard)', () => {
  assert.equal(validateIssueKey(' qa-42 '), 'QA-42');
  assert.throws(() => validateIssueKey('QA-1 OR 1=1'));
  assert.throws(() => validateIssueKey(''));
});

test('rankSimilar ranks the true repeat above unrelated incidents', () => {
  const query = 'Cracked housing on PN-4471-B after torque test\nHousing cracked near the boss after assembly torque';
  const candidates = [
    { key: 'QA-10', text: 'Housing crack PN-4471-B at boss, over-torque at station 4', created: '2026-09-01T00:00:00Z' },
    { key: 'QA-11', text: 'Paint blistering on cover panel after salt spray', created: '2026-08-01T00:00:00Z' },
    { key: 'QA-12', text: 'Torque wrench calibration overdue at station 4', created: '2025-01-01T00:00:00Z' },
  ];
  const ranked = rankSimilar(query, candidates);
  assert.equal(ranked[0].key, 'QA-10');
  // Shown as written, not as internal tokens or stems.
  assert.deepEqual(ranked[0].sharedIdentifiers, ['PN-4471-B']);
  assert.ok(ranked[0].sharedTerms.includes('housing'), ranked[0].sharedTerms.join());
  assert.ok(!ranked[0].sharedTerms.some((t) => t === 'hous' || t === 'pn4471b'));
  assert.ok(!ranked.find((r) => r.key === 'QA-11'), 'unrelated paint issue should be filtered out');
  const now = new Date('2026-12-08T00:00:00Z').getTime();
  assert.equal(countRecent(ranked, { now }), ranked.filter((r) => r.key !== 'QA-12').length);
});

test('rankSimilar on the live demo data finds every PN-4471 repeat (regression)', () => {
  const summary = 'Cracked housing PN-4471-B at mounting boss - customer return of lot 2291';
  const query = `${summary}\n${summary}`; // service weighs the summary twice; no description
  const candidates = [
    ['KAN-1', 'Boss crack on PN-4471-A housing field return - wrong torque program after changeover'],
    ['KAN-2', 'Over-torque alarms ignored at station 4 on PN-4471-B housings'],
    ['KAN-3', 'Housing crack on PN-4471-B at boss after assembly torque at station 4'],
    ['KAN-4', 'Paint blistering on cover panel CV-2201 after salt spray test'],
    ['KAN-5', 'Weld porosity on bracket BR-881 from robot cell 2'],
    ['KAN-6', 'Seal leak on pump assembly caused by burr on shaft SH-310 keyway'],
    ['KAN-7', 'Missing torque mark on PN-4471-B fasteners at station 4'],
  ].map(([key, s]) => ({ key, text: `${s}\n${s}`, created: '2026-12-08T00:00:00Z' }));
  const keys = rankSimilar(query, candidates).map((r) => r.key);
  for (const k of ['KAN-1', 'KAN-2', 'KAN-3', 'KAN-7']) assert.ok(keys.includes(k), `${k} should be found, got ${keys}`);
  for (const k of ['KAN-4', 'KAN-5', 'KAN-6']) assert.ok(!keys.includes(k), `${k} should not be found`);
  assert.ok(['KAN-1', 'KAN-3'].includes(keys[0]), `closest match should be a boss crack, got ${keys[0]}`);
});

test('extractIdentifiers keeps part numbers as written', () => {
  assert.deepEqual(extractIdentifiers('Crack on PN-4471-B, lot LOT2291, cover cv-2201; torque 25 Nm at station 4'), [
    'PN-4471-B',
    'LOT2291',
    'CV-2201',
  ]);
});

test('rankSimilar handles empty input', () => {
  assert.deepEqual(rankSimilar('', [{ key: 'A-1', text: 'x' }]), []);
  assert.deepEqual(rankSimilar('weld crack', []), []);
});

test('computeRisk calculates RPN and severity-first priority', () => {
  assert.deepEqual(
    { ...computeRisk({ severity: 9, occurrence: 4, detection: 2 }) },
    { severity: 9, occurrence: 4, detection: 2, rpn: 72, priority: 'High', reason: 'Safety/regulatory severity with a realistic chance of recurrence.' },
  );
  // High RPN alone also triggers High priority.
  assert.equal(computeRisk({ severity: 5, occurrence: 6, detection: 7 }).priority, 'High');
  assert.equal(computeRisk({ severity: 5, occurrence: 4, detection: 5 }).priority, 'Medium');
  assert.equal(computeRisk({ severity: 3, occurrence: 2, detection: 2 }).priority, 'Low');
  assert.equal(computeRisk({ severity: '7', occurrence: '6', detection: '1' }).priority, 'High');
  assert.throws(() => computeRisk({ severity: 0, occurrence: 1, detection: 1 }), RatingError);
  assert.throws(() => computeRisk({ severity: 5.5, occurrence: 1, detection: 1 }), RatingError);
});

test('suggestOccurrence grows with recurrence', () => {
  assert.equal(suggestOccurrence(0), 2);
  assert.equal(suggestOccurrence(1), 4);
  assert.equal(suggestOccurrence(4), 6);
  assert.equal(suggestOccurrence(50), 10);
});

test('parseWhys and parseActions accept bullets, numbering and type prefixes', () => {
  assert.deepEqual(parseWhys('1. Housing cracked\n2) Over-torqued\n- Why 3: Wrong program\n\n'), [
    'Housing cracked',
    'Over-torqued',
    'Wrong program',
  ]);
  assert.deepEqual(parseActions('Containment: Sort stock\nCorrective - Fix torque program\nPreventative: Add poka-yoke\nTrain operators'), [
    { type: 'containment', text: 'Sort stock' },
    { type: 'corrective', text: 'Fix torque program' },
    { type: 'preventive', text: 'Add poka-yoke' },
    { type: 'corrective', text: 'Train operators' },
  ]);
});

test('parseWhys and parseActions split chains and action lists sent as one paragraph', () => {
  assert.deepEqual(
    parseWhys('Why is it cracked? Boss over-stressed. Why over-stressed? Over-torque at station 4. Why not stopped? Alarm can be ignored.'),
    ['Why is it cracked? Boss over-stressed.', 'Why over-stressed? Over-torque at station 4.', 'Why not stopped? Alarm can be ignored.'],
  );
  assert.deepEqual(
    parseActions('Containment: Sort lot 2291. Corrective: Add a PLC interlock at station 4. Preventive action: Update the PFMEA.'),
    [
      { type: 'containment', text: 'Sort lot 2291.' },
      { type: 'corrective', text: 'Add a PLC interlock at station 4.' },
      { type: 'preventive', text: 'Update the PFMEA.' },
    ],
  );
  // A type word inside a sentence is not a new action.
  assert.deepEqual(parseActions('Corrective: make the corrective torque check mandatory.'), [
    { type: 'corrective', text: 'make the corrective torque check mandatory.' },
  ]);
  // Plain sentences that merely contain "why" stay together.
  assert.deepEqual(parseWhys('Operators did not know why the alarm fired'), ['Operators did not know why the alarm fired']);
});

test('normalizeRecord drops junk and disciplineStatus tracks 8D progress', () => {
  const r = normalizeRecord({ team: ' Ana (QE) ', actions: [{ type: 'bogus', text: 'x' }, null, { text: '' }], whys: 'nope' });
  assert.equal(r.team, 'Ana (QE)');
  assert.deepEqual(r.whys, []);
  assert.equal(r.actions.length, 1);
  assert.equal(r.actions[0].type, 'corrective');

  const status = disciplineStatus(r, { hasDescription: true });
  assert.deepEqual(
    status.items.filter((i) => i.done).map((i) => i.id),
    ['D1', 'D2', 'D5'],
  );
  const updated = applyFieldUpdate(r, { closure: 'Closed', evil: 'x', whys: ['a', ''] });
  assert.equal(updated.closure, 'Closed');
  assert.equal(updated.evil, undefined);
  assert.deepEqual(updated.whys, ['a']);
});

test('buildReportHtml escapes user content and includes all 8 disciplines', () => {
  const html = buildReportHtml(
    { key: 'QA-1', summary: 'Crack <script>', description: 'Line 1\nLine & 2', status: 'Open' },
    { rootCause: 'Torque "program" wrong', whys: ['a<b'], actions: [{ type: 'corrective', text: 'Fix', issueKey: 'QA-9' }], risk: computeRisk({ severity: 8, occurrence: 6, detection: 3 }) },
    [{ key: 'QA-0', summary: 'Old crack', score: 0.61, created: '2026-01-02T00:00:00Z' }],
    { generatedAt: '2026-12-08T10:00:00Z' },
  );
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('Crack &lt;script&gt;'));
  assert.ok(html.includes('Line &amp; 2'));
  assert.ok(html.includes('Torque &quot;program&quot; wrong'));
  assert.ok(html.includes('61%'));
  assert.ok(html.includes('(<a href="/browse/QA-9">QA-9</a>)'), 'action task keys link to Jira');
  assert.ok(html.includes('<a href="/browse/QA-0">QA-0</a>'), 'similar incidents link to Jira');
  for (const d of ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8']) assert.ok(html.includes(`<h2>${d} `), d);
  assert.equal(escapeHtml(`<a href="x">'`), '&lt;a href=&quot;x&quot;&gt;&#39;');
});

test('buildReportHtml does not double the "Why?" label when a why is already phrased as a question', () => {
  const html = buildReportHtml(
    { key: 'QA-1', summary: 'Crack', description: '', status: 'Open' },
    { whys: ['Why is it cracked? Over-torque.', 'Torque program was wrong'] },
    [],
    { generatedAt: '2026-12-08T10:00:00Z' },
  );
  assert.ok(html.includes('<li>Why is it cracked? Over-torque.</li>'));
  assert.ok(html.includes('<li>Why? Torque program was wrong</li>'));
  assert.ok(!html.includes('Why? Why'));
});
