import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useCurrentSlide, useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { LOOK_H, LOOK_W, MAX_STEPS, SIM_MODES, ScreenWatcher, buildSimulation, instruction, simulationEnd, stepProblem, type SimAction, type SimMode, type SimStep } from '../shared/simulation';
import { uid } from '../schema/factory';
import { explainRecordError } from './screenRecord';
import { CheckboxInput } from './fields';
import { Modal } from './Modal';

// Insert > Video > Screen simulation: take the screens of a task (or add
// screenshots), mark what to do on each, and make slides that show it, let
// learners try it, or test them on it. See shared/simulation.ts.

const close = () => useUiStore.getState().setTool(null);

export function SimulationDialog() {
  const open = useUiStore((s) => s.tool === 'simulation');
  if (!open) return null;
  return <Inner />;
}

const ACTIONS: { id: SimAction; label: string }[] = [
  { id: 'click', label: 'Click' },
  { id: 'doubleClick', label: 'Double-click' },
  { id: 'type', label: 'Type something' },
  { id: 'key', label: 'Press a key' },
  { id: 'none', label: 'Nothing, just show it' }
];
const KEYS: [string, string][] = [['Enter', 'Enter'], ['Escape', 'Esc'], ['Delete', 'Delete'], ['ArrowUp', 'Up arrow'], ['ArrowDown', 'Down arrow'], ['ArrowLeft', 'Left arrow'], ['ArrowRight', 'Right arrow'], [' ', 'Space bar'], ['F2', 'F2']];

const newStep = (src: string, w: number, h: number): SimStep => ({ id: uid('sim'), src, w, h, action: 'click' });

// A screen as a file small enough to carry: a JPEG at its own size, at most
// 1920 px wide.
function shrink(from: CanvasImageSource, w0: number, h0: number): SimStep {
  const k = Math.min(1, 1920 / w0);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w0 * k);
  canvas.height = Math.round(h0 * k);
  canvas.getContext('2d')!.drawImage(from, 0, 0, canvas.width, canvas.height);
  return newStep(canvas.toDataURL('image/jpeg', 0.88), canvas.width, canvas.height);
}

async function fromFile(file: File): Promise<SimStep> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return shrink(img, img.naturalWidth, img.naturalHeight);
  } finally { URL.revokeObjectURL(url); }
}

// A page in the background gets its timers slowed down, and Midline is in the
// background while the author works in the other window. A worker's are not.
function everyTick(ms: number, run: () => void): () => void {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms})`], { type: 'text/javascript' }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = run;
    return () => worker.terminate();
  } catch {
    const id = window.setInterval(run, ms);
    return () => window.clearInterval(id);
  }
}

function Inner() {
  const slide = useCurrentSlide();
  const [steps, setSteps] = useState<SimStep[]>([]);
  const [at, setAt] = useState(0);
  const [taking, setTaking] = useState(false);
  const [error, setError] = useState('');
  const [modes, setModes] = useState<SimMode[]>(['view', 'try']);
  const stopRef = useRef<(() => void) | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const can = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);
  useEffect(() => () => stopRef.current?.(), []);

  const add = (more: SimStep[]) => setSteps((list) => [...list, ...more].slice(0, MAX_STEPS));

  const take = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 10, cursor: 'never' } as MediaTrackConstraints, audio: false });
      const video = document.createElement('video');
      video.muted = true;
      video.srcObject = stream;
      await video.play();
      const small = document.createElement('canvas');
      small.width = LOOK_W; small.height = LOOK_H;
      const g = small.getContext('2d', { willReadFrequently: true })!;
      const watcher = new ScreenWatcher();
      const cancel = everyTick(400, () => {
        if (!video.videoWidth) return;
        g.drawImage(video, 0, 0, LOOK_W, LOOK_H);
        if (watcher.look(g.getImageData(0, 0, LOOK_W, LOOK_H).data)) add([shrink(video, video.videoWidth, video.videoHeight)]);
      });
      stopRef.current = () => {
        cancel();
        stream.getTracks().forEach((t) => t.stop());
        stopRef.current = null;
        setTaking(false);
      };
      stream.getVideoTracks()[0]?.addEventListener('ended', () => stopRef.current?.());
      setTaking(true);
    } catch (e) { setError(explainRecordError(e).replace('recorded', 'taken').replace('Start recording', 'Take screens while I work')); }
  };

  const pickFiles = async (files: File[]) => {
    setError('');
    const made: SimStep[] = [];
    for (const f of files) { try { made.push(await fromFile(f)); } catch { setError(`${f.name} is not a picture Midline can read.`); } }
    add(made);
  };

  const i = Math.min(at, steps.length - 1);
  const step = steps[i];
  const change = (next: Partial<SimStep>) => setSteps((list) => list.map((s, n) => (n === i ? { ...s, ...next } : s)));
  const move = (dir: -1 | 1) => { setSteps((list) => { const out = [...list]; const [x] = out.splice(i, 1); out.splice(i + dir, 0, x); return out; }); setAt(i + dir); };
  const open = steps.map((s, n) => ({ n, why: stepProblem(s) })).filter((x) => x.why);

  const make = () => {
    const { project } = useProjectStore.getState();
    const real = project.slides.filter((s) => !s.master);
    const after = slide.master ? real[real.length - 1] : slide;
    const made = SIM_MODES.filter((m) => modes.includes(m.id)).map((m) => buildSimulation(steps, m.id, { width: after.width, height: after.height }));
    const slides = made.flatMap((m) => m.slides);
    if (after.id === real[real.length - 1].id) slides.push(simulationEnd(after));
    useProjectStore.getState().mutate((p) => {
      p.slides.splice(p.slides.findIndex((s) => s.id === after.id) + 1, 0, ...slides);
      p.variables.push(...made.flatMap((m) => m.variables));
    });
    useProjectStore.getState().select({ slideId: slides[0].id, layerId: slides[0].layers[0].id, blockId: null });
    useUiStore.getState().setToast({ message: `${slides.length} slides added. Everything on them can be changed.` });
    close();
  };

  return (
    <Modal title="Screen simulation" onClose={close} width="980px">
      <div className="ai-job sim">
        {taking ? (
          <>
            <p className="ai-lead">Do the task in the window you shared, one step at a time. Midline keeps a picture each time the screen changes and settles. Come back here when you're done.</p>
            <p className="ai-status" role="status">{steps.length} {steps.length === 1 ? 'screen' : 'screens'} so far{steps.length >= MAX_STEPS ? `, which is the most one simulation can have` : ''}.</p>
            <div className="modal-actions"><button type="button" className="btn btn-accent" onClick={() => stopRef.current?.()}>Done</button></div>
          </>
        ) : (
          <>
            {!steps.length && <p className="ai-lead">Teach a task in some software, step by step. Start with a picture of the screen for each step.</p>}
            <div className="sim-start">
              {can && <button type="button" className={`btn${steps.length ? '' : ' btn-accent'}`} disabled={steps.length >= MAX_STEPS} onClick={() => { void take(); }}>{steps.length ? 'Take more screens' : 'Take screens while I work'}</button>}
              <button type="button" className="btn" disabled={steps.length >= MAX_STEPS} onClick={() => fileRef.current?.click()}>Add screenshots</button>
              <input ref={fileRef} type="file" accept="image/*" multiple hidden aria-label="Screenshots" onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void pickFiles(files); }} />
            </div>
          </>
        )}
        {error && <p className="tr-result err" role="alert">{error}</p>}
        {!taking && step && (
          <>
            <div className="sim-body">
              <ol className="sim-list" aria-label="Steps">
                {steps.map((s, n) => (
                  <li key={s.id}>
                    <button type="button" className={`sim-thumb${n === i ? ' on' : ''}`} aria-current={n === i ? 'step' : undefined} aria-label={`Step ${n + 1}${stepProblem(s) ? `, ${stepProblem(s)!.toLowerCase()}` : ', ready'}`} onClick={() => setAt(n)}>
                      <img src={s.src} alt="" />
                      <span>{n + 1}{stepProblem(s) ? '' : ' ✓'}</span>
                    </button>
                  </li>
                ))}
              </ol>
              <div className="sim-main">
                <Marker step={step} onBox={(box) => change({ box })} />
                <StepFields step={step} change={change} />
                <div className="sim-start">
                  <button type="button" className="btn" disabled={i === 0} onClick={() => move(-1)}>Move earlier</button>
                  <button type="button" className="btn" disabled={i === steps.length - 1} onClick={() => move(1)}>Move later</button>
                  <button type="button" className="btn" onClick={() => setSteps((list) => list.filter((_, n) => n !== i))}>Remove this step</button>
                </div>
              </div>
            </div>
            <fieldset className="ai-field">
              <legend>Make slides that</legend>
              {SIM_MODES.map((m) => (
                <CheckboxInput key={m.id} label={`${m.label}. ${m.about}`} checked={modes.includes(m.id)} onChange={(on) => setModes((list) => (on ? [...list, m.id] : list.filter((x) => x !== m.id)))} />
              ))}
            </fieldset>
            <p className="ai-status" role="status">{open.length ? `Step ${open[0].n + 1}: ${open[0].why!.toLowerCase()}.${open.length > 1 ? ` ${open.length} steps still need something.` : ''}` : `Ready. This adds ${steps.length * modes.length} slides after the one you're on.`}</p>
            <div className="modal-actions"><button type="button" className="btn btn-accent" disabled={!!open.length || !modes.length} onClick={make}>Make the slides</button></div>
          </>
        )}
      </div>
    </Modal>
  );
}

const pct = (v: number) => Math.round(v * 1000) / 10;
const clamp = (v: number) => Math.min(1, Math.max(0, v));

// The screen, with the spot dragged out on it. The number fields under it do
// the same from the keyboard.
function Marker({ step, onBox }: { step: SimStep; onBox: (box: NonNullable<SimStep['box']>) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const marks = step.action !== 'none' && step.action !== 'key';
  const point = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  const down = (e: PointerEvent) => {
    if (!marks || e.button !== 0) return;
    e.preventDefault();
    ref.current!.setPointerCapture(e.pointerId);
    from.current = point(e);
  };
  const drag = (e: PointerEvent) => {
    const a = from.current;
    if (!a) return;
    const b = point(e);
    if (Math.abs(b.x - a.x) + Math.abs(b.y - a.y) < 0.01) return;
    onBox({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) });
  };
  // A plain click marks a button-sized spot around it.
  const up = (e: PointerEvent) => {
    const a = from.current;
    from.current = null;
    if (!a) return;
    const b = point(e);
    if (Math.abs(b.x - a.x) + Math.abs(b.y - a.y) >= 0.01) return;
    const w = 0.08, h = 0.05;
    onBox({ x: Math.min(1 - w, clamp(a.x - w / 2)), y: Math.min(1 - h, clamp(a.y - h / 2)), w, h });
  };
  const box = step.box;
  const set = (key: 'x' | 'y' | 'w' | 'h', v: string) => {
    const n = clamp((Number(v) || 0) / 100);
    const next = { ...(box ?? { x: 0.4, y: 0.4, w: 0.1, h: 0.06 }), [key]: n };
    next.x = Math.min(next.x, 1 - next.w);
    next.y = Math.min(next.y, 1 - next.h);
    onBox(next);
  };
  return (
    <>
      <div ref={ref} className={`sim-screen${marks ? ' marks' : ''}`} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={() => { from.current = null; }}>
        <img src={step.src} alt="The screen for this step" draggable={false} />
        {marks && box && <span className="sim-spot" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} />}
      </div>
      {marks && (
        <details className="hint-details">
          <summary>{box ? 'Place the spot by numbers' : 'Drag over the spot on the screen, or place it by numbers'}</summary>
          <div className="media-form sim-nums">
            {([['x', 'Left %'], ['y', 'Top %'], ['w', 'Width %'], ['h', 'Height %']] as const).map(([key, label]) => (
              <label key={key}><span>{label}</span><input className="input" type="number" min={0} max={100} step={0.5} value={box ? pct(box[key]) : ''} onChange={(e) => set(key, e.target.value)} /></label>
            ))}
          </div>
        </details>
      )}
    </>
  );
}

function StepFields({ step, change }: { step: SimStep; change: (next: Partial<SimStep>) => void }) {
  return (
    <div className="media-form">
      <label><span>What happens here</span>
        <select className="input" value={step.action} onChange={(e) => { const action = e.target.value as SimAction; change({ action, text: action === 'key' ? 'Enter' : '' }); }}>
          {ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </label>
      {step.action === 'type' && <label className="media-grow"><span>What to type</span><input className="input" value={step.text ?? ''} onChange={(e) => change({ text: e.target.value })} /></label>}
      {step.action === 'key' && (
        <label><span>Which key</span>
          <select className="input" value={step.text} onChange={(e) => change({ text: e.target.value })}>{KEYS.map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select>
        </label>
      )}
      {step.action !== 'none' && step.action !== 'key' && <label className="media-grow"><span>What is there</span><input className="input" value={step.target ?? ''} placeholder="the Save button" onChange={(e) => change({ target: e.target.value })} /></label>}
      <label className="media-grow"><span>Instruction</span><input className="input" value={step.say ?? ''} placeholder={instruction({ ...step, say: '' }) || 'Words to show'} onChange={(e) => change({ say: e.target.value })} /></label>
    </div>
  );
}
