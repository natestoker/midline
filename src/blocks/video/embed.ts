// YouTube and Vimeo addresses play in the platform's own player (an iframe),
// since a <video> element can't load them. Returns null for anything else.
export interface VideoEmbed { kind: 'youtube' | 'vimeo'; id: string; url: string }

export function videoEmbed(src: string, o: { controls?: boolean; autoplay?: boolean; loop?: boolean } = {}): VideoEmbed | null {
  const s = (src ?? '').trim();
  if (!/^https?:\/\//i.test(s)) return null;
  let u: URL;
  try { u = new URL(s); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\./, '');
  let yt: string | null = null;
  if (host === 'youtu.be') yt = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    yt = u.searchParams.get('v') ?? (/^\/(embed|shorts|live)\/([^/?#]+)/.exec(u.pathname)?.[2] ?? null);
  }
  if (yt && /^[\w-]{6,20}$/.test(yt)) {
    const q = new URLSearchParams({ rel: '0', playsinline: '1' });
    if (o.controls === false) q.set('controls', '0');
    if (o.autoplay) { q.set('autoplay', '1'); q.set('mute', '1'); }
    if (o.loop) { q.set('loop', '1'); q.set('playlist', yt); }
    const start = u.searchParams.get('t') ?? u.searchParams.get('start');
    const secs = start ? parseTime(start) : 0;
    if (secs) q.set('start', String(secs));
    return { kind: 'youtube', id: yt, url: `https://www.youtube-nocookie.com/embed/${yt}?${q}` };
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = /\/(?:video\/)?(\d{5,})(?:\/([A-Za-z0-9]{6,}))?/.exec(u.pathname);
    if (!m) return null;
    const q = new URLSearchParams();
    const hash = m[2] ?? u.searchParams.get('h');
    if (hash) q.set('h', hash);
    if (o.controls === false) q.set('controls', '0');
    if (o.autoplay) { q.set('autoplay', '1'); q.set('muted', '1'); }
    if (o.loop) q.set('loop', '1');
    const qs = q.toString();
    return { kind: 'vimeo', id: m[1], url: `https://player.vimeo.com/video/${m[1]}${qs ? `?${qs}` : ''}` };
  }
  return null;
}

// "90", "1m30s", "1h2m3s" -> seconds.
function parseTime(t: string): number {
  if (/^\d+$/.test(t)) return Number(t);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
}
