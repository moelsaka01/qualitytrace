// FMEA risk scoring: Risk Priority Number (RPN = S x O x D) plus an action priority.
// The priority rules are a simplified reading of the AIAG-VDA approach, which ranks
// severity first, then occurrence, then detection, rather than trusting RPN alone.

export class RatingError extends Error {}

export function parseRating(value, name) {
  const n = typeof value === 'string' ? Number(value.trim()) : value;
  if (!Number.isInteger(n) || n < 1 || n > 10) {
    throw new RatingError(`${name} must be a whole number from 1 to 10 (got ${JSON.stringify(value)})`);
  }
  return n;
}

/**
 * @returns {{severity:number, occurrence:number, detection:number, rpn:number,
 *            priority:'High'|'Medium'|'Low', reason:string}}
 */
export function computeRisk({ severity, occurrence, detection }) {
  const s = parseRating(severity, 'Severity');
  const o = parseRating(occurrence, 'Occurrence');
  const d = parseRating(detection, 'Detection');
  const rpn = s * o * d;

  let priority = 'Low';
  let reason = 'Low severity and occurrence; monitor and act when convenient.';
  if (s >= 9 && o >= 4) {
    priority = 'High';
    reason = 'Safety/regulatory severity with a realistic chance of recurrence.';
  } else if (s >= 9 && d >= 7) {
    priority = 'High';
    reason = 'Safety/regulatory severity and the current controls are unlikely to catch it.';
  } else if (s >= 7 && o >= 6) {
    priority = 'High';
    reason = 'High severity and the failure is recurring.';
  } else if (rpn >= 200) {
    priority = 'High';
    reason = `RPN ${rpn} is at or above the 200 action threshold.`;
  } else if (s >= 9) {
    priority = 'Medium';
    reason = 'Safety/regulatory severity, but occurrence and detection are under control.';
  } else if (rpn >= 100 || (s >= 7 && d >= 7)) {
    priority = 'Medium';
    reason = rpn >= 100 ? `RPN ${rpn} is at or above 100.` : 'High severity with weak detection.';
  }
  return { severity: s, occurrence: o, detection: d, rpn, priority, reason };
}

/**
 * Suggest an occurrence rating from how many similar incidents happened in the last 12 months.
 * The current incident counts as one occurrence.
 */
export function suggestOccurrence(similarInLastYear) {
  const total = (similarInLastYear || 0) + 1;
  if (total <= 1) return 2;
  if (total === 2) return 4;
  if (total === 3) return 5;
  if (total <= 5) return 6;
  if (total <= 8) return 7;
  if (total <= 12) return 8;
  if (total <= 20) return 9;
  return 10;
}
