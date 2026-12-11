import type { Pronunciation } from '../schema/types';

// Pronunciations: words the voice says wrong, and how to spell them so it
// says them right ("SCORM" -> "skorm", "Nguyen" -> "win"). Applied to the
// text the voice reads, never to captions or slide text.
//
// Whole words or phrases only, case-insensitive, longest first so
// "SQL Server" wins over "SQL". Entries with an empty word or sound are
// skipped.
export function applyPronunciations(text: string, list: Pronunciation[] | undefined): string {
  const rules = (list ?? [])
    .map((p) => ({ word: p.word.trim(), sayAs: p.sayAs.trim() }))
    .filter((p) => p.word && p.sayAs)
    .sort((a, b) => b.word.length - a.word.length);
  if (!rules.length) return text;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // \b only works next to word characters; a word that starts or ends with
  // a symbol ("C#", ".NET") is bounded by whitespace or the text's ends.
  const edge = (s: string, start: boolean) => (/\w/.test(start ? s[0] : s[s.length - 1]) ? '\\b' : start ? '(?<=^|\\s)' : '(?=$|\\s)');
  const re = new RegExp(rules.map((r) => `${edge(r.word, true)}${esc(r.word)}${edge(r.word, false)}`).join('|'), 'gi');
  return text.replace(re, (m) => rules.find((r) => r.word.toLowerCase() === m.toLowerCase())?.sayAs ?? m);
}
