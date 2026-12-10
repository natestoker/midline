import type { Runtime } from './runtime';

// The small scripting API handed to author JavaScript: Code blocks and the
// Execute JavaScript trigger action. Author code is trusted (same power as
// Storyline's Execute JavaScript), so this is convenience, not a sandbox.
export interface Forge {
  setVariable(name: string, value: string | number | boolean): void;
  getVariable(name: string): string | number | boolean | undefined;
  complete(): void;
  goToSlide(n: number): void; // 1-based
  nextSlide(): void;
  prevSlide(): void;
}

export function createForge(runtime: Runtime): Forge {
  return {
    setVariable: (name, value) => runtime.setVariableByName(name, value),
    getVariable: (name) => {
      const v = runtime.project.variables.find((vr) => vr.name === name);
      return v ? runtime.variableById(v.id) : undefined;
    },
    complete: () => runtime.completeCourse(),
    goToSlide: (n) => {
      const s = runtime.project.slides[n - 1];
      if (s) runtime.enterSlide(s.id);
    },
    nextSlide: () => runtime.stepSlide(1),
    prevSlide: () => runtime.stepSlide(-1)
  };
}

// Preview's JavaScript console. While a sink is set (Preview in debug mode),
// author code's console output and errors are copied to it as well as to the
// browser console, so an author can see them without opening dev tools.
export interface JsLogEntry { kind: 'log' | 'warn' | 'error' | 'input' | 'result'; text: string; time: number }
type Sink = (e: JsLogEntry) => void;
let sink: Sink | null = null;
export function setJsLogSink(next: Sink | null): void { sink = next; }

export function formatJsValue(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v instanceof Error) return `${v.name}: ${v.message}`;
  if (v === undefined) return 'undefined';
  if (typeof v === 'function') return `function ${v.name || ''}()`;
  try { return JSON.stringify(v) ?? String(v); } catch { return String(v); }
}

function note(kind: JsLogEntry['kind'], text: string): void {
  sink?.({ kind, text, time: Date.now() });
}

// Copy console.log / info / warn / error to the sink while `fn` runs.
function captured<T>(fn: () => T): T {
  if (!sink) return fn();
  const c = console as unknown as Record<string, (...a: unknown[]) => void>;
  const saved = { log: c.log, info: c.info, warn: c.warn, error: c.error };
  const wrap = (kind: JsLogEntry['kind'], orig: (...a: unknown[]) => void) => (...args: unknown[]) => {
    note(kind, args.map(formatJsValue).join(' '));
    orig.apply(console, args);
  };
  c.log = wrap('log', saved.log); c.info = wrap('log', saved.info);
  c.warn = wrap('warn', saved.warn); c.error = wrap('error', saved.error);
  try { return fn(); } finally { Object.assign(c, saved); }
}

// Runs author code with `forge` and `gsap` in scope, plus any extra names
// (Storyline's API from runtime/slApi.ts). Errors are logged, never thrown:
// a typo in a script must not break the course.
export function runAuthorJs(code: string, forge: Forge, gsap: unknown, extra: Record<string, unknown> = {}): void {
  const names = Object.keys(extra);
  try {
    captured(() => new Function('forge', 'gsap', ...names, `(function () {\n${code}\n})();`)(forge, gsap, ...names.map((n) => extra[n])));
  } catch (err) {
    note('error', `Execute JavaScript: ${formatJsValue(err)}`);
    console.error('Midline Execute JavaScript error', err);
  }
}

// One line typed into Preview's console: an expression shows its value; a
// statement runs and shows undefined.
export function runConsoleInput(code: string, forge: Forge, gsap: unknown, extra: Record<string, unknown> = {}): void {
  note('input', code);
  const names = Object.keys(extra);
  try {
    let fn: Function;
    try { fn = new Function('forge', 'gsap', ...names, `return (${code}\n);`); }
    catch { fn = new Function('forge', 'gsap', ...names, code); }
    const out = captured(() => fn(forge, gsap, ...names.map((n) => extra[n])));
    note('result', formatJsValue(out));
  } catch (err) {
    note('error', formatJsValue(err));
  }
}
