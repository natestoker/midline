import type { BackgroundAudio, BackgroundTrack } from '../schema/types';
import { Edits, attrOf, kidOf, readSpans, textOf } from './xmlSpans';

// Background audio in story.xml:
//   <backgroundAudio noBgAudio="false"><playlists>
//     <bgPlaylist name volPct loop fade dipVol pauseForVid autoPlay>
//       <tracks><bgTrack assetG/></tracks></bgPlaylist></playlists></backgroundAudio>
// A file without one gets it as the last child of story, after curCtx, which
// closes every real file seen. Storyline opened and played it from there.
const yes = (v: string | null | undefined) => v === 'true';

export async function readBackground(story: Element, media: (assetG: string) => Promise<string | null>, nameOf: (assetG: string) => string, note: (msg: string) => void): Promise<BackgroundAudio | undefined> {
  const el = story.getElementsByTagName('backgroundAudio')[0];
  const lists = el ? Array.from(el.getElementsByTagName('bgPlaylist')) : [];
  const list = lists[0];
  if (!list) return undefined;
  if (lists.length > 1) note(`background audio: only the first of ${lists.length} playlists came in`);
  const tracks: BackgroundTrack[] = [];
  for (const [i, t] of Array.from(list.getElementsByTagName('bgTrack')).entries()) {
    const g = t.getAttribute('assetG') ?? '';
    const src = await media(g);
    if (src) tracks.push({ id: `bgt_${i}`, name: nameOf(g) || `Track ${i + 1}`, src });
    else note(`background audio: the file for track ${i + 1} is not in the package`);
  }
  if (!tracks.length) return undefined;
  const vol = Number(list.getAttribute('volPct') ?? 50);
  return {
    tracks,
    volume: Math.max(0, Math.min(1, (Number.isFinite(vol) ? vol : 50) / 100)),
    loop: yes(list.getAttribute('loop')), fade: yes(list.getAttribute('fade')), duck: yes(list.getAttribute('dipVol')),
    pauseForVideo: yes(list.getAttribute('pauseForVid')), autoplay: yes(list.getAttribute('autoPlay')),
    ...(yes(el.getAttribute('noBgAudio')) ? { off: true } : {})
  };
}

export const BACKGROUND_OFF = 'the background audio is switched off in this course, so it was not added to the Storyline file';
export const playlistG = (story: string): string | undefined => /<bgPlaylist [^>]*?\bg="([^"]+)"/.exec(story)?.[1];
export const hasBackground = (story: string): boolean => /<bgPlaylist[\s>]/.test(story);

const settingsOf = (now: BackgroundAudio): Record<string, string> => ({
  volPct: String(Math.round(now.volume * 100)), loop: String(now.loop), fade: String(now.fade), dipVol: String(now.duck),
  pauseForVid: String(now.pauseForVideo), autoPlay: String(now.autoplay)
});
const trackXml = (assetG: string, guid: () => string) => `<bgTrack g="${guid()}" verG="${guid()}" assetG="${assetG}" />`;

function newBackground(now: BackgroundAudio, assetOf: (t: BackgroundTrack) => string | undefined, guid: () => string, listG?: string): string {
  const tracks = now.tracks.map(assetOf).filter((g): g is string => !!g).map((g) => trackXml(g, guid)).join('');
  if (!tracks) return '';
  const set = Object.entries(settingsOf(now)).map(([k, v]) => `${k}="${v}"`).join(' ');
  return `<backgroundAudio g="${guid()}" verG="${guid()}" noBgAudio="false"><playlists><bgPlaylist g="${listG ?? guid()}" verG="${guid()}" name="Playlist 1" ${set}><tracks>${tracks}</tracks></bgPlaylist></playlists></backgroundAudio>`;
}

// `assetOf` gives the asset id of a track that was not in the file. `listG` is
// the playlist's id when it is new, which triggers name.
export function writeBackground(story: string, now: BackgroundAudio | undefined, assetOf: (t: BackgroundTrack) => string | undefined, guid: () => string, listG?: string): string {
  const root = kidOf(readSpans(story).kids.find((s) => s.name === 'story'), 'backgroundAudio');
  const list = kidOf(kidOf(root, 'playlists'), 'bgPlaylist');
  if (!root || !list) {
    const made = now && !now.off ? newBackground(now, assetOf, guid, listG) : '';
    if (!made) return story;
    if (!root) return story.replace(/<\/story>\s*$/, () => `${made}</story>`);
    // Storyline's own element with no playlist in it.
    const e = new Edits(story);
    e.replace(root, made);
    return e.apply();
  }
  const e = new Edits(story);
  const off = String(!now || !!now.off);
  if ((attrOf(story, root, 'noBgAudio') ?? 'false') !== off) e.attrs(root, { noBgAudio: off });
  if (now) {
    const diff = Object.fromEntries(Object.entries(settingsOf(now)).filter(([k, v]) => attrOf(story, list, k) !== v));
    if (Object.keys(diff).length) e.attrs(list, diff);
    const tracks = kidOf(list, 'tracks');
    const had = (tracks?.kids ?? []).map((k) => textOf(story, k));
    const next = now.tracks.map((t) => {
      const i = /^bgt_(\d+)$/.exec(t.id)?.[1];
      if (i !== undefined && had[Number(i)]) return had[Number(i)];
      const g = assetOf(t);
      return g ? trackXml(g, guid) : '';
    }).join('');
    if (tracks && next !== had.join('')) e.inner(tracks, next);
  }
  return e.size ? e.apply() : story;
}
