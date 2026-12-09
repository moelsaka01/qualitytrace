// Text utilities: Atlassian Document Format (ADF) <-> plain text, tokenising, keyword extraction.
// Pure functions only (no Forge imports) so they can be unit tested with `node --test`.

const STOPWORDS = new Set(
  `a about above after again against all also am an and any are as at be because been before being
  below between both but by can could did do does doing down during each few for from further had has
  have having he her here hers him his how i if in into is it its itself just me more most my no nor
  not now of off on once only or other our ours out over own same she should so some such than that
  the their them then there these they this those through to too under until up very was we were what
  when where which while who whom why will with would you your yours
  issue issues problem problems please thanks hi hello team see seen found find report reported reports
  customer customers ticket today yesterday week month day time got get gets one two three also via
  need needs needed still new old using used use per approx around etc may might must shall`
    .split(/\s+/)
    .filter(Boolean),
);

/** Flatten an ADF document (Jira REST v3 rich text) to plain text. Accepts strings too. */
export function adfToText(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(adfToText).join('');
  if (node.type === 'text') return node.text || '';
  if (node.type === 'hardBreak') return '\n';
  const inner = adfToText(node.content || []);
  const blocky = ['paragraph', 'heading', 'listItem', 'codeBlock', 'blockquote', 'tableRow', 'panel'];
  return blocky.includes(node.type) ? `${inner}\n` : inner;
}

/** Build a minimal ADF document from plain text (one paragraph per line). */
export function textToAdf(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  return {
    type: 'doc',
    version: 1,
    content: lines.map((line) =>
      line.trim()
        ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
        : { type: 'paragraph', content: [] },
    ),
  };
}

/** Very small suffix stemmer: enough to match crack/cracks/cracked/cracking. */
export function stem(word) {
  if (/\d/.test(word) || word.length <= 4) return word;
  for (const suffix of ['ations', 'ation', 'ings', 'ing', 'edly', 'ed', 'es', 's']) {
    if (word.endsWith(suffix) && word.length - suffix.length >= 3) {
      const base = word.slice(0, -suffix.length);
      // "es" only after sibilants (boxes, crashes); otherwise strip just "s".
      if (suffix === 'es' && !/(s|x|z|ch|sh)$/.test(base)) continue;
      return base;
    }
  }
  return word;
}

/**
 * Split text into normalised tokens. Identifiers with digits (part numbers, lot codes like
 * "PN-4471-B" or "LOT2291") are kept whole, lower-cased and stripped of punctuation.
 */
export function tokenize(text, { stemming = true } = {}) {
  const out = [];
  const raw = String(text ?? '').toLowerCase().match(/[a-z0-9][a-z0-9\-_/.]*[a-z0-9]|[a-z0-9]/g) || [];
  for (const piece of raw) {
    if (/\d/.test(piece) && /[a-z]/.test(piece)) {
      out.push(piece.replace(/[^a-z0-9]/g, '')); // identifier: keep as one token
      continue;
    }
    for (const word of piece.split(/[\-_/.]+/)) {
      if (!word || STOPWORDS.has(word)) continue;
      if (/^\d+$/.test(word) && word.length < 3) continue; // drop "2", "10" noise; keep "4471"
      if (!/\d/.test(word) && word.length < 3) continue;
      out.push(stemming ? stem(word) : word);
    }
  }
  return out;
}

/**
 * Map each token of `text` (as `tokenize` produces it) to a readable form for display:
 * identifiers as written, upper-cased ("pn4471b" -> "PN-4471-B"), stems as the first full
 * word they came from ("hous" -> "housing").
 */
export function displayForms(text) {
  const forms = new Map();
  const raw = String(text ?? '').match(/[A-Za-z0-9][A-Za-z0-9\-_/.]*[A-Za-z0-9]|[A-Za-z0-9]/g) || [];
  for (const original of raw) {
    const piece = original.toLowerCase();
    if (/\d/.test(piece) && /[a-z]/.test(piece)) {
      const token = piece.replace(/[^a-z0-9]/g, '');
      if (!forms.has(token)) forms.set(token, original.toUpperCase());
      continue;
    }
    for (const word of piece.split(/[\-_/.]+/)) {
      if (!word) continue;
      const token = stem(word);
      if (!forms.has(token)) forms.set(token, word);
    }
  }
  return forms;
}

/** True for tokens that look like identifiers (part numbers, lot codes, drawing numbers). */
export function isIdentifier(token) {
  return /\d/.test(token);
}

/**
 * Pick search keywords for a JQL text query: identifiers first, then the most frequent
 * remaining terms (longer words win ties, since they tend to be more specific).
 * Returns surface forms (not stems): Jira's own search applies its stemming.
 */
export function extractKeywords(text, max = 8) {
  const counts = new Map();
  for (const t of tokenize(text, { stemming: false })) counts.set(t, (counts.get(t) || 0) + 1);
  const terms = [...counts.entries()].sort((a, b) => {
    const idA = isIdentifier(a[0]) ? 1 : 0;
    const idB = isIdentifier(b[0]) ? 1 : 0;
    if (idA !== idB) return idB - idA;
    if (a[1] !== b[1]) return b[1] - a[1];
    return b[0].length - a[0].length;
  });
  return terms.slice(0, max).map(([t]) => t);
}

/**
 * Raw identifiers as written (part numbers, lot and drawing codes such as "PN-4471-B", "CV-2201"),
 * upper-cased and de-duplicated. Jira indexes these as single words, so they must be searched whole.
 */
export function extractIdentifiers(text, max = 4) {
  const found = String(text ?? '').match(/\b[A-Za-z0-9]+(?:[-_.][A-Za-z0-9]+)+\b|\b[A-Za-z]+\d+[A-Za-z0-9]*\b/g) || [];
  const ids = found
    .filter((s) => /\d/.test(s) && /[A-Za-z]/.test(s) && s.length <= 40)
    .map((s) => s.toUpperCase());
  return [...new Set(ids)].slice(0, max);
}

export { STOPWORDS };
