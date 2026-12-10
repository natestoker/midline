// Web objects from a folder (Storyline: Insert > Web Object > a local
// folder with an index.html). The folder's files travel inside the project
// as data URLs. To show it, the entry page becomes an iframe srcdoc in which
// every reference to another file of the folder (src, href, url(), @import,
// and quoted paths in scripts) is swapped for that file's data URL, with
// those files rewritten the same way first. A published course stays one
// self-contained file and needs no server.
//
// This is best effort: a script that builds a path from pieces at run time
// ("img/" + n + ".png") can't be followed, and the report says how many
// files were never referenced.

export interface WebFolder {
  name: string;                     // the folder's own name
  entry: string;                    // path of the page to open, e.g. index.html
  files: Record<string, string>;    // path inside the folder -> data URL
}

const TEXT = /\.(html?|css|js|mjs|json|svg|txt|xml)$/i;
const MIME: Record<string, string> = {
  html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
  svg: 'image/svg+xml', txt: 'text/plain', xml: 'application/xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', mp4: 'video/mp4',
  webm: 'video/webm', vtt: 'text/vtt', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', pdf: 'application/pdf', wasm: 'application/wasm'
};
export const mimeOf = (path: string) => MIME[path.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream';

// Folder-relative path, without ./ or ../ steps; null when it leaves the folder.
export function resolvePath(from: string, ref: string): string | null {
  const clean = ref.split(/[?#]/)[0];
  if (!clean || /^[a-z][a-z0-9+.-]*:/i.test(clean) || clean.startsWith('//')) return null;
  let decoded = clean;
  try { decoded = decodeURIComponent(clean); } catch { /* keep as typed */ }
  const parts = decoded.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const seg of decoded.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') { if (!parts.length) return null; parts.pop(); } else parts.push(seg);
  }
  return parts.join('/');
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function dataUrlText(url: string): string {
  const comma = url.indexOf(',');
  const meta = url.slice(0, comma);
  const body = url.slice(comma + 1);
  if (!/;base64/i.test(meta)) return decodeURIComponent(body);
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

// Quoted strings and url(...) values that may name a file.
const REF = /(["'(]\s*)([^"'()<>\s]+?)(\s*["')])|(\burl\(\s*)([^"'()\s]+?)(\s*\))/g;
// srcset / imagesrcset lists: "a.png 1x, b.png 2x" (paths with descriptors).
const SRCSET = /(\b(?:image)?srcset\s*=\s*)(["'])([^"']*)\2/gi;

export interface BuiltSite { html: string; used: Set<string> }

// The entry page with every reachable file inlined.
export function buildSite(site: WebFolder): BuiltSite {
  const done = new Map<string, string>();     // path -> rewritten data URL
  const busy = new Set<string>();             // cycle guard
  const used = new Set<string>([site.entry]);
  const swap = (path: string, ref: string): string | null => {
    const target = resolvePath(path, ref);
    if (!target || target === path || !(target in site.files)) return null;
    return inline(target);
  };
  const rewrite = (path: string, text: string): string => text.replace(SRCSET, (m, attr, q, list: string) => {
    // Each candidate is a path then an optional descriptor. Data URLs hold
    // commas, so only split on a comma that follows a descriptor or a path.
    const out = list.replace(/(^|,)(\s*)([^\s,]+)/g, (c, sep, sp, ref) => {
      const url = swap(path, ref);
      return url ? `${sep}${sp}${url}` : c;
    });
    return `${attr}${q}${out}${q}`;
  }).replace(REF, (m, a1, ref1, z1, a2, ref2, z2) => {
    const ref = ref1 ?? ref2;
    const target = resolvePath(path, ref);
    if (!target || target === path || !(target in site.files)) return m;
    const url = inline(target);
    if (!url) return m;
    const keepHash = ref.includes('#') ? ref.slice(ref.indexOf('#')) : '';
    return ref1 !== undefined ? `${a1}${url}${keepHash}${z1}` : `${a2}${url}${z2}`;
  });
  const inline = (path: string): string | null => {
    if (done.has(path)) return done.get(path)!;
    if (busy.has(path)) return null;
    used.add(path);
    const raw = site.files[path];
    if (!TEXT.test(path)) { done.set(path, raw); return raw; }
    busy.add(path);
    const out = `data:${mimeOf(path)};charset=utf-8;base64,${utf8ToBase64(rewrite(path, dataUrlText(raw)))}`;
    busy.delete(path);
    done.set(path, out);
    return out;
  };
  busy.add(site.entry);
  const html = rewrite(site.entry, dataUrlText(site.files[site.entry] ?? 'data:text/html,'));
  return { html, used };
}

// Read a folder the author picked (an <input webkitdirectory> list).
export async function readFolder(list: FileList | File[]): Promise<WebFolder> {
  const files = Array.from(list);
  if (!files.length) throw new Error('That folder is empty.');
  const rel = (f: File) => ((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name);
  const top = rel(files[0]).split('/')[0];
  const strip = (p: string) => (p.startsWith(`${top}/`) ? p.slice(top.length + 1) : p);
  const out: Record<string, string> = {};
  for (const f of files) {
    const path = strip(rel(f));
    // Leave out hidden files and folders (.git, .DS_Store) and OS clutter.
    if (path.split('/').some((seg) => seg.startsWith('.')) || /(^|\/)(Thumbs\.db|desktop\.ini)$/i.test(path)) continue;
    out[path] = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result).replace(/^data:[^;,]*/, `data:${mimeOf(path)}`));
      r.onerror = () => rej(r.error);
      r.readAsDataURL(f);
    });
  }
  const paths = Object.keys(out);
  const entry = paths.find((p) => /^index\.html?$/i.test(p)) ?? paths.filter((p) => /\.html?$/i.test(p)).sort((a, b) => a.split('/').length - b.split('/').length)[0];
  if (!entry) throw new Error('That folder has no web page in it. A web object needs an index.html.');
  return { name: top, entry, files: out };
}

export function folderBytes(site: WebFolder): number {
  return Object.values(site.files).reduce((n, u) => n + Math.round((u.length - u.indexOf(',') - 1) * 0.75), 0);
}
