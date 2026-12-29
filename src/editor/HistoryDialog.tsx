import { useCallback, useEffect, useMemo, useState } from 'react';
import { useUiStore } from '../state/uiStore';
import { useProjectStore } from '../state/projectStore';
import { PreviewProject } from '../state/previewProject';
import { realSlides } from '../engine/masters';
import { sourceView } from '../engine/languages';
import { resetFileHandle } from '../state/persistence';
import * as lib from '../state/library';
import type { Project } from '../schema/types';
import { courseOpened, librarySettled, loadFontsOf, nameThisVersion, openCourse, restoreVersion, whenText } from './courseLibrary';
import { SlidePreview } from './SlidePreview';
import { Modal } from './Modal';
import { Lucide } from './lucide';
import { notify } from './notify';

// File > Version history: earlier versions of a course, each shown slide by
// slide before anything is changed.
export function HistoryDialog() {
  const open = useUiStore((s) => s.tool === 'history');
  const id = useUiStore((s) => s.historyCourse);
  const openId = useProjectStore((s) => s.project.id);
  return open ? <History key={id ?? openId} id={id ?? openId} /> : null;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function History({ id }: { id: string }) {
  const project = useProjectStore((s) => s.project);
  const isOpen = project.id === id;
  const close = useCallback(() => useUiStore.getState().setTool(null), []);
  const [list, setList] = useState<lib.VersionMeta[] | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [shown, setShown] = useState<Project | null>(null);
  const [now, setNow] = useState<Project | null>(null);
  const [title, setTitle] = useState(isOpen ? project.title : '');
  const [name, setName] = useState('');
  const [said, setSaid] = useState('');

  const load = useCallback(async () => {
    await librarySettled();
    try {
      const all = await lib.listVersions(id);
      setList(all);
      setKey((k) => k ?? all[0]?.key ?? null);
    } catch { setList([]); }
  }, [id]);
  useEffect(() => {
    void load();
    if (isOpen) setNow(sourceView(project));
    else lib.readCourse(id).then((p) => { setNow(p); setTitle(p?.title ?? ''); }).catch(() => { /* no comparison */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);
  useEffect(() => {
    if (!key) return;
    let on = true;
    setShown(null);
    lib.readVersion(key).then((p) => { if (!on || !p) return; loadFontsOf(p); setShown(p); }).catch(() => { /* list stays */ });
    return () => { on = false; };
  }, [key]);

  const v = list?.find((x) => x.key === key);
  // What the course has now for each slide of the version.
  const differs = useMemo(() => {
    if (!shown || !now) return new Map<string, string>();
    const cur = new Map(now.slides.map((s) => [s.id, JSON.stringify(s)]));
    return new Map(realSlides(shown).flatMap((s) => {
      const c = cur.get(s.id);
      return c === undefined ? [[s.id, 'Not in the course now'] as [string, string]] : c !== JSON.stringify(s) ? [[s.id, 'Changed since'] as [string, string]] : [];
    }));
  }, [shown, now]);
  const added = shown && now ? realSlides(now).filter((s) => !shown.slides.some((x) => x.id === s.id)).length : 0;

  const goBack = async () => {
    if (!shown || !v) return;
    if (!(await openCourse(id))) { notify('That course is no longer here', 'This browser no longer has it.'); return; }
    restoreVersion(shown, v.name || whenText(v.at));
    close();
  };
  const asCopy = async () => {
    if (!shown || !v) return;
    try {
      const p = await lib.duplicateCourse(shown, `${shown.title || 'Untitled course'} (${v.name || whenText(v.at)})`);
      resetFileHandle();
      useProjectStore.getState().setProject(p);
      close();
      courseOpened(p.title);
    } catch { setSaid('There is no room for another copy in this browser'); }
  };
  const keep = async () => {
    const n = name.trim();
    if (!n) return;
    await nameThisVersion(n);
    setName(''); setSaid(`Kept as ${n}`); setKey(null);
    await load();
  };
  const slides = shown ? realSlides(shown) : [];

  return (
    <Modal title={`Version history${title ? `: ${title}` : ''}`} onClose={close} width="min(1080px, 95vw)">
      <div className="vhist">
        <div className="vhist-side">
          {isOpen && (
            <form className="vhist-name" onSubmit={(e) => { e.preventDefault(); void keep(); }}>
              <label htmlFor="vhist-name">Name the course as it is now</label>
              <div>
                <input id="vhist-name" className="input" value={name} placeholder="Sent to the client" onChange={(e) => setName(e.target.value)} />
                <button type="submit" className="btn" disabled={!name.trim()}>Keep</button>
              </div>
            </form>
          )}
          <p className="vhist-said" role="status">{said}</p>
          {list && !list.length && <p className="mycourses-empty">No earlier versions yet. Midline keeps one when you open a course and change it, then about every ten minutes while you work.</p>}
          {!!list?.length && (
            <ul className="vhist-list" aria-label="Versions, newest first">
              {list.map((x) => (
                <li key={x.key}>
                  <button type="button" className={x.key === key ? 'active' : ''} aria-current={x.key === key || undefined} onClick={() => setKey(x.key)}>
                    <b>{x.name || cap(whenText(x.at))}</b>
                    <span>{x.name ? `${cap(whenText(x.at))}, ` : ''}{x.slides} {x.slides === 1 ? 'slide' : 'slides'}</span>
                    {x.note && <span>{x.note}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="vhist-main">
          {v && (
            <>
              <div className="vhist-head">
                <div>
                  <h3>{v.name || cap(whenText(v.at))}</h3>
                  <p>{!shown || !now ? 'Opening it' : !differs.size && !added ? 'Every slide is the same as now.' : [
                    differs.size ? `${differs.size} of its ${slides.length} ${slides.length === 1 ? 'slide' : 'slides'} ${differs.size === 1 ? 'is' : 'are'} different now.` : '',
                    added ? `${added} ${added === 1 ? 'slide was' : 'slides were'} added after it.` : ''].filter(Boolean).join(' ')}</p>
                </div>
                <button type="button" className="btn" disabled={!shown} title="Leaves the course as it is and opens this version beside it, as a course of its own" onClick={() => void asCopy()}><Lucide name="copy" size={14} /> Open as a copy</button>
                <button type="button" className="btn btn-accent" disabled={!shown} title="The course as it is now is kept in this list" onClick={() => void goBack()}>Go back to this version</button>
              </div>
              {shown && (
                <PreviewProject.Provider value={shown}>
                  <ol className="vhist-slides" tabIndex={0} aria-label="Slides in this version">
                    {slides.map((s, i) => (
                      <li key={s.id} className={differs.has(s.id) ? 'differs' : ''}>
                        <div className="vhist-pic" style={{ aspectRatio: `${s.width} / ${s.height}` }}><SlidePreview slide={s} /></div>
                        <span>{i + 1}. {s.name || 'Untitled'}</span>
                        {differs.has(s.id) && <em>{differs.get(s.id)}</em>}
                      </li>
                    ))}
                  </ol>
                </PreviewProject.Provider>
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
