import JSZip from 'jszip';
import { STORY_SHELL_BASE64 } from '../src/publish/storyShell';
import { menuEntryName, menuTitle, playerTitle, readPlayer, writePlayer } from '../src/publish/storyPlayer';
import type { PlayerSettings } from '../src/schema/types';

// Storyline's player settings (story/playerProps.xml): read, changed and read again.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
// Key order does not matter, and off is the same as not set.
const plain = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)));

async function main() {
const zip = await JSZip.loadAsync(STORY_SHELL_BASE64, { base64: true });
const xml = (await zip.file('story/playerProps.xml')!.async('string')).replace(/^\uFEFF+/, '');
const was = readPlayer(xml);
eq('nothing changed, nothing written', writePlayer(xml, was, was).xml === xml, true);
eq('a new project has no title typed in', playerTitle(xml), undefined);

const now: PlayerSettings = {
  ...structuredClone(was),
  next: { show: true, label: 'Onward & up' },
  menu: { show: true, locked: true, search: true, open: !was.menu.open, ...(was.menu.numbers === false ? {} : { numbers: false }) },
  titlePosition: was.titlePosition === 'hidden' ? 'top' : 'hidden',
  volume: !was.volume, speed: !was.speed, fullscreen: !was.fullscreen, replay: !was.replay, playPause: false,
  seekbar: 'afterComplete', timerFormat: 'none', chrome: 'light',
  accent: '#c02040', focusColor: '#0000ff', pageColor: '#eeeeff',
  captionStyle: { position: 'top', color: '#ffff00', background: '#102030', opacity: 0.6 }
};
const out = writePlayer(xml, was, now, 'Safety & "you"');
const back = readPlayer(out.xml);
const off = (p: PlayerSettings) => plain(JSON.parse(JSON.stringify(p, (_k, v) => (v === false ? undefined : v))));
const flat = (p: PlayerSettings) => ({ ...off(p), menu: plain(off(p).menu as object), numbers: p.menu.numbers !== false, playPause: p.playPause !== false });
eq('every changed setting comes back', flat(back), flat(now));
eq('and nothing is reported as left out', out.notes, []);
eq('the title comes back', playerTitle(out.xml), 'Safety & "you"');
eq('the settings kept twice agree', ['showvolumecontrol', 'ShowVolumeControl'].map((n) => new RegExp(`<${n}>([^<]*)<`).exec(out.xml)?.[1]).filter((v) => v !== undefined && v !== String(!was.volume)), []);
const home = writePlayer(out.xml, back, was);
eq('changed back, it reads as it did', flat(readPlayer(home.xml)), flat(was));

const said = writePlayer(xml, was, { ...was, resume: was.resume === 'never' ? 'prompt' : 'never', swipe: true, timerFormat: 'elapsed' as PlayerSettings['timerFormat'] });
eq('a setting it cannot write is named, not written', [said.xml === xml, said.notes.length, said.notes.some((n) => /comes back/.test(n)), said.notes.some((n) => /swiping/.test(n))], [true, 3, true, true]);

eq('a renamed menu entry has a number Storyline drops', [menuTitle('1.5 My own title'), menuTitle(menuEntryName(3, 12, 'My own title'))], ['My own title', 'My own title']);
// Seen in Storyline: with the seekbar on, Replay shows even when its option is off.
const seek = xml.replace(/name="seekbar" value="[^"]*"/, 'name="seekbar" value="true"').replace(/name="replay" value="[^"]*"/, 'name="replay" value="false"');
const shown = readPlayer(seek);
eq('Replay comes with the seekbar', shown.replay, true);
const hid = writePlayer(seek, shown, { ...shown, seekbar: 'hidden', replay: undefined });
eq('and goes with it', [readPlayer(hid.xml).replay ?? false, hid.notes], [false, []]);
const lone = writePlayer(seek, shown, { ...shown, replay: undefined });
eq('turned off alone, the report says why it stays', [lone.xml === seek, lone.notes.some((n) => /replay button/.test(n))], [true, true]);
const named = writePlayer(xml, was, { ...was, next: { show: true, label: 'Onward' } });
eq('a label set back to Next is Storyline\'s own again', /id="next"[^>]*>NEXT</.test(writePlayer(named.xml, readPlayer(named.xml), was).xml), true);

const bare = { ...structuredClone(was), submit: undefined } as unknown as PlayerSettings;
eq('a project with no Submit setting still saves', writePlayer(xml, was, bare).xml === xml, true);

if (fails) { console.error(`${fails} FAILED`); process.exit(1); }
console.log('ALL PASSED');
}
void main();
