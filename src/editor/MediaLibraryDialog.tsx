// Free media library (Insert > Image > Free media library, or Ctrl+K).
// Searches Openverse for pictures the author may use, lists other free
// sites, and gathers the credits written on the course's pictures.
import { useRef, useState } from 'react';
import { Modal } from './Modal';
import { useUiStore } from '../state/uiStore';
import { useCurrentSlide, useProjectStore } from '../state/projectStore';
import type { ImageProps, TextProps } from '../schema/types';
import {
  LIBRARIES, MAX_SIDE, courseCredits, creditLine, creditsText, explainSearchError, licenseName,
  needsCredit, placeSize, readResults, searchUrl, type LicenseChoice, type MediaHit
} from './mediaLibrary';

type Tab = 'search' | 'sites' | 'credits';

export function MediaLibraryDialog() {
  const tool = useUiStore((s) => s.tool);
  if (tool !== 'mediaLibrary') return null;
  return <Inner />;
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('read'));
    r.readAsDataURL(blob);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode'));
    img.src = src;
  });
}

// Fetches a picture and returns it as a data URL with its size. A very
// large photo is scaled down so the project does not balloon.
async function bringIn(url: string): Promise<{ src: string; w: number; h: number }> {
  const res = await fetch(url, { referrerPolicy: 'no-referrer', credentials: 'omit' });
  if (!res.ok) throw new Error('status');
  const blob = await res.blob();
  if (!blob.type.startsWith('image/')) throw new Error('type');
  const src = await readAsDataUrl(blob);
  const img = await loadImage(src);
  const w = img.naturalWidth, h = img.naturalHeight;
  const long = Math.max(w, h);
  if (blob.type === 'image/svg+xml' || blob.type === 'image/gif' || long <= MAX_SIDE) return { src, w, h };
  const k = MAX_SIDE / long;
  const c = document.createElement('canvas');
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  const g = c.getContext('2d');
  if (!g) return { src, w, h };
  g.drawImage(img, 0, 0, c.width, c.height);
  const small = c.toDataURL(blob.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.9);
  return { src: small, w: c.width, h: c.height };
}

function Inner() {
  const close = () => useUiStore.getState().setTool(null);
  const [tab, setTab] = useState<Tab>('search');
  return (
    <Modal title="Free media library" onClose={close} width="820px">
      <div className="media-lib">
        <div className="tabs" role="tablist" aria-label="Free media library">
          {([['search', 'Search pictures'], ['sites', 'Other free sites'], ['credits', 'Credits']] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" role="tab" id={`media-tab-${id}`} aria-selected={tab === id} aria-controls="media-panel" className={`tab${tab === id ? ' active' : ''}`} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
        <div id="media-panel" role="tabpanel" aria-labelledby={`media-tab-${tab}`} className="media-panel">
          {tab === 'search' && <Search />}
          {tab === 'sites' && <Sites />}
          {tab === 'credits' && <Credits />}
        </div>
      </div>
    </Modal>
  );
}

function Search() {
  const slide = useCurrentSlide();
  const addBlock = useProjectStore((s) => s.addBlock);
  const [query, setQuery] = useState('');
  const [choice, setChoice] = useState<LicenseChoice>('free');
  const [asked, setAsked] = useState<{ query: string; choice: LicenseChoice } | null>(null);
  const [hits, setHits] = useState<MediaHit[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [bad, setBad] = useState(false);
  const [adding, setAdding] = useState('');
  const run = useRef(0);

  const say = (text: string, isBad = false) => { setStatus(text); setBad(isBad); };

  async function search(q: string, c: LicenseChoice, p: number) {
    const words = q.trim();
    if (!words) { say('Type what you are looking for first.', true); return; }
    const mine = ++run.current;
    setBusy(true);
    say('Searching Openverse...');
    try {
      const res = await fetch(searchUrl(words, c, p), { headers: { Accept: 'application/json' }, referrerPolicy: 'no-referrer', credentials: 'omit' });
      if (mine !== run.current) return;
      if (!res.ok) { say(explainSearchError(res.status), true); return; }
      const got = readResults(await res.json());
      if (mine !== run.current) return;
      setHits((old) => (p === 1 ? got.hits : [...old, ...got.hits.filter((h) => !old.some((o) => o.id === h.id))]));
      setPage(p);
      setPages(got.pages);
      setAsked({ query: words, choice: c });
      if (!got.hits.length && p === 1) say(c === 'free' ? 'Nothing found. Try other words, or include pictures that need a credit.' : 'Nothing found. Try other words.');
      else say(p === 1 ? `${got.total || got.hits.length} found. Pick one to add it to the slide.` : 'More results added below.');
    } catch {
      if (mine === run.current) say(explainSearchError(0), true);
    } finally {
      if (mine === run.current) setBusy(false);
    }
  }

  async function add(hit: MediaHit) {
    if (adding) return;
    setAdding(hit.id);
    say(`Adding "${hit.title}"...`);
    let got: { src: string; w: number; h: number } | null = null;
    let smaller = false;
    try { got = await bringIn(hit.url); }
    catch {
      // Some sites do not let a web page read their files. Openverse's own
      // smaller copy can still be read.
      try { if (hit.thumb !== hit.url) { got = await bringIn(hit.thumb); smaller = true; } } catch { got = null; }
    }
    setAdding('');
    if (!got) {
      say(`"${hit.title}" could not be copied in from its site. Open its page, download it, and drag the file onto the slide.`, true);
      return;
    }
    const size = placeSize(got.w, got.h, slide.width, slide.height);
    const credit = creditLine(hit);
    const src = got.src;
    addBlock('image', (b) => {
      b.name = hit.title.slice(0, 60);
      b.w = size.w;
      b.h = size.h;
      const p = b.props as ImageProps;
      p.src = src;
      p.fit = 'contain';
      p.credit = credit;
    }, { x: slide.width / 2, y: slide.height / 2 });
    const tail = needsCredit(hit.license) ? ' It needs a credit: see the Credits tab.' : '';
    say(smaller
      ? `Added a smaller copy of "${hit.title}", because its site did not allow the full picture.${tail} It still needs alt text.`
      : `Added "${hit.title}" to the slide.${tail} It still needs alt text.`);
  }

  return (
    <div className="media-search">
      <form className="media-form" role="search" onSubmit={(e) => { e.preventDefault(); void search(query, choice, 1); }}>
        <label className="media-grow">
          <span>Search for</span>
          <input className="input" type="search" value={query} placeholder="mountain road, office meeting, safety helmet" onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label>
          <span>Show</span>
          <select className="input" value={choice} onChange={(e) => setChoice(e.target.value as LicenseChoice)}>
            <option value="free">No credit needed</option>
            <option value="credit">Also ones that need a credit</option>
          </select>
        </label>
        <button type="submit" className="btn btn-accent" disabled={busy}>Search</button>
      </form>
      <p className="media-note">
        Your search words go to Openverse (openverse.org), a free catalog of openly licensed pictures run by WordPress. Nothing else from your course is sent. Only pictures that may be used and changed in paid work are shown.
      </p>
      <p className={`media-status${bad ? ' bad' : ''}`} role="status" aria-live="polite">{status}</p>
      {hits.length > 0 && (
        <ul className="media-grid" aria-label="Search results">
          {hits.map((h) => (
            <li key={h.id} className="media-hit">
              <button type="button" className="media-pick" disabled={!!adding} aria-busy={adding === h.id} onClick={() => void add(h)} aria-label={`Add ${h.title}${h.creator ? ` by ${h.creator}` : ''}, ${licenseName(h)}`}>
                <img src={h.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />
              </button>
              <span className="media-title" title={h.title}>{h.title}</span>
              <span className="media-by">
                {h.creator || 'Unknown maker'} · <span className={needsCredit(h.license) ? 'media-lic credit' : 'media-lic'}>{licenseName(h)}</span>
              </span>
              {h.page && <a className="media-link" href={h.page} target="_blank" rel="noopener noreferrer">Open its page<span className="sr-only">: {h.title} (opens in a new tab)</span></a>}
            </li>
          ))}
        </ul>
      )}
      {asked && hits.length > 0 && page < pages && (
        <button type="button" className="btn" disabled={busy} onClick={() => void search(asked.query, asked.choice, page + 1)}>Show more</button>
      )}
    </div>
  );
}

function Sites() {
  return (
    <div className="media-sites">
      <p className="media-note">
        These sites give media away for free. Download what you want, then drag the file onto the slide. Terms change, so read the license on the site before you use something, and add a credit in the picture's properties when one is asked for.
      </p>
      <ul className="media-site-list">
        {LIBRARIES.map((l) => (
          <li key={l.name}>
            <a href={l.url} target="_blank" rel="noopener noreferrer">{l.name}<span className="sr-only"> (opens in a new tab)</span></a>
            <span className="media-site-has">{l.has}</span>
            <span className="media-site-terms">{l.terms}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Credits() {
  const project = useProjectStore((s) => s.project);
  const slide = useCurrentSlide();
  const addBlock = useProjectStore((s) => s.addBlock);
  const [note, setNote] = useState('');
  const rows = courseCredits(project);
  const text = creditsText(rows);

  async function copy() {
    try { await navigator.clipboard.writeText(text); setNote('Credits copied.'); }
    catch { setNote('The browser would not copy. Select the list and copy it by hand.'); }
  }

  function addBox() {
    const lines = text.split('\n');
    const w = Math.min(slide.width - 80, 720);
    addBlock('text', (b) => {
      b.name = 'Picture credits';
      b.w = w;
      b.h = Math.min(slide.height - 80, 40 + lines.length * 26);
      const p = b.props as TextProps;
      p.html = ['Picture credits', ...lines].map((l) => l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')).join('<br>');
      p.fontSize = 14;
    }, { x: slide.width / 2, y: slide.height / 2 });
    setNote('A text box with the credits was added to this slide.');
  }

  if (!rows.length) {
    return <p className="media-note">No picture in this course has a credit yet. A picture added from the search gets one by itself. For any other picture, type the credit in its properties.</p>;
  }
  return (
    <div className="media-credits">
      <p className="media-note">Every credit written on a picture in this course. Pictures marked CC BY or CC BY-SA must be credited somewhere the learner can see, such as a last slide or the Resources list.</p>
      <table className="media-credit-table">
        <thead><tr><th scope="col">Slide</th><th scope="col">Picture</th><th scope="col">Credit</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (<tr key={i}><td>{r.slide}</td><td>{r.name}</td><td>{r.credit}</td></tr>))}
        </tbody>
      </table>
      <div className="media-actions">
        <button type="button" className="btn" onClick={() => void copy()}>Copy credits</button>
        <button type="button" className="btn" onClick={addBox}>Add them to this slide as text</button>
      </div>
      <p className="media-status" role="status" aria-live="polite">{note}</p>
    </div>
  );
}
