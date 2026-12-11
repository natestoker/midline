import { CLAUDE_MODELS, claudeDialect, explainClaudeError, hasStandIn, isClaudeAbort } from './claude';
import { chatDialect, explainServiceError } from './openai';
import type { Dialect } from './run';

// Which AI the assistant talks to. Each author brings their own: their own
// account with the service they choose, and their own key. Midline has no
// key of its own and no server in the middle; requests go straight from the
// author's browser to the service.

export type ProviderId = 'claude' | 'openai' | 'gemini' | 'openrouter' | 'custom';

export interface Provider {
  id: ProviderId;
  label: string;        // in the service picker
  name: string;         // in sentences: "Claude did not accept ..."
  // Where requests go, for services that speak the OpenAI chat format.
  // Absent for Claude (its SDK knows) and typed in by the author for custom.
  baseUrl?: string;
  keysUrl?: string;     // where an author gets a key
  keyHint: string;
  // A fixed list to choose from, or a name the author types.
  models?: { id: string; label: string }[];
  modelHint?: string;
}

export const PROVIDERS: Provider[] = [
  { id: 'claude', label: 'Claude (Anthropic)', name: 'Claude', keysUrl: 'https://platform.claude.com/settings/keys', keyHint: 'sk-ant-...', models: CLAUDE_MODELS },
  { id: 'openai', label: 'OpenAI', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', keysUrl: 'https://platform.openai.com/api-keys', keyHint: 'sk-...', modelHint: 'The model name, as OpenAI lists it' },
  { id: 'gemini', label: 'Google Gemini', name: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', keysUrl: 'https://aistudio.google.com/apikey', keyHint: 'Your Gemini API key', modelHint: 'The model name, as Google lists it' },
  { id: 'openrouter', label: 'OpenRouter (many models, one key)', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', keysUrl: 'https://openrouter.ai/keys', keyHint: 'sk-or-...', modelHint: 'maker/model, as OpenRouter lists it' },
  { id: 'custom', label: 'A local model or another service', name: 'The AI service', keyHint: 'Leave empty if it needs none', modelHint: 'The model name, as the service lists it' }
];

export const providerOf = (id: ProviderId): Provider => PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0];

export interface AssistantSettings {
  provider: ProviderId;
  // Per service, so switching back and forth loses nothing.
  models: Partial<Record<ProviderId, string>>;
  // custom only: the address of an OpenAI-style API, such as
  // http://localhost:11434/v1 for Ollama.
  customUrl: string;
}

// ---- what is kept ------------------------------------------------------------
// Keys stay in this browser: in the tab's session storage, or in local
// storage when the author asks for them to be remembered. They are never
// written to the project file, a published course, or anything Midline
// exports.

const KEY = 'midline.assistant.key.';
const SETTINGS = 'midline.assistant.settings';
export const DEFAULT_CUSTOM_URL = 'http://localhost:11434/v1';

export function loadKey(provider: ProviderId): { key: string; remembered: boolean } {
  try {
    const kept = localStorage.getItem(KEY + provider);
    if (kept) return { key: kept, remembered: true };
    return { key: sessionStorage.getItem(KEY + provider) ?? '', remembered: false };
  } catch { return { key: '', remembered: false }; }
}

export function saveKey(provider: ProviderId, key: string, remember: boolean): void {
  try {
    localStorage.removeItem(KEY + provider);
    sessionStorage.removeItem(KEY + provider);
    if (key) (remember ? localStorage : sessionStorage).setItem(KEY + provider, key);
  } catch { /* storage is off; the key lasts until the page closes */ }
}

export function loadSettings(): AssistantSettings {
  const base: AssistantSettings = { provider: 'claude', models: {}, customUrl: DEFAULT_CUSTOM_URL };
  try {
    const kept = JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') as Partial<AssistantSettings>;
    return {
      provider: PROVIDERS.some((p) => p.id === kept.provider) ? kept.provider! : base.provider,
      models: typeof kept.models === 'object' && kept.models ? kept.models : {},
      customUrl: typeof kept.customUrl === 'string' && kept.customUrl ? kept.customUrl : base.customUrl
    };
  } catch { return base; }
}

export function saveSettings(settings: AssistantSettings): void {
  try { localStorage.setItem(SETTINGS, JSON.stringify(settings)); } catch { /* not kept */ }
}

// ---- using it ----------------------------------------------------------------

export function modelOf(settings: AssistantSettings): string {
  const p = providerOf(settings.provider);
  const chosen = settings.models[p.id]?.trim() ?? '';
  if (p.models) return p.models.some((m) => m.id === chosen) ? chosen : p.models[0].id;
  return chosen;
}

export function baseUrlOf(settings: AssistantSettings): string {
  return providerOf(settings.provider).baseUrl ?? settings.customUrl.trim();
}

// Whether there is enough to send a request: a key (a local model may need
// none), a model and, for a custom service, an address.
export function isReady(settings: AssistantSettings, apiKey: string): boolean {
  if (settings.provider === 'claude') return !!apiKey || hasStandIn();
  if (!modelOf(settings)) return false;
  if (settings.provider === 'custom') return /^https?:\/\//i.test(settings.customUrl.trim());
  return !!apiKey;
}

// The conversation's message type differs by service; the store only keeps
// and resends it.
export function createDialect(settings: AssistantSettings, apiKey: string): Dialect<unknown> {
  if (settings.provider === 'claude') return claudeDialect(apiKey, modelOf(settings)) as Dialect<unknown>;
  return chatDialect(baseUrlOf(settings), apiKey, modelOf(settings)) as Dialect<unknown>;
}

export function isAbort(e: unknown): boolean {
  return isClaudeAbort(e) || (e instanceof DOMException && e.name === 'AbortError');
}

export function explainError(e: unknown, provider: ProviderId): string {
  if (e instanceof Error && e.name === 'AskError') return e.message;
  return explainClaudeError(e)
    ?? explainServiceError(e, providerOf(provider).name)
    ?? `Something went wrong: ${e instanceof Error ? e.message : String(e)}`;
}

export { hasStandIn };
