import type { NumericRule } from '../schema/types';

// Numeric answers for fill-in-the-blank, the same rules Storyline offers:
// equal, not equal, between (inclusive), greater / less than, and or-equal.

// A learner's typed number. Accepts "1,234.5", " 42 ", "-3", "+7", ".5" and a
// decimal comma when it is the only separator ("3,5"). Anything else is NaN.
export function parseNumber(text: string): number {
  let t = text.trim().replace(/\s+/g, '');
  if (!t) return NaN;
  if (/^[+-]?\d+,\d+$/.test(t) && !/^[+-]?\d{1,3},\d{3}$/.test(t)) t = t.replace(',', '.');
  else t = t.replace(/,(?=\d{3}(\D|$))/g, '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)) return NaN;
  return Number(t);
}

export function checkNumeric(rule: NumericRule, text: string): boolean {
  const n = parseNumber(text);
  if (!Number.isFinite(n)) return false;
  const a = rule.a;
  const b = rule.b ?? rule.a;
  switch (rule.op) {
    case 'eq': return n === a;
    case 'ne': return n !== a;
    case 'between': return n >= Math.min(a, b) && n <= Math.max(a, b);
    case 'gt': return n > a;
    case 'gte': return n >= a;
    case 'lt': return n < a;
    case 'lte': return n <= a;
    default: return false;
  }
}

// The accepted range as [min, max] (either end open), for SCORM 2004 and
// xAPI numeric patterns. null when the rule is not a closed or half-open
// inclusive range (not equal, strict greater / less than).
export function numericRange(rule: NumericRule): [number | null, number | null] | null {
  const b = rule.b ?? rule.a;
  switch (rule.op) {
    case 'eq': return [rule.a, rule.a];
    case 'between': return [Math.min(rule.a, b), Math.max(rule.a, b)];
    case 'gte': return [rule.a, null];
    case 'lte': return [null, rule.a];
    default: return null;
  }
}

export function describeNumeric(rule: NumericRule): string {
  switch (rule.op) {
    case 'eq': return `equal to ${rule.a}`;
    case 'ne': return `not equal to ${rule.a}`;
    case 'between': return `between ${rule.a} and ${rule.b ?? rule.a}`;
    case 'gt': return `greater than ${rule.a}`;
    case 'gte': return `${rule.a} or more`;
    case 'lt': return `less than ${rule.a}`;
    case 'lte': return `${rule.a} or less`;
    default: return '';
  }
}
