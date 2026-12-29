import { useCallback, useEffect, useRef, useState } from 'react';
import { useUiStore } from '../state/uiStore';
import { useProjectStore } from '../state/projectStore';
import { resetFileHandle } from '../state/persistence';
import { PreviewProject } from '../state/previewProject';
import * as lib from '../state/library';
import { createProject } from '../schema/factory';
import type { Project } from '../schema/types';
import { courseOpened, forgetCourse, keepNow, librarySettled, loadFontsOf, openCourse, whenText } from './courseLibrary';
import { SlidePreview } from './SlidePreview';
import { Modal } from './Modal';
import { Lucide } from './lucide';
import { notify } from './notify';

// File > My courses: every course this browser has worked on.

function Cover({ course }: { course: lib.CourseMeta }) {
  const [p, setP] = useState<Project | null>(null);
  useEffect(() => {
    let on = true;
    lib.readCover(course).then((c) => { if (!on) return; loadFontsOf(c); setP(c); }).catch(() => { /* an empty cover */ });
    return () => { on = false; };
  }, [course.id, course.updated]);
  const s = p?.slides[0];
  return (
    <div className="mycourses-cover">
      {p && s && (
        <PreviewProject.Provider value={p}>
          <div style={{ aspectRatio: `${s.width} / ${s.height}`, ...(s.width / s.height >= 16 / 9 ? { width: '100%' } : { height: '100%' }) }}><SlidePreview slide={s} /></div>
        </PreviewProject.Provider>
      )}
    </div>
  );
}

const slidesText = (n: number) => `${n} ${n === 1 ? 'slide' : 'slides'}`;
const sizeText = (b: number) => (b < 1e6 ? 'under 1 MB' : b < 1e9 ? `${Math.round(b / 1e6)} MB` : `${(b / 1e9).toFixed(1)} GB`);

export function CoursesDialog() {
  const open = useUiStore((s) => s.tool === 'courses');
  return open ? <Courses /> : null;
}

function Courses() {
  const openId = useProjectStore((s) => s.project.id);
  const close = useCallback(() => useUiStore.getState().setTool(null), []);
  const [list, setList] = useState<lib.CourseMeta[] | null>(null);
  const [gone, setGone] = useState<lib.CourseMeta[]>([]);
  const [failed, setFailed] = useState(false);
  const [find, setFind] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const [used, setUsed] = useState<number | null>(null);
  const grid = useRef<HTMLUListElement>(null);

  const load = useCallback(async () => {
    try {
      const [a, b] = [await lib.listCourses(), await lib.listCourses(true)];
      setList(a); setGone(b);
    } catch { setFailed(true); setList([]); }
    navigator.storage?.estimate?.().then((e) => setUsed(e.usage ?? null)).catch(() => { /* not told */ });
  }, []);
  // The open course is written first, so its card is up to date.
  useEffect(() => { void keepNow().then(load); }, [load]);

  const pick = async (c: lib.CourseMeta) => {
    if (c.id === openId) { close(); return; }
    if (!(await openCourse(c.id))) { notify(`${c.title} could not be opened`, 'This browser no longer has it. If you saved it as a file, open it with File, Open project.'); return; }
    close();
    courseOpened(c.title);
  };
  const rename = async (c: lib.CourseMeta, title: string) => {
    setRenaming(null);
    const t = title.trim();
    if (t && t !== c.title) {
      if (c.id === openId) {
        const st = useProjectStore.getState();
        st.mutate((p) => { p.title = t; });
        await keepNow();
      } else await lib.renameCourse(c.id, t);
      setSaid(`Renamed to ${t}`);
      await load();
    }
    grid.current?.querySelector<HTMLElement>(`[data-course="${c.id}"] [data-act="rename"]`)?.focus();
  };
  const copy = async (c: lib.CourseMeta) => {
    await librarySettled();
    const p = c.id === openId ? useProjectStore.getState().project : await lib.readCourse(c.id);
    if (!p) return;
    try { await lib.duplicateCourse(p, `${c.title} copy`); setSaid(`Made ${c.title} copy`); } catch { setSaid('There is no room for another copy in this browser'); }
    await load();
  };
  const remove = async (c: lib.CourseMeta) => {
    await lib.deleteCourse(c.id);
    forgetCourse(c.id);
    setSaid(`${c.title} deleted. It stays under Recently deleted for ${lib.DELETED_DAYS} days.`);
    await load();
    grid.current?.querySelector<HTMLElement>('.mycourses-open')?.focus();
  };
  const putBack = async (c: lib.CourseMeta) => { await lib.undeleteCourse(c.id); setSaid(`${c.title} is back`); await load(); };
  const forGood = async (c: lib.CourseMeta) => { await lib.removeCourse(c.id); setSaid(`${c.title} is gone for good`); await load(); };
  const startNew = () => { resetFileHandle(); useProjectStore.getState().setProject(createProject()); close(); courseOpened('a new course', 'Started'); };

  const q = find.trim().toLowerCase();
  const shown = (list ?? []).filter((c) => !q || c.title.toLowerCase().includes(q));
  const [doubted, setDoubted] = useState<string | null>(null);
  return (
    <Modal title="My courses" onClose={close} width="min(980px, 94vw)">
      <div className="mycourses">
        <div className="mycourses-top">
          <button type="button" className="btn btn-accent" onClick={startNew}><Lucide name="plus" size={14} /> New course</button>
          {(list?.length ?? 0) > 6 && (
            <input className="input" type="search" placeholder="Find a course" aria-label="Find a course" value={find} onChange={(e) => setFind(e.target.value)} />
          )}
          <span className="mycourses-said" role="status">{said}</span>
        </div>
        {failed && <p className="mycourses-empty">This browser is not letting Midline store courses, often because this is a private window. Use File, Save to keep your course as a file.</p>}
        {list && !failed && !shown.length && (
          <p className="mycourses-empty">{q ? `No course has "${find.trim()}" in its title.` : 'Nothing here yet. A course is added as soon as you change something in it.'}</p>
        )}
        <ul className="mycourses-grid" ref={grid}>
          {shown.map((c) => (
            <li key={c.id} className={`mycourses-card ${c.id === openId ? 'current' : ''}`} data-course={c.id}>
              <div className="mycourses-pic">
                <Cover course={c} />
                {c.id === openId && <span className="mycourses-now">Open now</span>}
                <button type="button" className="mycourses-open" onClick={() => void pick(c)} title={c.id === openId ? 'Open now' : 'Open'} aria-label={c.id === openId ? `${c.title}, open now` : `Open ${c.title}`} />
              </div>
              {renaming === c.id
                ? <input className="input" autoFocus aria-label={`New name for ${c.title}`} defaultValue={c.title}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { e.preventDefault(); void rename(c, e.currentTarget.value); }
                      // Escape leaves the name alone, not the window.
                      if (e.key === 'Escape') { e.nativeEvent.stopImmediatePropagation(); e.stopPropagation(); void rename(c, c.title); }
                    }}
                    onBlur={(e) => { if (renaming === c.id) void rename(c, e.target.value); }} />
                : <b title={c.title}>{c.title}</b>}
              <span className="mycourses-meta">{slidesText(c.slides)}, changed {whenText(c.updated)}</span>
              <div className="mycourses-acts">
                <button type="button" className="iconbtn" data-act="rename" title="Rename" aria-label={`Rename ${c.title}`} onClick={() => setRenaming(c.id)}><Lucide name="pencil" size={15} /></button>
                <button type="button" className="iconbtn" title="Make a copy" aria-label={`Make a copy of ${c.title}`} onClick={() => void copy(c)}><Lucide name="copy" size={15} /></button>
                <button type="button" className="iconbtn" title="Version history" aria-label={`Version history of ${c.title}`} onClick={() => useUiStore.getState().openHistory(c.id)}><Lucide name="history" size={15} /></button>
                <button type="button" className="iconbtn" disabled={c.id === openId} title={c.id === openId ? 'Open another course before you delete this one' : 'Delete'} aria-label={`Delete ${c.title}`} onClick={() => void remove(c)}><Lucide name="trash-2" size={15} /></button>
              </div>
            </li>
          ))}
        </ul>
        {gone.length > 0 && (
          <details className="mycourses-gone">
            <summary>Recently deleted ({gone.length})</summary>
            <ul>
              {gone.map((c) => (
                <li key={c.id}>
                  <span><b>{c.title}</b> {slidesText(c.slides)}, deleted {whenText(c.deletedAt!)}</span>
                  <button type="button" className="btn btn-ghost" onClick={() => void putBack(c)} aria-label={`Put back ${c.title}`}>Put back</button>
                  <button type="button" className="btn btn-ghost" onBlur={() => setDoubted(null)} aria-label={doubted === c.id ? `Yes, delete ${c.title} for good` : `Delete ${c.title} for good`}
                    onClick={() => { if (doubted === c.id) { setDoubted(null); void forGood(c); } else setDoubted(c.id); }}>{doubted === c.id ? 'Yes, delete for good' : 'Delete for good'}</button>
                </li>
              ))}
            </ul>
          </details>
        )}
        <p className="mycourses-foot">
          Your courses are stored in this browser on this computer only{used ? `, and Midline uses ${sizeText(used)} of its space` : ''}. Clearing the browser's site data removes them. Use File, Save to keep a copy as a file.
        </p>
      </div>
    </Modal>
  );
}
