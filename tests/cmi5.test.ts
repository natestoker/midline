import { Cmi5Adapter, CMI5_CATEGORY, MOVEON_CATEGORY, MASTERY_EXT, readCmi5Launch } from '../src/tracking/cmi5';
import { cmi5Xml } from '../src/publish/manifests';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const mem = () => { const m: Record<string, string> = {}; return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; } }; };
const actor = { objectType: 'Agent', account: { homePage: 'https://lms.test', name: 'learner-1' } };
const AU = 'https://lms.test/au/1';
const launchQuery = '?' + new URLSearchParams({
  endpoint: 'https://lrs.test/xapi/', fetch: 'https://lms.test/fetch/abc', actor: JSON.stringify(actor),
  registration: 'reg-1', activityId: AU
});

interface Lms { statements: any[]; fetchCalls: number; states: Record<string, string>; calls: string[]; prefs?: any }
function setup(launchData: any, prefs?: any): Lms {
  const lms: Lms = { statements: [], fetchCalls: 0, states: {}, calls: [], prefs };
  (globalThis as any).window = { location: { search: launchQuery, assign() {} } };
  (globalThis as any).localStorage = mem();
  (globalThis as any).sessionStorage = mem();
  (globalThis as any).fetch = async (url: string, init: any = {}) => {
    const json = (o: any, status = 200) => ({ ok: status < 300, status, json: async () => o, text: async () => JSON.stringify(o) });
    if (url === 'https://lms.test/fetch/abc') { lms.fetchCalls++; return json({ 'auth-token': 'TOKEN' }); }
    if (init.headers?.Authorization !== 'Basic TOKEN') return json({}, 401);
    lms.calls.push(new URL(url).pathname.replace('/xapi/', ''));
    if (url.startsWith('https://lrs.test/xapi/agents/profile')) {
      const q = new URL(url).searchParams;
      if (q.get('profileId') !== 'cmi5LearnerPreferences' || JSON.parse(q.get('agent')!).account.name !== 'learner-1') return json({}, 400);
      return lms.prefs ? json(lms.prefs) : json({}, 404);
    }
    if (url.startsWith('https://lrs.test/xapi/activities/state')) {
      const id = new URL(url).searchParams.get('stateId')!;
      if (id === 'LMS.LaunchData') return json(launchData);
      if (init.method === 'PUT') { lms.states[id] = init.body; return json({}, 204); }
      return lms.states[id] ? { ok: true, status: 200, text: async () => lms.states[id] } : json({}, 404);
    }
    if (url === 'https://lrs.test/xapi/statements') { lms.statements.push(JSON.parse(init.body)); return json(['id']); }
    return json({}, 404);
  };
  return lms;
}
const template = { contextActivities: { grouping: [{ id: 'https://lms.test/course/1' }] }, extensions: { 'https://w3id.org/xapi/cmi5/context/extensions/sessionid': 'sess-1' } };
const verbs = (l: Lms) => l.statements.map((s) => s.verb.display['en-US']);
const cats = (s: any) => (s.context.contextActivities?.category ?? []).map((c: any) => c.id);

(async () => {
  eq('launch params need all five', readCmi5Launch('?endpoint=x&fetch=y'), null);

  // Normal launch, LMS mastery 0.8, a course that is not gated.
  let lms = setup({ contextTemplate: template, launchMode: 'Normal', masteryScore: 0.8, returnURL: 'https://lms.test/back' });
  let a = new Cmi5Adapter();
  a.initialize('Safety');
  a.handle({ type: 'slideViewed', slideId: 's1', index: 0, total: 2 });
  a.handle({ type: 'interaction', blockId: 'q1', response: 'B', correct: true, attempt: 1, latencyMs: 1200,
    detail: { kind: 'choice', description: 'Pick', choices: ['A', 'B'], learner: [1], correct: [1] } });
  a.handle({ type: 'scored', score: 60, passed: true, gated: false });
  a.handle({ type: 'scored', score: 90, passed: true, gated: false });
  a.handle({ type: 'completed' });
  a.terminate();
  a.handle({ type: 'slideViewed', slideId: 's2', index: 1, total: 2 });
  await a.flush();
  eq('order: initialized first, terminated last, nothing after', verbs(lms), ['initialized', 'experienced', 'answered', 'passed', 'completed', 'terminated']);
  eq('auth token fetched once', lms.fetchCalls, 1);
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  eq('every statement has its own UUID id (cmi5 9.1.0.0-1)', lms.statements.every((x) => UUID.test(x.id)) && new Set(lms.statements.map((x) => x.id)).size === lms.statements.length, true);
  eq('learner preferences are read before the first statement (cmi5 11.0.0.0-3)', lms.calls.indexOf('agents/profile') >= 0 && lms.calls.indexOf('agents/profile') < lms.calls.indexOf('statements'), true);
  const [init, exp, ans, passed, completed, term] = lms.statements;
  eq('object is the AU', [init.object.id, passed.object.id, term.object.id], [AU, AU, AU]);
  eq('registration on every statement', lms.statements.every((s) => s.context.registration === 'reg-1'), true);
  eq('session id from template', term.context.extensions['https://w3id.org/xapi/cmi5/context/extensions/sessionid'], 'sess-1');
  eq('grouping from template kept', passed.context.contextActivities.grouping[0].id, 'https://lms.test/course/1');
  eq('initialized: cmi5 category only', cats(init), [CMI5_CATEGORY]);
  eq('passed: cmi5 + moveon', cats(passed), [CMI5_CATEGORY, MOVEON_CATEGORY]);
  eq('completed: cmi5 + moveon', cats(completed), [CMI5_CATEGORY, MOVEON_CATEGORY]);
  eq('allowed statements carry no cmi5 category', [cats(exp), cats(ans)], [[], []]);
  eq('allowed statements point at the AU as parent', ans.context.contextActivities.parent[0].id, AU);
  eq('passed has score, mastery ext and duration', [passed.result.score.scaled, passed.context.extensions[MASTERY_EXT], typeof passed.result.duration], [0.9, 0.8, 'string']);
  eq('completed and terminated have duration', [completed.result.completion, typeof completed.result.duration, typeof term.result.duration], [true, 'string', 'string']);
  eq('60 does not pass mastery 0.8', lms.statements.filter((s) => s.verb.display['en-US'] === 'passed').length, 1);

  // Return URL after exit.
  let went = '';
  (globalThis as any).window.location.assign = (u: string) => { went = u; };
  eq('leave goes back', a.leave(), true);
  await a.flush(); await new Promise((r) => setTimeout(r, 0));
  eq('return URL', went, 'https://lms.test/back');

  // Gated course, no LMS mastery: a failing score is reported once, at the end.
  lms = setup({ contextTemplate: template, launchMode: 'Normal' });
  a = new Cmi5Adapter();
  a.initialize('Safety');
  a.handle({ type: 'scored', score: 40, passed: false, gated: true });
  a.handle({ type: 'scored', score: 50, passed: false, gated: true });
  a.terminate();
  await a.flush();
  eq('gated fail', verbs(lms), ['initialized', 'failed', 'terminated']);
  eq('failed: no mastery ext without a mastery score', lms.statements[1].context.extensions[MASTERY_EXT], undefined);
  eq('failed has success false and score', [lms.statements[1].result.success, lms.statements[1].result.score.raw], [false, 50]);

  // Browse mode: only initialized and terminated.
  lms = setup({ contextTemplate: template, launchMode: 'Browse', masteryScore: 0.5 });
  a = new Cmi5Adapter();
  a.initialize('Safety');
  a.handle({ type: 'slideViewed', slideId: 's1', index: 0, total: 1 });
  a.handle({ type: 'scored', score: 90, passed: true, gated: false });
  a.handle({ type: 'completed' });
  a.terminate();
  await a.flush();
  eq('browse mode', verbs(lms), ['initialized', 'terminated']);

  // Resume through the State API, never in LMS.LaunchData.
  lms = setup({ contextTemplate: template, launchMode: 'Normal' });
  a = new Cmi5Adapter();
  a.initialize('Safety');
  await a.flush();
  a.saveResume({ v: 2, si: 3, n: [5, 0], vw: '11110' });
  await new Promise((r) => setTimeout(r, 0));
  eq('resume stored as "resume"', Object.keys(lms.states), ['resume']);
  const b = new Cmi5Adapter();
  b.initialize('Safety');
  eq('resume read back', ((await b.loadResume()) as any)?.si, 3);
  eq('refresh reuses the token', lms.fetchCalls, 1);
  // After terminated the token is spent: a later save stays local.
  b.terminate();
  await b.flush();
  const callsBefore = lms.calls.length;
  b.saveResume({ v: 2, si: 4, n: [5, 0], vw: '11111' });
  await new Promise((r) => setTimeout(r, 0));
  eq('no LRS call after terminated (cmi5 8.1.2.0-2)', lms.calls.slice(callsBefore), []);

  // No launch params: nothing sent, no crash.
  (globalThis as any).window = { location: { search: '' } };
  const c = new Cmi5Adapter();
  eq('no launch, no resume', c.initialize('x'), null);
  c.handle({ type: 'completed' }); c.terminate();

  // Learner preferences document, when the LMS has one.
  const lp = setup({ contextTemplate: template, launchMode: 'Normal' }, { languagePreference: 'fr-CA,en-US', audioPreference: 'off' });
  const ap = new Cmi5Adapter();
  ap.initialize('Prefs');
  ap.terminate();
  await ap.flush();
  eq('learner preferences are kept', ap.learnerPreferences, { languagePreference: 'fr-CA,en-US', audioPreference: 'off' });
  eq('with preferences, statements still go out', lp.statements.map((x) => x.verb.display['en-US']), ['initialized', 'terminated']);

  // Package file.
  const xml = cmi5Xml('Fire & Safety', 'https://x/course/fire', { needsPass: true, masteryScore: 80 });
  eq('cmi5.xml au', /<au id="https:\/\/x\/course\/fire\/au" moveOn="CompletedAndPassed" masteryScore="0.80"/.test(xml), true);
  eq('cmi5.xml escapes', xml.includes('Fire &amp; Safety'), true);
  eq('cmi5.xml no mastery when unset', cmi5Xml('t', 'i', { needsPass: false }).includes('masteryScore'), false);

  if (fails) { console.log(`${fails} failed`); process.exit(1); }
})();
