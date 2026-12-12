// Which model the assistant asks for: Gemini's default, and saved choices of
// a model Google no longer offers moving to it. No service is called.
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); }
};
(globalThis as any).sessionStorage = (globalThis as any).localStorage;

import {
  GEMINI_DEFAULT_MODEL, isReady, isRetiredModel, loadSettings, migrateModels, modelOf, providerOf, usableModels,
  type AssistantSettings
} from '../src/assistant/client';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const gemini = (model?: string): AssistantSettings => ({ provider: 'gemini', models: model === undefined ? {} : { gemini: model }, customUrl: '' });

// ---- the default ----------------------------------------------------------
eq('Gemini has a default model', providerOf('gemini').defaultModel, GEMINI_DEFAULT_MODEL);
eq('the default is not a retired model', isRetiredModel('gemini', GEMINI_DEFAULT_MODEL), false);
eq('the default is gemini-3.5-flash-lite', GEMINI_DEFAULT_MODEL, 'gemini-3.5-flash-lite');
eq('with no model chosen, Gemini asks for the default', modelOf(gemini()), 'gemini-3.5-flash-lite');
eq('an empty model field means the default', modelOf(gemini('  ')), 'gemini-3.5-flash-lite');
eq('a fresh key is enough to start Gemini', isReady(gemini(), 'k'), true);
eq('a model the author picked is kept', modelOf(gemini('gemini-3.5-flash')), 'gemini-3.5-flash');
eq('a name copied from Google\'s list loses its models/ prefix', modelOf(gemini('models/gemini-3.5-flash')), 'gemini-3.5-flash');
eq('a retired model is never sent', modelOf(gemini('gemini-2.5-flash-lite')), 'gemini-3.5-flash-lite');
eq('nor with the models/ prefix', modelOf(gemini('models/gemini-2.5-flash-lite')), 'gemini-3.5-flash-lite');
eq('gemini-2.5-pro is retired too', modelOf(gemini('models/gemini-2.5-pro')), 'gemini-3.5-flash-lite');
eq('so is any dated or preview 2.x name', isRetiredModel('gemini', 'gemini-2.5-pro-preview-06-05'), true);
eq('and any 1.x name', isRetiredModel('gemini', 'gemini-1.0-pro'), true);
eq('a 3.x model is not retired', isRetiredModel('gemini', 'gemini-3.8-flash'), false);
eq('gemma models are left alone', isRetiredModel('gemini', 'gemma-3-27b-it'), false);
eq('other services still need a model name', modelOf({ provider: 'openai', models: {}, customUrl: '' }), '');
eq('a gemini name means nothing to other services', isRetiredModel('openrouter', 'gemini-2.5-flash-lite'), false);

// ---- moving saved choices -------------------------------------------------
const { models, moved } = migrateModels({ gemini: 'gemini-2.5-flash-lite', openai: 'gpt-x' });
eq('a saved retired Gemini model moves to the default', models, { gemini: 'gemini-3.5-flash-lite', openai: 'gpt-x' });
eq('the move is reported', moved, [{ provider: 'gemini', from: 'gemini-2.5-flash-lite', to: 'gemini-3.5-flash-lite' }]);
eq('a current saved model stays', migrateModels({ gemini: 'gemini-3.5-flash' }).moved, []);

store.set('midline.assistant.settings', JSON.stringify({ provider: 'gemini', models: { gemini: 'gemini-2.5-flash-lite', custom: 'qwen3:8b' }, customUrl: 'http://localhost:11434/v1' }));
const loaded = loadSettings();
eq('settings saved with the old model load with the new one', [loaded.provider, loaded.models.gemini, loaded.models.custom], ['gemini', 'gemini-3.5-flash-lite', 'qwen3:8b']);
eq('and the move is written back', JSON.parse(store.get('midline.assistant.settings')!).models.gemini, 'gemini-3.5-flash-lite');

// ---- List the models ------------------------------------------------------
eq('List the models leaves out retired models', usableModels('gemini', ['gemini-2.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.5-flash-lite']), ['gemini-3.5-flash', 'gemini-3.5-flash-lite']);
eq('and leaves other services\' lists alone', usableModels('openai', ['gemini-2.5-flash-lite']), ['gemini-2.5-flash-lite']);

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
