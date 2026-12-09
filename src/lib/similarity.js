// Ranking of candidate incidents against a query incident.
// TF-IDF cosine similarity over the candidate set, plus a bonus for shared identifiers
// (part numbers, lot codes), because a shared part number is strong evidence of recurrence.

import { tokenize, isIdentifier, displayForms } from './text.js';

const IDENTIFIER_BONUS = 0.15; // per shared identifier, capped below
const MAX_IDENTIFIER_BONUS = 0.3;
const DAY_MS = 24 * 60 * 60 * 1000;

function termFrequencies(tokens) {
  const tf = new Map();
  for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
  return tf;
}

function vectorize(tf, idf) {
  const vec = new Map();
  let norm = 0;
  for (const [term, count] of tf) {
    const w = (1 + Math.log(count)) * (idf.get(term) || 0);
    if (w > 0) {
      vec.set(term, w);
      norm += w * w;
    }
  }
  return { vec, norm: Math.sqrt(norm) };
}

/**
 * @param {string} queryText   text of the incident being investigated
 * @param {{key:string, text:string, created?:string, [k:string]:any}[]} candidates
 * @param {{minScore?:number, limit?:number}} [opts]
 * @returns {{key:string, score:number, sharedTerms:string[], sharedIdentifiers:string[]}[]}
 */
export function rankSimilar(queryText, candidates, { minScore = 0.12, limit = 10 } = {}) {
  const queryTokens = tokenize(queryText);
  if (!queryTokens.length || !candidates?.length) return [];

  const docs = candidates.map((c) => ({ ...c, tf: termFrequencies(tokenize(c.text)) }));
  const queryTf = termFrequencies(queryTokens);

  // Document frequency over query + candidates; smoothed IDF.
  const df = new Map();
  for (const tf of [queryTf, ...docs.map((d) => d.tf)]) {
    for (const term of tf.keys()) df.set(term, (df.get(term) || 0) + 1);
  }
  const n = docs.length + 1;
  const idf = new Map();
  for (const [term, count] of df) idf.set(term, Math.log((n + 1) / (count + 0.5)));

  // Terms that appear only in the query cannot show similarity to anything; with a small candidate
  // set they get the highest IDF and would shrink every score below the threshold. Drop them.
  const sharedQueryTf = new Map([...queryTf].filter(([term]) => df.get(term) > 1));
  const q = vectorize(sharedQueryTf, idf);
  if (q.norm === 0) return [];
  const forms = displayForms(queryText);
  const show = (term) => forms.get(term) || term;

  const results = [];
  for (const doc of docs) {
    const d = vectorize(doc.tf, idf);
    if (d.norm === 0) continue;
    let dot = 0;
    const shared = [];
    for (const [term, w] of q.vec) {
      const dw = d.vec.get(term);
      if (dw) {
        dot += w * dw;
        shared.push({ term, weight: w * dw });
      }
    }
    if (!shared.length) continue;
    const sharedIdentifiers = shared.map((s) => s.term).filter(isIdentifier);
    const bonus = Math.min(MAX_IDENTIFIER_BONUS, sharedIdentifiers.length * IDENTIFIER_BONUS);
    const score = Math.min(1, dot / (q.norm * d.norm) + bonus);
    if (score < minScore) continue;
    const { tf, ...rest } = doc;
    results.push({
      ...rest,
      score: Math.round(score * 100) / 100,
      sharedTerms: shared
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 5)
        .map((s) => show(s.term)),
      sharedIdentifiers: sharedIdentifiers.map(show),
    });
  }
  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Count ranked incidents created within `days` of `now` (recurrence window). */
export function countRecent(ranked, { days = 365, now = Date.now() } = {}) {
  return ranked.filter((r) => r.created && now - new Date(r.created).getTime() <= days * DAY_MS).length;
}
