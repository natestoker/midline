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
  // Used when the author leaves the model name empty, so a fresh key works
  // straight away. Keep it to a model the service offers new accounts.
  defaultModel?: string;
  // Models the service has retired or no longer offers to new accounts. A
  // saved choice of one moves to defaultModel, and List the models leaves
  // them out.
  retiredModels?: string[];
  // A whole retired family, for names the list above does not spell out
  // (dated and -preview variants, and models retired after it was written).
  retiredPattern?: RegExp;
}

// Google stopped offering gemini-2.5-flash-lite to new users in late 2026
// ("no longer available to new users"), and routes gemini-2.5-flash to
// gemini-3.5-flash-lite from 1 December 2026. See
// https://ai.google.dev/gemini-api/docs/deprecations
export const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_RETIRED_MODELS = [
  'gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.0-flash-lite',
  'gemini-2.0-flash-001', 'gemini-2.0-flash-lite-001', 'gemini-1.5-flash', 'gemini-1.5-flash-8b', 'gemini-1.5-pro',
  'gemini-2.5-pro'
];
// Every Gemini 1.x and 2.x model: Google turned gemini-2.5-pro away for new
// users too (December 2026), so the whole generation is treated as gone.
export const GEMINI_RETIRED_PATTERN = /^gemini-[12]\./;

export const PROVIDERS: Provider[] = [
  { id: 'claude', label: 'Claude (Anthropic)', name: 'Claude', keysUrl: 'https://platform.claude.com/settings/keys', keyHint: 'sk-ant-...', models: CLAUDE_MODELS },
  { id: 'openai', label: 'OpenAI', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', keysUrl: 'https://platform.openai.com/api-keys', keyHint: 'sk-...', modelHint: 'The model name, as OpenAI lists it' },
  { id: 'gemini', label: 'Google Gemini', name: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', keysUrl: 'https://aistudio.google.com/apikey', keyHint: 'Your Gemini API key', modelHint: 'The model name, as Google lists it', defaultModel: GEMINI_DEFAULT_MODEL, retiredModels: GEMINI_RETIRED_MODELS, retiredPattern: GEMINI_RETIRED_PATTERN },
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

// Services with a key here: the ones the assistant talks to, and ElevenLabs
// for sound effects.
export type KeyOwner = ProviderId | 'elevenlabs';

export function loadKey(provider: KeyOwner): { key: string; remembered: boolean } {
  try {
    const kept = localStorage.getItem(KEY + provider);
    if (kept) return { key: kept, remembered: true };
    return { key: sessionStorage.getItem(KEY + provider) ?? '', remembered: false };
  } catch { return { key: '', remembered: false }; }
}

export function saveKey(provider: KeyOwner, key: string, remember: boolean): void {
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
    const { models, moved } = migrateModels(typeof kept.models === 'object' && kept.models ? kept.models : {});
    const settings: AssistantSettings = {
      provider: PROVIDERS.some((p) => p.id === kept.provider) ? kept.provider! : base.provider,
      models,
      customUrl: typeof kept.customUrl === 'string' && kept.customUrl ? kept.customUrl : base.customUrl
    };
    // Keep the move, so the retired name is not sent again.
    if (moved.length) saveSettings(settings);
    return settings;
  } catch { return base; }
}

// A model name as the author or the service wrote it: Google's list says
// "models/gemini-...".
const bareModel = (name: string): string => name.trim().replace(/^models\//, '');

export function isRetiredModel(provider: ProviderId, name: string): boolean {
  const p = providerOf(provider);
  const bare = bareModel(name).toLowerCase();
  return !!p.retiredModels?.includes(bare) || !!p.retiredPattern?.test(bare);
}

// Saved choices of a retired model move to the service's default.
export function migrateModels(models: Partial<Record<ProviderId, string>>): {
  models: Partial<Record<ProviderId, string>>;
  moved: { provider: ProviderId; from: string; to: string }[];
} {
  const out: Partial<Record<ProviderId, string>> = { ...models };
  const moved: { provider: ProviderId; from: string; to: string }[] = [];
  for (const p of PROVIDERS) {
    const chosen = out[p.id];
    if (typeof chosen !== 'string' || !p.defaultModel || !isRetiredModel(p.id, chosen)) continue;
    out[p.id] = p.defaultModel;
    moved.push({ provider: p.id, from: chosen, to: p.defaultModel });
  }
  return { models: out, moved };
}

// What List the models shows: the service's list less the retired models.
export function usableModels(provider: ProviderId, listed: string[]): string[] {
  return listed.filter((m) => !isRetiredModel(provider, m));
}

export function saveSettings(settings: AssistantSettings): void {
  try { localStorage.setItem(SETTINGS, JSON.stringify(settings)); } catch { /* not kept */ }
}

// ---- using it ----------------------------------------------------------------

export function modelOf(settings: AssistantSettings): string {
  const p = providerOf(settings.provider);
  const chosen = settings.models[p.id]?.trim() ?? '';
  if (p.models) return p.models.some((m) => m.id === chosen) ? chosen : p.models[0].id;
  if (p.defaultModel && (!chosen || isRetiredModel(p.id, chosen))) return p.defaultModel;
  return bareModel(chosen);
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
