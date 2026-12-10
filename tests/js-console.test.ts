import { runAuthorJs, runConsoleInput, setJsLogSink, formatJsValue, type JsLogEntry, type Forge } from '../src/engine/forge';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const vars: Record<string, unknown> = { Score: 7 };
const forge = {
  setVariable: (n: string, v: unknown) => { vars[n] = v; }, getVariable: (n: string) => vars[n] as never,
  complete() {}, goToSlide() {}, nextSlide() {}, prevSlide() {}
} as Forge;
const log: JsLogEntry[] = [];
const lines = () => log.map((e) => `${e.kind}:${e.text}`);
// Keep the real console quiet while the test runs.
const quiet = console as unknown as Record<string, unknown>;
const real = { log: quiet.log, warn: quiet.warn, error: quiet.error };
const mute = () => { quiet.log = () => {}; quiet.warn = () => {}; quiet.error = () => {}; };
const unmute = () => Object.assign(quiet, real);

mute();
runAuthorJs('console.log("hi", 2)', forge, null);
unmute();
eq('without a sink nothing is collected', log.length, 0);

setJsLogSink((e) => log.push(e));
mute();
runAuthorJs('console.log("hi", { a: 1 }); console.warn("careful"); forge.setVariable("Score", 9);', forge, null);
runAuthorJs('nope();', forge, null);
runConsoleInput('forge.getVariable("Score") + 1', forge, null);
runConsoleInput('var x = 2; x * 3', forge, null);
runConsoleInput('throw new Error("bad")', forge, null);
runConsoleInput('console.log("from the box")', forge, null);
unmute();
eq('console output, warnings, errors and results are collected in order', lines(), [
  'log:hi {"a":1}', 'warn:careful', 'error:Execute JavaScript: ReferenceError: nope is not defined',
  'input:forge.getVariable("Score") + 1', 'result:10',
  'input:var x = 2; x * 3', 'result:undefined',
  'input:throw new Error("bad")', 'error:Error: bad',
  'input:console.log("from the box")', 'log:from the box', 'result:undefined'
]);
eq('author code still ran', vars.Score, 9);
eq('the console is put back after a run', console.log === real.log, true);
setJsLogSink(null);
eq('values format plainly', [formatJsValue('a'), formatJsValue(3), formatJsValue(undefined), formatJsValue([1, 'b'])], ['a', '3', 'undefined', '[1,"b"]']);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
