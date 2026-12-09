// Builds the mailto: link for a "send email" action. Returns '' when there
// is no address, so an unfinished action does nothing in the player.
export function mailtoHref(a: { to: string; subject?: string; body?: string }): string {
  const to = (a.to ?? '').trim().replace(/^mailto:/i, '');
  if (!to) return '';
  const q: string[] = [];
  if (a.subject) q.push(`subject=${encodeURIComponent(a.subject)}`);
  if (a.body) q.push(`body=${encodeURIComponent(a.body)}`);
  // Commas separate several addresses; each address keeps its @.
  const addr = to.split(/\s*[,;]\s*/).filter(Boolean).map((x) => encodeURIComponent(x).replace(/%40/g, '@')).join(',');
  return `mailto:${addr}${q.length ? `?${q.join('&')}` : ''}`;
}
