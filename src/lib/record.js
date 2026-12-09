// The 8D investigation record stored on each Jira issue (as an issue property).

export const RECORD_PROPERTY = 'qualitytrace-record';
export const ACTION_TYPES = ['containment', 'corrective', 'preventive'];
const MAX_TEXT = 4000;
const MAX_WHYS = 7;
const MAX_ACTIONS = 50;

export const DISCIPLINES = [
  { id: 'D1', name: 'Team' },
  { id: 'D2', name: 'Problem description' },
  { id: 'D3', name: 'Containment' },
  { id: 'D4', name: 'Root cause' },
  { id: 'D5', name: 'Corrective actions' },
  { id: 'D6', name: 'Implement & validate' },
  { id: 'D7', name: 'Prevent recurrence' },
  { id: 'D8', name: 'Close & recognise' },
];

export function emptyRecord() {
  return {
    version: 1,
    team: '',
    containment: '',
    risk: null,
    whys: [],
    rootCause: '',
    escapePoint: '',
    actions: [],
    validation: '',
    prevention: '',
    closure: '',
    report: null,
    updatedAt: null,
  };
}

const str = (v) => (typeof v === 'string' ? v.slice(0, MAX_TEXT).trim() : '');

/** Coerce anything read from storage (or sent by a client) into a valid record. */
export function normalizeRecord(input) {
  const base = emptyRecord();
  if (!input || typeof input !== 'object') return base;
  const actions = Array.isArray(input.actions) ? input.actions : [];
  return {
    ...base,
    team: str(input.team),
    containment: str(input.containment),
    risk: input.risk && typeof input.risk === 'object' ? input.risk : null,
    whys: (Array.isArray(input.whys) ? input.whys : []).map(str).filter(Boolean).slice(0, MAX_WHYS),
    rootCause: str(input.rootCause),
    escapePoint: str(input.escapePoint),
    actions: actions
      .filter((a) => a && typeof a === 'object' && str(a.text))
      .slice(0, MAX_ACTIONS)
      .map((a) => ({
        type: ACTION_TYPES.includes(a.type) ? a.type : 'corrective',
        text: str(a.text),
        issueKey: typeof a.issueKey === 'string' ? a.issueKey : null,
        createdAt: typeof a.createdAt === 'string' ? a.createdAt : null,
      })),
    validation: str(input.validation),
    prevention: str(input.prevention),
    closure: str(input.closure),
    report: input.report && typeof input.report === 'object' ? input.report : null,
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : null,
  };
}

/** Which 8D disciplines have content. `hasDescription` reflects the Jira issue description. */
export function disciplineStatus(record, { hasDescription = false } = {}) {
  const r = normalizeRecord(record);
  const has = (type) => r.actions.some((a) => a.type === type);
  const done = {
    D1: !!r.team,
    D2: hasDescription,
    D3: !!r.containment || has('containment'),
    D4: !!r.rootCause,
    D5: has('corrective'),
    D6: !!r.validation,
    D7: !!r.prevention || has('preventive'),
    D8: !!r.closure,
  };
  const items = DISCIPLINES.map((d) => ({ ...d, done: done[d.id] }));
  return { items, completed: items.filter((i) => i.done).length, total: items.length };
}

/** Split a block of text into list lines, dropping bullets and "1." / "Why 2:" style prefixes. */
export function splitLines(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/^\s*(?:(?:[-*•]|\d+[.)]|why\s*\d*\s*[:.)-])\s*)+/i, '')
        .trim(),
    )
    .filter(Boolean);
}

// A chain sent as one paragraph ("Why A? Because B. Why C? Because D.") is split before each
// "Why" that follows the end of a sentence, so each question stays with its answer.
const INLINE_WHY = /(?<=[.!?])\s+(?=why\b)/i;

export function parseWhys(text) {
  return splitLines(String(text ?? '').split(INLINE_WHY).join('\n')).slice(0, MAX_WHYS);
}

const ACTION_TYPE_WORDS = 'containment|corrective|preventive|preventative|immediate|permanent';
const ACTION_PREFIX = new RegExp(`^(${ACTION_TYPE_WORDS})\\s*(?:action)?\\s*[:\\-–]\\s*(.+)$`, 'i');
// Actions sent on one line ("Containment: X. Corrective: Y.") are split before each typed prefix
// that follows the end of a sentence.
const INLINE_ACTION = new RegExp(`(?<=[.;!?])\\s+(?=(?:${ACTION_TYPE_WORDS})\\s*(?:action)?\\s*:)`, 'i');

/** Parse "Corrective: do X" lines into typed actions. Lines without a prefix are corrective. */
export function parseActions(text) {
  return splitLines(String(text ?? '').split(INLINE_ACTION).join('\n')).map((line) => {
    const m = line.match(ACTION_PREFIX);
    if (!m) return { type: 'corrective', text: line };
    const word = m[1].toLowerCase();
    const type =
      word === 'immediate' ? 'containment'
      : word === 'permanent' ? 'corrective'
      : word === 'preventative' ? 'preventive'
      : word;
    return { type, text: m[2].trim() };
  });
}

/** Apply a partial update from the UI. Only known text fields are accepted. */
export function applyFieldUpdate(record, fields) {
  const r = normalizeRecord(record);
  for (const key of ['team', 'containment', 'rootCause', 'escapePoint', 'validation', 'prevention', 'closure']) {
    if (fields && typeof fields[key] === 'string') r[key] = str(fields[key]);
  }
  if (fields && Array.isArray(fields.whys)) r.whys = fields.whys.map(str).filter(Boolean).slice(0, MAX_WHYS);
  return r;
}
