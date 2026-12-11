import { useEffect, useId, useRef, useState } from 'react';
import {
  baseUrlOf, DEFAULT_CUSTOM_URL, explainError, isReady, loadKey, modelOf, providerOf, PROVIDERS,
  type AssistantSettings, type ProviderId
} from '../assistant/client';
import { listModels } from '../assistant/openai';
import { useAssistantStore, type ChatItem } from '../state/assistantStore';
import { useProjectStore } from '../state/projectStore';
import { Lucide } from './lucide';
import { useUiStore } from '../state/uiStore';

// The AI Assistant: a chat in the right panel that edits the open course
// through the AI service the author chooses, with their own key.

const IDEAS = [
  'Add a title slide for this course',
  'Add a multiple choice question about this slide',
  'Add a button here that opens a layer with more detail'
];

export function AssistantPanel() {
  const apiKey = useAssistantStore((s) => s.apiKey);
  const saved = useAssistantStore((s) => s.settings);
  const [settings, setSettings] = useState(false);
  const ready = isReady(saved, apiKey);
  if (!ready || settings) return <AssistantSetup first={!ready} onDone={() => setSettings(false)} />;
  return <Chat onSettings={() => setSettings(true)} />;
}

function Chat({ onSettings }: { onSettings: () => void }) {
  const items = useAssistantStore((s) => s.items);
  const busy = useAssistantStore((s) => s.busy);
  const ask = useAssistantStore((s) => s.ask);
  const stop = useAssistantStore((s) => s.stop);
  const newChat = useAssistantStore((s) => s.newChat);
  const [draft, setDraft] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);

  // Keep the newest line in view as the reply grows.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items]);

  const send = (text: string) => {
    if (!text.trim() || busy) return;
    setDraft('');
    void ask(text);
    boxRef.current?.focus();
  };

  return (
    <div className="as-root">
      <div className="as-bar">
        <span className="as-title">Assistant</span>
        <button className="btn btn-ghost btn-icon" onClick={newChat} disabled={items.length === 0} title="Start a new chat" aria-label="Start a new chat"><Lucide name="plus" size={14} /></button>
        <button className="btn btn-ghost btn-icon" onClick={onSettings} title="Assistant settings" aria-label="Assistant settings"><Lucide name="settings" size={14} /></button>
      </div>
      <div className="as-tools" role="group" aria-label="AI tools">
        <button type="button" className="as-tool" onClick={() => useUiStore.getState().setTool('aiAlt')} title="Write a description for every picture that has none">Alt text</button>
        <button type="button" className="as-tool" onClick={() => useUiStore.getState().setTool('aiQuiz')} title="Write quiz questions from the course's own text">Quiz questions</button>
        <button type="button" className="as-tool" onClick={() => useUiStore.getState().setTool('translate')} title="Translate the course text into another language">Translate</button>
      </div>
      <div className="as-log" ref={logRef} role="log" aria-label="Conversation with the assistant" aria-live="polite" tabIndex={0}>
        {items.length === 0 ? (
          <div className="as-empty">
            <p>Say what you want changed, in your own words. The assistant edits the course for you, and one Undo takes back everything it did for a request.</p>
            <div className="as-ideas">
              {IDEAS.map((idea) => <button key={idea} className="as-idea" onClick={() => send(idea)}>{idea}</button>)}
            </div>
          </div>
        ) : items.map((item) => <Bubble key={item.id} item={item} />)}
      </div>
      <form className="as-compose" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
        <textarea
          ref={boxRef}
          className="input as-box"
          rows={3}
          value={draft}
          aria-label="Message to the assistant"
          placeholder="Ask for a change to the course"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); }
          }}
        />
        <div className="as-compose-row">
          <span className="as-hint">Enter to send, Shift+Enter for a new line</span>
          {busy
            ? <button type="button" className="btn" onClick={stop}><Lucide name="square" size={12} /> Stop</button>
            : <button type="submit" className="btn btn-accent" disabled={!draft.trim()}>Send</button>}
        </div>
      </form>
    </div>
  );
}

function Bubble({ item }: { item: ChatItem }) {
  const project = useProjectStore((s) => s.project);
  const undoTurn = useAssistantStore((s) => s.undoTurn);
  if (item.role === 'user') {
    return <div className="as-msg as-user"><span className="as-who">You</span><p>{item.parts.map((p) => (p.kind === 'text' ? p.text : '')).join('')}</p></div>;
  }
  const canUndo = !!item.after && item.after === project && item.state !== 'working';
  return (
    <div className={`as-msg as-claude${item.state === 'error' ? ' failed' : ''}`}>
      <span className="as-who">Assistant</span>
      {item.parts.map((p, i) => p.kind === 'text'
        ? <p key={i}>{p.text}</p>
        : (
          <div key={i} className={`as-step${p.ok ? '' : ' bad'}`}>
            <Lucide name={p.ok ? 'check' : 'triangle-alert'} size={12} />
            <span title={p.ok ? undefined : p.note}>{p.ok ? p.note : `A step did not work, so it tried another way. ${p.note.split('. ')[0].replace(/\.$/, '')}.`}</span>
          </div>
        ))}
      {item.state === 'working' && <div className="as-working" role="status"><span className="as-dot" /><span className="as-dot" /><span className="as-dot" /><span className="as-sr">Working</span></div>}
      {item.notice && <p className={`as-notice${item.state === 'error' ? ' bad' : ''}`}>{item.notice}</p>}
      {canUndo && <button className="btn as-undo" onClick={() => undoTurn(item.id)}><Lucide name="undo-2" size={12} /> Undo these changes</button>}
    </div>
  );
}

function AssistantSetup({ first, onDone }: { first: boolean; onDone: () => void }) {
  const saved = useAssistantStore((s) => s.settings);
  const setup = useAssistantStore((s) => s.setup);
  const hasChat = useAssistantStore((s) => s.items.length > 0);
  const [provider, setProvider] = useState<ProviderId>(saved.provider);
  const [models, setModels] = useState(saved.models);
  const [customUrl, setCustomUrl] = useState(saved.customUrl);
  const kept = loadKey(provider);
  const [key, setKeyText] = useState('');
  const [remember, setRemember] = useState(kept.remembered);
  const [forget, setForget] = useState(false);
  const [found, setFound] = useState<string[]>([]);
  const [finding, setFinding] = useState('');
  const listId = useId();

  const p = providerOf(provider);
  const draft: AssistantSettings = { provider, models, customUrl };
  const model = modelOf(draft);
  const hasKey = !forget && (!!key.trim() || !!kept.key);
  const usable = isReady(draft, key.trim() || (forget ? '' : kept.key));

  const pick = (id: ProviderId) => {
    setProvider(id);
    setKeyText(''); setForget(false); setFound([]); setFinding('');
    setRemember(loadKey(id).remembered);
  };

  const findModels = async () => {
    setFinding('Looking...');
    try {
      const list = await listModels(baseUrlOf(draft), key.trim() || kept.key);
      setFound(list);
      setFinding(list.length ? `${list.length} models found. Pick one from the list in the box.` : 'The service listed no models.');
    } catch (e) {
      setFinding(explainError(e, provider));
    }
  };

  const save = () => {
    setup(draft, forget ? '' : key.trim() ? key : undefined, remember);
    onDone();
  };

  return (
    <form className="panel-scroll as-settings" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h3 className="panel-title">{first ? 'Set up the assistant' : 'Assistant settings'}</h3>
      {first && (
        <p className="as-note">
          Ask for a change in your own words (add slides, write questions, wire up triggers, tidy a layout) and the assistant makes it. It runs on an AI service you choose, with your own account there. Midline does not supply one.
        </p>
      )}
      <div className="as-field">
        <label htmlFor={`${listId}-f1`}>AI service</label>
        <select id={`${listId}-f1`} className="input" value={provider} onChange={(e) => pick(e.target.value as ProviderId)}>
          {PROVIDERS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
      </div>
      {provider === 'custom' && (
        <div className="as-field">
          <label htmlFor={`${listId}-f2`}>Address</label>
          <input id={`${listId}-f2`} className="input" type="url" spellCheck={false} value={customUrl} onChange={(e) => setCustomUrl(e.target.value)} placeholder={DEFAULT_CUSTOM_URL} />
          <span className="as-sub">Any service that speaks the OpenAI chat format. Ollama on this computer is {DEFAULT_CUSTOM_URL}; LM Studio is http://localhost:1234/v1.</span>
        </div>
      )}
      <div className="as-field">
        <label htmlFor={`${listId}-f3`}>{kept.key && !forget ? 'Replace the API key' : provider === 'custom' ? 'API key (if it needs one)' : 'API key'}</label>
        <input id={`${listId}-f3`}
          className="input" type="password" autoComplete="off" spellCheck={false}
          value={key} placeholder={kept.key && !forget ? 'A key is saved. Paste a new one to replace it.' : p.keyHint}
          onChange={(e) => { setKeyText(e.target.value); setForget(false); }}
        />
      </div>
      <label className="as-check">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        <span>Remember the key on this computer</span>
      </label>
      <p className="as-note">
        {p.keysUrl && <>Get a key from <a href={p.keysUrl} target="_blank" rel="noreferrer noopener">{p.name}</a>. </>}
        The key stays in this browser{remember ? '' : ' until you close the tab'} and is never saved in the course or anything you publish. Usage is billed by {provider === 'custom' ? 'that service' : p.name} to your account there. What you ask, and the parts of the course the assistant reads, are sent to {provider === 'custom' ? 'the address above' : p.name}.
      </p>
      <div className="as-field">
        <label htmlFor={`${listId}-f4`}>Model</label>
        {p.models ? (
          <select id={`${listId}-f4`} className="input" value={model} onChange={(e) => setModels({ ...models, [provider]: e.target.value })}>
            {p.models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        ) : (
          <input id={`${listId}-f4`} className="input" type="text" spellCheck={false} list={listId} value={models[provider] ?? ''} placeholder={p.modelHint} onChange={(e) => setModels({ ...models, [provider]: e.target.value })} />
        )}
      </div>
      {!p.models && (
        <>
          <datalist id={listId}>{found.map((m) => <option key={m} value={m} />)}</datalist>
          <div className="as-settings-row">
            <button type="button" className="btn" onClick={() => { void findModels(); }} disabled={provider !== 'custom' && !hasKey}>List the models</button>
          </div>
          <p className="as-note" role="status">{finding || 'The model must be one that can use tools (most current chat models can).'}</p>
        </>
      )}
      {hasChat && <p className="as-note">Changing the service or the model starts a new chat.</p>}
      <div className="as-settings-row">
        <button type="submit" className="btn btn-accent" disabled={first && !usable}>{first ? 'Save and start' : 'Done'}</button>
        {!first && <button type="button" className="btn" onClick={onDone}>Cancel</button>}
        {kept.key && !forget && <button type="button" className="btn" onClick={() => { setForget(true); setKeyText(''); }}>Forget the key</button>}
      </div>
      {forget && <p className="as-note" role="status">The saved key will be forgotten when you choose {first ? 'Save and start' : 'Done'}.</p>}
    </form>
  );
}
