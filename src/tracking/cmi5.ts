import type { ResumeData, TrackingAdapter, TrackingEvent } from './adapter';
import { decodeResume, encodeResume } from './adapter';
import { isoDuration, toWire } from './interactions';
import { ATTEMPT_EXT, VERBS, xapiInteractionObject } from './xapi';

// cmi5 (xAPI with an LMS launch contract). The LMS opens index.html with
// endpoint, fetch, actor, registration and activityId in the query string.
// The AU swaps the one-time fetch URL for an auth token, reads the
// LMS.LaunchData state document (context template, launch mode, mastery
// score, return URL) and the learner's cmi5LearnerPreferences agent profile
// (cmi5 section 11: the AU MUST read it on startup), then sends statements in a fixed order: initialized
// first, terminated last. Statements go out one at a time, in the order the
// events happened; a failed LRS never stops playback.

export const CMI5_CATEGORY = 'https://w3id.org/xapi/cmi5/context/categories/cmi5';
export const MOVEON_CATEGORY = 'https://w3id.org/xapi/cmi5/context/categories/moveon';
export const MASTERY_EXT = 'https://w3id.org/xapi/cmi5/context/extensions/masteryscore';

export interface Cmi5Launch {
  endpoint: string;
  fetchUrl: string;
  actor: any;
  registration: string;
  activityId: string;
}

// The five launch parameters, or null when any is missing (opened outside
// a cmi5 LMS).
export function readCmi5Launch(search: string): Cmi5Launch | null {
  const q = new URLSearchParams(search);
  const endpoint = (q.get('endpoint') ?? '').replace(/\/+$/, '');
  const fetchUrl = q.get('fetch') ?? '';
  const registration = q.get('registration') ?? '';
  const activityId = q.get('activityId') ?? '';
  let actor: any = null;
  try { actor = q.get('actor') ? JSON.parse(q.get('actor')!) : null; } catch { actor = null; }
  if (!endpoint || !fetchUrl || !registration || !activityId || !actor) return null;
  return { endpoint, fetchUrl, actor, registration, activityId };
}

type LaunchMode = 'Normal' | 'Browse' | 'Review';
type Verb = (typeof VERBS)[keyof typeof VERBS];

interface Pending {
  verb: Verb;
  timestamp: string;
  defined: boolean;      // a cmi5 defined statement (gets the cmi5 category)
  object?: any;          // default: the AU itself
  result?: any;
  mastery?: boolean;     // add the mastery score extension (passed / failed)
}

const API_HEADERS = { 'X-Experience-API-Version': '1.0.3' };

// cmi5 9.1.0.0-1: the AU gives every statement its own UUID id.
export function statementId(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const b = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export class Cmi5Adapter implements TrackingAdapter {
  private launch: Cmi5Launch | null = null;
  private title = 'Midline course';
  private token = '';
  private contextTemplate: any = {};
  private launchMode: LaunchMode = 'Normal';
  private masteryScore: number | null = null;
  private returnURL = '';
  private prefs: { languagePreference?: string; audioPreference?: 'on' | 'off' } = {};
  private ok = false;
  private chain: Promise<unknown> = Promise.resolve();
  private ready: Promise<boolean> = Promise.resolve(false);
  private startedAt = Date.now();
  private lastScore: number | null = null;
  private gated = false;
  private lastPassed: boolean | undefined;
  private sentCompleted = false;
  private sentPassed = false;
  private sentFailed = false;
  private terminated = false;

  // Read-only views for tests and the Preview LMS panel.
  get mode(): LaunchMode { return this.launchMode; }
  get mastery(): number | null { return this.masteryScore; }
  get learnerPreferences(): { languagePreference?: string; audioPreference?: 'on' | 'off' } { return this.prefs; }

  initialize(courseTitle: string): ResumeData | null {
    this.title = courseTitle;
    this.startedAt = Date.now();
    this.launch = readCmi5Launch(window.location.search);
    if (!this.launch) {
      console.warn('Midline: no cmi5 launch params; statements disabled, local resume only.');
      return decodeResume(localStorage.getItem(this.localKey()));
    }
    this.ready = this.start();
    this.chain = this.ready;
    const timestamp = new Date().toISOString();
    this.step(() => this.post({ verb: VERBS.initialized, timestamp, defined: true }));
    return decodeResume(localStorage.getItem(this.localKey()));
  }

  private async start(): Promise<boolean> {
    const l = this.launch!;
    try {
      this.token = await this.fetchToken(l.fetchUrl);
      const url = `${l.endpoint}/activities/state?` + new URLSearchParams({
        stateId: 'LMS.LaunchData',
        activityId: l.activityId,
        agent: JSON.stringify(l.actor),
        registration: l.registration
      });
      const res = await fetch(url, { headers: { ...API_HEADERS, Authorization: `Basic ${this.token}` } });
      if (!res.ok) throw new Error(`LMS.LaunchData returned ${res.status}`);
      const data = await res.json();
      this.contextTemplate = data?.contextTemplate ?? {};
      if (data?.launchMode === 'Browse' || data?.launchMode === 'Review') this.launchMode = data.launchMode;
      if (typeof data?.masteryScore === 'number') this.masteryScore = data.masteryScore;
      if (typeof data?.returnURL === 'string') this.returnURL = data.returnURL;
      await this.readLearnerPreferences();
      this.ok = true;
      return true;
    } catch (err) {
      console.warn('Midline cmi5 launch failed; statements disabled.', err);
      return false;
    }
  }

  // cmi5 section 11: read the learner's preferences before the first
  // statement. No document (404) is normal; a failed read never stops the
  // course from reporting.
  private async readLearnerPreferences(): Promise<void> {
    const l = this.launch!;
    try {
      const url = `${l.endpoint}/agents/profile?` + new URLSearchParams({
        agent: JSON.stringify(l.actor),
        profileId: 'cmi5LearnerPreferences'
      });
      const res = await fetch(url, { headers: { ...API_HEADERS, Authorization: `Basic ${this.token}` } });
      if (!res.ok) return;
      const doc = await res.json();
      if (typeof doc?.languagePreference === 'string') this.prefs.languagePreference = doc.languagePreference;
      if (doc?.audioPreference === 'on' || doc?.audioPreference === 'off') this.prefs.audioPreference = doc.audioPreference;
    } catch (err) {
      console.warn('Midline cmi5: learner preferences could not be read.', err);
    }
  }

  // The fetch URL works once. Keep the token for this browser tab so a
  // page refresh can still report.
  private async fetchToken(fetchUrl: string): Promise<string> {
    const key = `midline.cmi5.token.${fetchUrl}`;
    try { const kept = sessionStorage.getItem(key); if (kept) return kept; } catch { /* no storage */ }
    const res = await fetch(fetchUrl, { method: 'POST' });
    const body = await res.json();
    const token = body?.['auth-token'];
    if (!res.ok || typeof token !== 'string') throw new Error(body?.['error-text'] || `fetch returned ${res.status}`);
    try { sessionStorage.setItem(key, token); } catch { /* no storage */ }
    return token;
  }

  private localKey(): string {
    return `elearnforge.resume.${this.launch?.activityId || this.title}`;
  }

  private duration(): string {
    return isoDuration(Date.now() - this.startedAt);
  }

  private scoreObject(score: number) {
    return { raw: score, min: 0, max: 100, scaled: score / 100 };
  }

  // Builds the statement from the LMS's context template. Exported shape is
  // checked in tests/cmi5.test.ts.
  build(p: Pending): any {
    const l = this.launch!;
    const ctx: any = JSON.parse(JSON.stringify(this.contextTemplate ?? {}));
    ctx.registration = l.registration;
    const ca: any = { ...(ctx.contextActivities ?? {}) };
    if (p.defined) {
      const moveOn = p.result && ('success' in p.result || 'completion' in p.result);
      ca.category = [
        ...(ca.category ?? []),
        { id: CMI5_CATEGORY, objectType: 'Activity' },
        ...(moveOn ? [{ id: MOVEON_CATEGORY, objectType: 'Activity' }] : [])
      ];
    } else if (p.object) {
      ca.parent = [...(ca.parent ?? []), { id: l.activityId, objectType: 'Activity' }];
    }
    if (Object.keys(ca).length) ctx.contextActivities = ca;
    if (p.mastery && this.masteryScore !== null) ctx.extensions = { ...(ctx.extensions ?? {}), [MASTERY_EXT]: this.masteryScore };
    return {
      id: statementId(),
      actor: l.actor,
      verb: p.verb,
      object: p.object ?? { objectType: 'Activity', id: l.activityId, definition: { name: { 'en-US': this.title } } },
      ...(p.result ? { result: p.result } : {}),
      context: ctx,
      timestamp: p.timestamp
    };
  }

  // Runs work after everything queued before it, so statements go out in
  // the order events happened and none before launch data is in.
  private step(work: () => Promise<unknown> | void): void {
    this.chain = this.chain.then(() => (this.ok ? work() : undefined)).catch(() => undefined);
  }

  private post(p: Pending): Promise<unknown> {
    return fetch(`${this.launch!.endpoint}/statements`, {
      method: 'POST',
      headers: { ...API_HEADERS, 'Content-Type': 'application/json', Authorization: `Basic ${this.token}` },
      body: JSON.stringify(this.build(p)),
      keepalive: true
    }).catch((err) => console.warn('Midline cmi5 statement failed', err));
  }

  // Everything except initialized and terminated: Normal mode only, never
  // after terminated. The mode is known once launch data is in, so the check
  // runs inside the step.
  private send(p: Omit<Pending, 'timestamp'>): void {
    if (this.terminated || !this.launch) return;
    const timestamp = new Date().toISOString();
    this.step(() => (this.launchMode === 'Normal' ? this.post({ ...p, timestamp }) : undefined));
  }

  // Pass or fail against the LMS mastery score when it sent one, else
  // against the course's own pass mark when completion depends on it.
  private judge(score: number, coursePassed: boolean | undefined): boolean | null {
    if (this.masteryScore !== null) return score / 100 >= this.masteryScore;
    if (this.gated && coursePassed !== undefined) return coursePassed;
    return null;
  }

  // Inside a step: post passed or failed for the score as it stood when the
  // event happened. Passed goes once; failed once, and never after passed.
  private verdict(score: number, coursePassed: boolean | undefined, failToo: boolean, timestamp: string): Promise<unknown> | void {
    if (this.launchMode !== 'Normal') return;
    const v = this.judge(score, coursePassed);
    const result = (success: boolean) => ({ success, score: this.scoreObject(score), duration: this.duration() });
    if (v === true && !this.sentPassed) {
      this.sentPassed = true;
      return this.post({ verb: VERBS.passed, defined: true, mastery: true, timestamp, result: result(true) });
    }
    if (v === false && failToo && !this.sentPassed && !this.sentFailed) {
      this.sentFailed = true;
      return this.post({ verb: VERBS.failed, defined: true, mastery: true, timestamp, result: result(false) });
    }
  }

  handle(event: TrackingEvent): void {
    if (this.terminated || !this.launch) return;
    const timestamp = new Date().toISOString();
    switch (event.type) {
      case 'slideViewed':
        this.send({ verb: VERBS.experienced, defined: false, object: {
          objectType: 'Activity', id: `${this.launch.activityId}/slide/${event.index + 1}`,
          definition: { name: { 'en-US': `${this.title} - slide ${event.index + 1}` } }
        } });
        break;
      case 'interaction': {
        const wire = event.detail ? toWire(event.detail, 'delimited') : null;
        this.send({ verb: VERBS.answered, defined: false,
          object: xapiInteractionObject(this.launch.activityId, this.title, event.blockId, event.detail),
          result: {
            ...(event.neutral ? {} : { success: event.correct }),
            completion: true,
            response: (wire ? wire.response : event.response).slice(0, 4000),
            duration: isoDuration(event.latencyMs),
            extensions: { [ATTEMPT_EXT]: event.attempt }
          }
        });
        break;
      }
      case 'scored': {
        // A score can still rise, so a failing one is only reported at the
        // end (completed or terminated).
        this.lastScore = event.score;
        this.lastPassed = event.passed;
        this.gated = this.gated || event.gated;
        const { score, passed } = event;
        this.step(() => this.verdict(score, passed, false, timestamp));
        break;
      }
      case 'completed': {
        if (!this.sentCompleted) {
          this.sentCompleted = true;
          this.send({ verb: VERBS.completed, defined: true, result: { completion: true, duration: this.duration() } });
        }
        if (event.passed !== undefined) { this.gated = true; this.lastPassed = event.passed; }
        const score = this.lastScore;
        const passed = event.passed ?? this.lastPassed;
        if (score !== null) this.step(() => this.verdict(score, passed, true, timestamp));
        break;
      }
    }
  }

  async loadResume(): Promise<ResumeData | null> {
    if (!this.launch || !(await this.ready)) return null;
    const l = this.launch;
    const url = `${l.endpoint}/activities/state?` + new URLSearchParams({
      stateId: 'resume', activityId: l.activityId, agent: JSON.stringify(l.actor), registration: l.registration
    });
    try {
      const res = await fetch(url, { headers: { ...API_HEADERS, Authorization: `Basic ${this.token}` } });
      if (!res.ok) return null;
      return decodeResume(await res.text());
    } catch {
      return null;
    }
  }

  saveResume(state: ResumeData): void {
    const encoded = encodeResume(state);
    try { localStorage.setItem(this.localKey(), encoded); } catch { /* private mode */ }
    // cmi5 8.1.2.0-2: the token ends with the session, so nothing goes to
    // the LRS after terminated (closing the window after Exit course saves
    // again; that copy stays local).
    if (!this.launch || !this.ok || this.terminated) return;
    const l = this.launch;
    const url = `${l.endpoint}/activities/state?` + new URLSearchParams({
      stateId: 'resume', activityId: l.activityId, agent: JSON.stringify(l.actor), registration: l.registration
    });
    fetch(url, {
      method: 'PUT',
      headers: { ...API_HEADERS, 'Content-Type': 'application/json', Authorization: `Basic ${this.token}` },
      body: encoded,
      keepalive: true
    }).catch(() => { /* best effort */ });
  }

  terminate(): void {
    if (this.terminated || !this.launch) return;
    this.terminated = true;
    const timestamp = new Date().toISOString();
    const score = this.lastScore;
    const passed = this.lastPassed;
    // A failing score the learner never improved is reported once, here.
    if (score !== null) this.step(() => this.verdict(score, passed, true, timestamp));
    const duration = this.duration();
    this.step(() => this.post({ verb: VERBS.terminated, defined: true, timestamp, result: { duration } }));
  }

  // Exit course: after terminated is sent, go back to the LMS when it gave
  // a return URL. True when the page is leaving.
  leave(): boolean {
    if (!this.returnURL) return false;
    const go = () => window.location.assign(this.returnURL);
    const timer = setTimeout(go, 3000);
    this.chain.then(() => { clearTimeout(timer); go(); });
    return true;
  }

  // Resolves once every queued statement has been posted (tests).
  flush(): Promise<unknown> { return this.chain; }
}
