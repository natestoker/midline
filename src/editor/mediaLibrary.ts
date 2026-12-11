// Free media library: search Openverse for pictures the author may use, and
// a short list of other free sites. Pure helpers only; the dialog does the
// fetching. Nothing here runs in the player.
import type { Block, ImageProps, Project } from '../schema/types';

export interface MediaHit {
  id: string;
  title: string;
  creator: string;
  creatorUrl: string;
  url: string;       // the full picture, on the site that hosts it
  thumb: string;     // a small copy served by Openverse
  page: string;      // where the picture lives, for the credit
  license: string;   // cc0, pdm, by, by-sa ...
  licenseVersion: string;
  licenseUrl: string;
  width: number;
  height: number;
}

// 'free' = no credit needed (CC0 and public domain).
// 'credit' = also pictures that may be used and changed, even in paid work,
// as long as the maker is credited (CC BY and CC BY-SA).
export type LicenseChoice = 'free' | 'credit';

export const OPENVERSE = 'https://api.openverse.org/v1/images/';
export const PAGE_SIZE = 20; // the most Openverse gives without an account

export function searchUrl(query: string, choice: LicenseChoice, page = 1): string {
  const p = new URLSearchParams();
  p.set('q', query.trim());
  p.set('license', choice === 'free' ? 'cc0,pdm' : 'cc0,pdm,by,by-sa');
  p.set('page_size', String(PAGE_SIZE));
  p.set('page', String(Math.max(1, Math.floor(page))));
  return `${OPENVERSE}?${p.toString()}`;
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : 0);
const web = (v: unknown) => { const s = str(v); return /^https:\/\//i.test(s) ? s : ''; };

// Reads a search answer. Anything that is not a usable picture is dropped,
// so a changed or odd answer gives fewer results and not a broken dialog.
export function readResults(json: unknown): { hits: MediaHit[]; total: number; pages: number } {
  const o = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  const list = Array.isArray(o.results) ? o.results : [];
  const hits: MediaHit[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const url = web(r.url);
    const id = str(r.id);
    const license = str(r.license).toLowerCase();
    if (!url || !id || !license) continue;
    hits.push({
      id,
      title: str(r.title) || 'Untitled',
      creator: str(r.creator),
      creatorUrl: web(r.creator_url),
      url,
      thumb: web(r.thumbnail) || url,
      page: web(r.foreign_landing_url),
      license,
      licenseVersion: str(r.license_version),
      licenseUrl: web(r.license_url),
      width: num(r.width),
      height: num(r.height)
    });
  }
  return { hits, total: num(o.result_count), pages: num(o.page_count) };
}

export function needsCredit(license: string): boolean {
  return license !== 'cc0' && license !== 'pdm';
}

export function licenseName(hit: Pick<MediaHit, 'license' | 'licenseVersion'>): string {
  if (hit.license === 'cc0') return 'CC0';
  if (hit.license === 'pdm') return 'Public domain';
  const v = hit.licenseVersion ? ` ${hit.licenseVersion}` : '';
  return `CC ${hit.license.toUpperCase()}${v}`;
}

// One line an author can paste under a picture or on a credits slide.
export function creditLine(hit: MediaHit): string {
  const by = hit.creator ? ` by ${hit.creator}` : '';
  const where = hit.page ? `, ${hit.page}` : '';
  return `"${hit.title}"${by}, ${licenseName(hit)}${where}`;
}

export function explainSearchError(status: number): string {
  if (status === 429) return 'Openverse is limiting searches right now. Wait a minute and try again.';
  if (status === 400) return 'Openverse did not accept that search. Try other words.';
  if (status >= 500) return 'Openverse is having trouble. Try again in a little while.';
  if (status === 0) return 'Openverse could not be reached. Check your connection, or use one of the sites on the Other sites tab.';
  return `Openverse answered with an error (${status}).`;
}

// The size a found picture gets on the slide: its own shape, no larger than
// 60% of the slide either way and never blown up past its real size.
export function placeSize(w: number, h: number, slideW: number, slideH: number): { w: number; h: number } {
  if (!(w > 0) || !(h > 0)) return { w: Math.round(slideW * 0.4), h: Math.round(slideH * 0.4) };
  const k = Math.min(1, (slideW * 0.6) / w, (slideH * 0.6) / h);
  return { w: Math.max(24, Math.round(w * k)), h: Math.max(24, Math.round(h * k)) };
}

// Pictures over this on the long side are scaled down when they come in.
export const MAX_SIDE = 1920;

export interface CreditRow { slide: string; name: string; credit: string }

function eachBlock(blocks: Block[], fn: (b: Block) => void) {
  for (const b of blocks) {
    fn(b);
    const kids = b.type === 'group' ? (b.props as { blocks?: Block[] }).blocks : undefined;
    if (Array.isArray(kids)) eachBlock(kids, fn);
  }
}

// Every credit written on a picture in the course, in slide order, each
// credit once per slide.
export function courseCredits(project: Project): CreditRow[] {
  const rows: CreditRow[] = [];
  for (const slide of project.slides) {
    const seen = new Set<string>();
    for (const layer of slide.layers) {
      eachBlock(layer.blocks, (b) => {
        if (b.type !== 'image') return;
        const credit = ((b.props as ImageProps).credit ?? '').trim();
        if (!credit || seen.has(credit)) return;
        seen.add(credit);
        rows.push({ slide: slide.name || 'Untitled slide', name: b.name || 'Image', credit });
      });
    }
  }
  return rows;
}

export function creditsText(rows: CreditRow[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of rows) if (!seen.has(r.credit)) { seen.add(r.credit); out.push(r.credit); }
  return out.join('\n');
}

export interface Library { name: string; url: string; has: string; terms: string }

// Free sites worth knowing. The terms are a short reminder, not legal advice:
// the dialog tells the author to read the license on the site.
export const LIBRARIES: Library[] = [
  { name: 'Openverse', url: 'https://openverse.org', has: 'Photos, illustrations and audio', terms: 'Creative Commons and public domain. The license is shown on each item.' },
  { name: 'Unsplash', url: 'https://unsplash.com', has: 'Photos', terms: 'Unsplash License. Free to use, no credit required.' },
  { name: 'Pexels', url: 'https://www.pexels.com', has: 'Photos and video', terms: 'Pexels License. Free to use, no credit required.' },
  { name: 'Pixabay', url: 'https://pixabay.com', has: 'Photos, illustrations, video, music and sound effects', terms: 'Pixabay Content License. Free to use, no credit required.' },
  { name: 'Wikimedia Commons', url: 'https://commons.wikimedia.org', has: 'Photos, diagrams, maps, audio and video', terms: 'Free licenses that differ by file. Many need a credit.' },
  { name: 'unDraw', url: 'https://undraw.co', has: 'Flat illustrations you can recolor', terms: 'unDraw License. Free to use, no credit required.' },
  { name: 'Open Peeps', url: 'https://www.openpeeps.com', has: 'Hand-drawn people to mix and match', terms: 'CC0. Free to use, no credit required.' },
  { name: 'Open Doodles', url: 'https://www.opendoodles.com', has: 'Sketchy illustrations of people', terms: 'CC0. Free to use, no credit required.' },
  { name: 'Lucide', url: 'https://lucide.dev', has: 'Line icons as SVG', terms: 'ISC License. Free to use.' },
  { name: 'Tabler Icons', url: 'https://tabler.io/icons', has: 'Line and filled icons as SVG', terms: 'MIT License. Free to use.' },
  { name: 'Material Symbols', url: 'https://fonts.google.com/icons', has: 'Google\'s icon set as SVG', terms: 'Apache License 2.0. Free to use.' },
  { name: 'Mixkit', url: 'https://mixkit.co', has: 'Video clips, music and sound effects', terms: 'Mixkit License. Free items are marked; read the terms for each kind.' },
  { name: 'Freesound', url: 'https://freesound.org', has: 'Sound effects and recordings', terms: 'Creative Commons, different for each sound. Needs a free account to download.' }
];
