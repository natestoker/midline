import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AudioProps, ImageProps } from '../schema/types';
import { explainServiceError } from '../assistant/openai';
import { isAbort, loadKey, saveKey, type KeyOwner } from '../assistant/client';
import {
  PICTURE_SERVICES, SOUND_KEYS_URL, SOUND_MAX_SECONDS, makePicture, makeSound, type PictureService, type PictureShape
} from '../assistant/media';
import { useProjectStore, walkBlocks } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { placeSize } from './mediaLibrary';
import { CheckboxInput } from './fields';
import { Modal } from './Modal';

// Insert > Image > Make a picture with AI, and Insert > Audio > Make a sound
// effect with AI. The author sees or hears the result before it goes on the
// slide, and uses their own account with the service.

const close = () => useUiStore.getState().setTool(null);

export function AiMediaDialogs() {
  const tool = useUiStore((s) => s.tool);
  if (tool === 'aiPicture') return <PictureInner />;
  if (tool === 'aiSound') return <SoundInner />;
  return null;
}

function useKey(owner: KeyOwner) {
  const [held, setHeld] = useState(() => ({ owner, ...loadKey(owner) }));
  // Another service was picked: its own key, from this render on.
  const state = held.owner === owner ? held : { owner, ...loadKey(owner) };
  const set = (key: string, remembered: boolean) => { setHeld({ owner, key, remembered }); saveKey(owner, key.trim(), remembered); };
  return { key: state.key.trim(), raw: state.key, remembered: state.remembered, set };
}

function KeyFields({ name, url, hook, children }: { name: string; url: string; hook: ReturnType<typeof useKey>; children?: ReactNode }) {
  // Open when there is no key yet, and it stays open while one is typed.
  const [open, setOpen] = useState(!hook.key);
  return (
    <details className="hint-details" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Your {name} account</summary>
      <div className="aim-fields">
        <label className="field"><span className="field-label">API key</span>
          <input className="input" type="password" autoComplete="off" spellCheck={false} value={hook.raw} onChange={(e) => hook.set(e.target.value, hook.remembered)} />
        </label>
        {children}
        <CheckboxInput label="Remember it on this computer" checked={hook.remembered} onChange={(on) => hook.set(hook.raw, on)} />
        <p className="hint">The key stays in this browser and is never saved in the course. {name} charges your account for what you make. <a href={url} target="_blank" rel="noopener noreferrer">Get a key<span className="sr-only"> (opens in a new tab)</span></a></p>
      </div>
    </details>
  );
}

// One request at a time, with a way to stop it.
function useMaker<T>(name: string) {
  const [made, setMade] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const run = async (make: (signal: AbortSignal) => Promise<T>) => {
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true); setError('');
    try {
      setMade(await make(controller.signal));
    } catch (e) {
      if (isAbort(e)) return;
      setError(e instanceof TypeError
        ? `Could not reach ${name}. Check your connection. Some networks block it.`
        : explainServiceError(e, name) ?? (e instanceof Error ? e.message : String(e)));
    } finally { setBusy(false); }
  };
  return { made, busy, error, run, stop: () => abort.current?.abort() };
}

// ---- a picture ---------------------------------------------------------------

const LAST = 'midline.aiPicture.service';
const lastService = (): PictureService => {
  try { const s = localStorage.getItem(LAST); if (PICTURE_SERVICES.some((p) => p.id === s)) return s as PictureService; } catch { /* storage is off */ }
  return PICTURE_SERVICES.find((p) => loadKey(p.id).key)?.id ?? 'openai';
};

function PictureInner() {
  const [service, setService] = useState<PictureService>(lastService);
  const info = PICTURE_SERVICES.find((p) => p.id === service)!;
  const key = useKey(service);
  const [model, setModel] = useState('');
  const [prompt, setPrompt] = useState('');
  const [shape, setShape] = useState<PictureShape>('wide');
  const [clear, setClear] = useState(false);
  const [alt, setAlt] = useState('');
  const maker = useMaker<{ src: string; by: string }>(info.name);
  // An empty picture box that is selected gets the picture.
  const target = useProjectStore((s) => {
    const slide = s.project.slides.find((x) => x.id === s.selection.slideId);
    const b = slide?.layers.flatMap((l) => walkBlocks(l.blocks)).find((x) => x.id === s.selection.blockId);
    return b?.type === 'image' && !(b.props as ImageProps).src ? b.id : null;
  });

  const pick = (id: PictureService) => { setService(id); setModel(''); try { localStorage.setItem(LAST, id); } catch { /* not kept */ } };
  const make = () => {
    const by = `${info.name}, ${model.trim() || info.model}`;
    void maker.run(async (signal) => ({ src: await makePicture({ service, apiKey: key.key, model, prompt, shape, seeThrough: clear && info.seeThrough }, signal), by }));
  };

  const add = async () => {
    if (!maker.made) return;
    const { src, by } = maker.made;
    const put = (p: ImageProps) => { p.src = src; p.alt = alt.trim(); p.credit = `Made with AI (${by})`; delete p.placeholder; };
    const st = useProjectStore.getState();
    if (target) st.updateBlock(target, (b) => put(b.props as ImageProps));
    else {
      const slide = st.project.slides.find((s) => s.id === st.selection.slideId)!;
      const img = new Image();
      img.src = src;
      await img.decode().catch(() => undefined);
      const size = placeSize(img.naturalWidth || 1024, img.naturalHeight || 1024, slide.width, slide.height);
      st.addBlock('image', (b) => { b.name = 'AI picture'; b.w = size.w; b.h = size.h; put(b.props as ImageProps); (b.props as ImageProps).fit = 'contain'; }, { x: slide.width / 2, y: slide.height / 2 });
    }
    close();
  };

  return (
    <Modal title="Make a picture with AI" onClose={close} width="620px">
      <div className="ai-job">
        <form onSubmit={(e) => { e.preventDefault(); make(); }}>
          <label className="field"><span className="field-label">Describe the picture</span>
            <textarea className="input" rows={3} value={prompt} placeholder="A nurse washing their hands at a clinic sink, flat illustration, soft colors" onChange={(e) => setPrompt(e.target.value)} />
          </label>
          <div className="media-form">
            <label><span>Service</span>
              <select className="input" value={service} onChange={(e) => pick(e.target.value as PictureService)}>
                {PICTURE_SERVICES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </label>
            <label><span>Shape</span>
              <select className="input" value={shape} onChange={(e) => setShape(e.target.value as PictureShape)}>
                <option value="wide">Wide</option><option value="square">Square</option><option value="tall">Tall</option>
              </select>
            </label>
          </div>
          {info.seeThrough && <CheckboxInput label="Transparent background" checked={clear} onChange={setClear} />}
          <KeyFields key={service} name={info.name} url={info.keysUrl} hook={key}>
            <label className="field"><span className="field-label">Model</span>
              <input className="input" value={model} placeholder={info.model} spellCheck={false} onChange={(e) => setModel(e.target.value)} />
            </label>
          </KeyFields>
          <p className="hint">Only your description is sent to {info.name}. Check the picture for mistakes, and that you may use it, before you publish.</p>
          <div className="modal-actions">
            {maker.busy
              ? <button type="button" className="btn" onClick={maker.stop}>Stop</button>
              : <button type="submit" className={`btn${maker.made ? '' : ' btn-accent'}`} disabled={!prompt.trim() || !key.key}>{maker.made ? 'Make another' : 'Make the picture'}</button>}
          </div>
        </form>
        {maker.error && <p className="tr-result err" role="alert">{maker.error}</p>}
        <p className="ai-status" role="status">{maker.busy ? 'Making the picture. This can take a minute.' : maker.made ? 'Here is the picture.' : ''}</p>
        {maker.made && (
          <>
            <img className="aim-picture" src={maker.made.src} alt="The picture that was made" />
            <label className="field"><span className="field-label">Alt text</span>
              <input className="input" value={alt} placeholder="What the picture shows, for screen readers" onChange={(e) => setAlt(e.target.value)} />
            </label>
            <div className="modal-actions"><button type="button" className="btn btn-accent" onClick={() => { void add(); }}>{target ? 'Put it in the picture box' : 'Add to the slide'}</button></div>
          </>
        )}
      </div>
    </Modal>
  );
}

// ---- a sound effect ------------------------------------------------------------

function SoundInner() {
  const key = useKey('elevenlabs');
  const [prompt, setPrompt] = useState('');
  const [seconds, setSeconds] = useState('');
  const [loop, setLoop] = useState(false);
  const maker = useMaker<{ src: string; name: string }>('ElevenLabs');
  const make = () => {
    const name = prompt.trim().slice(0, 40);
    void maker.run(async (signal) => ({ src: await makeSound({ apiKey: key.key, prompt, seconds: Number(seconds) || undefined, loop }, signal), name }));
  };
  const add = () => {
    if (!maker.made) return;
    const { src, name } = maker.made;
    useProjectStore.getState().addBlock('audio', (b) => { b.name = name; const p = b.props as AudioProps; p.src = src; p.label = name; });
    close();
  };
  return (
    <Modal title="Make a sound effect with AI" onClose={close} width="560px">
      <div className="ai-job">
        <form onSubmit={(e) => { e.preventDefault(); make(); }}>
          <label className="field"><span className="field-label">Describe the sound</span>
            <textarea className="input" rows={2} value={prompt} placeholder="A door closing softly in a quiet hallway" onChange={(e) => setPrompt(e.target.value)} />
          </label>
          <div className="media-form">
            <label><span>Seconds (empty = whatever fits)</span>
              <input className="input" type="number" min={0.5} max={SOUND_MAX_SECONDS} step={0.5} value={seconds} onChange={(e) => setSeconds(e.target.value)} />
            </label>
          </div>
          <CheckboxInput label="Make it loop without a gap" checked={loop} onChange={setLoop} />
          <KeyFields name="ElevenLabs" url={SOUND_KEYS_URL} hook={key} />
          <p className="hint">Only your description is sent to ElevenLabs. For narration, use the voices under Narration, which run on your computer for free.</p>
          <div className="modal-actions">
            {maker.busy
              ? <button type="button" className="btn" onClick={maker.stop}>Stop</button>
              : <button type="submit" className={`btn${maker.made ? '' : ' btn-accent'}`} disabled={!prompt.trim() || !key.key}>{maker.made ? 'Make another' : 'Make the sound'}</button>}
          </div>
        </form>
        {maker.error && <p className="tr-result err" role="alert">{maker.error}</p>}
        <p className="ai-status" role="status">{maker.busy ? 'Making the sound...' : maker.made ? 'Listen to it, then add it.' : ''}</p>
        {maker.made && (
          <>
            <audio className="aim-audio" controls src={maker.made.src} aria-label="The sound that was made" />
            <div className="modal-actions"><button type="button" className="btn btn-accent" onClick={add}>Add to the slide</button></div>
          </>
        )}
      </div>
    </Modal>
  );
}
