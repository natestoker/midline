import { versionLabel } from '../src/version';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
eq('first alpha', versionLabel('0.2.0-alpha'), 'Alpha 0.2');
eq('later alpha', versionLabel('0.2.7-alpha'), 'Alpha 0.2.7');
eq('twentieth alpha', versionLabel('0.2.20-alpha'), 'Alpha 0.2.20');
eq('beta build', versionLabel('0.3.0-beta.1'), 'Beta 0.3 (1)');
eq('release', versionLabel('1.0.0'), '1.0');
eq('anything else is shown as is', versionLabel('dev'), 'dev');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
