import type { ResumeData, TrackingAdapter, TrackingEvent } from './adapter';
import { decodeResume, encodeResume } from './adapter';
import { statusFor } from './scorm12';
import type { Scorm12StatusPair } from '../schema/types';

// AICC HACP adapter (the HTTP flavour of AICC, which is what LMSes that
// still take AICC packages use). The LMS launches the course with two query
// parameters, aicc_sid and aicc_url; the course POSTs form fields to that
// URL: GetParam once to read the learner's status and resume data,
// PutParam whenever something changes, and ExitAU at the end. Bodies are
// INI-style text: [Core] holds Lesson_Location, Lesson_Status, Score and
// Time, [Core_Lesson] holds the resume data as free text.
//
// Every call is best effort: a host that answers with an error, refuses
// the request (cross-origin hosting without CORS) or is offline never stops
// the course.

export interface AiccLaunch { url: string; sid: string }

// aicc_sid / aicc_url in any letter case, as the spec allows.
export function aiccLaunch(search: string): AiccLaunch | null {
  const params = new URLSearchParams(search);
  let url = '', sid = '';
  for (const [k, v] of params) {
    const key = k.toLowerCase();
    if (key === 'aicc_url') url = v;
    else if (key === 'aicc_sid') sid = v;
  }
  if (!url || !sid) return null;
  // Some LMSes send the URL without a scheme.
  if (!/^https?:\/\//i.test(url)) url = `${location.protocol}//${url}`;
  return { url, sid };
}

// HHHH:MM:SS, the AICC CMITimespan.
export function aiccTime(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

// A HACP response: error code, [Core] keys (lower-cased) and the
// [Core_Lesson] text.
export function parseHacp(text: string): { error: number; core: Record<string, string>; lesson: string } {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let error = NaN;
  const core: Record<string, string> = {};
  let section = '';
  const lesson: string[] = [];
  for (const raw of lines) {
    const line = raw.trimEnd();
    const head = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (head) { section = head[1].trim().toLowerCase(); continue; }
    if (section === 'core_lesson') { lesson.push(raw); continue; }
    const kv = /^\s*([^=]+?)\s*=\s*(.*)$/.exec(line);
    if (!kv) continue;
    const key = kv[1].toLowerCase();
    // aicc_data= starts the data on the same line in some hosts.
    if (!section && key === 'error') error = parseInt(kv[2], 10);
    else if (!section && key === 'aicc_data') {
      const inline = /^\s*\[([^\]]+)\]\s*$/.exec(kv[2]);
      if (inline) section = inline[1].trim().toLowerCase();
    } else if (section === 'core') core[key] = kv[2].trim();
  }
  return { error: Number.isNaN(error) ? 0 : error, core, lesson: lesson.join('\n').trim() };
}

// The status letter or word an LMS may send, as a full word.
const STATUS: Record<string, string> = { p: 'passed', c: 'completed', f: 'failed', i: 'incomplete', b: 'browsed', n: 'not attempted' };
const fullStatus = (s: string) => STATUS[s.trim().charAt(0).toLowerCase()] ?? 'not attempted';

export class AiccAdapter implements TrackingAdapter {
  private launch: AiccLaunch | null = null;
  private status = 'incomplete';
  private location = '';
  private score = '';
  private lesson = '';
  private startedAt = Date.now();
  private terminated = false;
  private queue: Promise<unknown> = Promise.resolve();
  private firstRead: Promise<ResumeData | null> | null = null;

  constructor(private pair?: Scorm12StatusPair, private search: string = typeof location !== 'undefined' ? location.search : '') {}

  private post(command: string, data = ''): Promise<string | null> {
    const l = this.launch;
    if (!l) return Promise.resolve(null);
    const body = new URLSearchParams({ command, version: '4.0', session_id: l.sid, aicc_data: data });
    // One request at a time, in order: a PutParam must not overtake the
    // GetParam or an earlier PutParam.
    const run = () => fetch(l.url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, credentials: 'include' })
      .then((r) => r.text())
      .catch((err) => { console.warn(`Midline AICC ${command} failed`, err); return null; });
    const next = this.queue.then(run, run);
    this.queue = next;
    return next;
  }

  private data(): string {
    return `[Core]\r\nLesson_Location=${this.location}\r\nLesson_Status=${this.status}\r\nScore=${this.score}\r\nTime=${aiccTime(Date.now() - this.startedAt)}\r\n[Core_Lesson]\r\n${this.lesson}\r\n`;
  }

  private put(): void {
    if (!this.terminated) void this.post('PutParam', this.data());
  }

  initialize(): ResumeData | null {
    this.launch = aiccLaunch(this.search);
    if (!this.launch) {
      console.warn('Midline: no aicc_sid / aicc_url in the launch address; running untracked.');
      return null;
    }
    this.startedAt = Date.now();
    this.firstRead = this.post('GetParam').then((text) => {
      if (!text) return null;
      const res = parseHacp(text);
      if (res.error !== 0) { console.warn('Midline AICC GetParam error', res.error); return null; }
      const st = fullStatus(res.core.lesson_status ?? '');
      // Keep a finished status; anything else starts as incomplete.
      this.status = st === 'passed' || st === 'completed' || st === 'failed' ? st : 'incomplete';
      this.location = res.core.lesson_location ?? '';
      this.score = (res.core.score ?? '').split(',')[0].trim();
      this.lesson = res.lesson;
      this.put();
      return decodeResume(res.lesson);
    });
    return null;
  }

  // The resume data arrives with GetParam; the player applies it if the
  // learner hasn't moved yet.
  loadResume(): Promise<ResumeData | null> {
    return this.firstRead ?? Promise.resolve(null);
  }

  handle(event: TrackingEvent): void {
    switch (event.type) {
      case 'slideViewed':
        this.location = String(event.index + 1);
        this.put();
        break;
      case 'scored':
        this.score = String(event.score);
        if (event.gated) {
          const s = statusFor(this.pair, event.passed);
          if (s) this.status = s;
        }
        this.put();
        break;
      case 'completed': {
        const s = this.pair ? statusFor(this.pair, event.passed ?? true) : event.passed ? 'passed' : 'completed';
        if (s) this.status = s;
        this.put();
        break;
      }
      // AICC keeps interactions in a separate file (PutInteractions), which
      // few LMSes read; they are not sent.
    }
  }

  saveResume(state: ResumeData): void {
    // [Core_Lesson] is free text, but a line starting with [ would read as
    // a new section, and the encoded resume never contains a newline.
    this.lesson = encodeResume(state);
    this.put();
  }

  terminate(): void {
    if (this.terminated || !this.launch) return;
    const data = this.data();
    this.terminated = true;
    // The page may be closing: hand both calls to the browser with
    // sendBeacon where it can, so they still reach the LMS.
    const l = this.launch;
    const form = (command: string, d = '') => new URLSearchParams({ command, version: '4.0', session_id: l.sid, aicc_data: d });
    const beacon = typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function';
    if (beacon && navigator.sendBeacon(l.url, form('PutParam', data)) && navigator.sendBeacon(l.url, form('ExitAU'))) return;
    void this.post('PutParam', data);
    void this.post('ExitAU');
  }
}
