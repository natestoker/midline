import { thin, pack, unpack, HOUR, DAY, MINUTE, type VersionMeta } from '../src/state/library';
import { createDemoProject } from '../src/schema/factory';

let fails = 0;
const check = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : detail); };

const now = 400 * DAY + 7 * HOUR + 13 * MINUTE;
const v = (ago: number, name?: string): VersionMeta => ({ key: `c/${now - ago}`, courseId: 'c', at: now - ago, title: 'C', slides: 1, sig: String(ago), media: [], name });
const kept = (list: VersionMeta[], cap?: number) => { const gone = new Set(thin(list, now, cap)); return list.filter((x) => !gone.has(x.key)); };

const hour = Array.from({ length: 6 }, (_, i) => v(i * 9 * MINUTE));
check('everything from the last hour stays', kept(hour).length === 6);
const day = Array.from({ length: 6 * 20 }, (_, i) => v(2 * HOUR + i * 10 * MINUTE));
check('then about one an hour for a day', Math.abs(kept(day).length - 20) <= 1, kept(day).length);
check('and the newest of each hour is the one kept', kept(day)[0].at === day[0].at);
const month = Array.from({ length: 24 * 20 }, (_, i) => v(2 * DAY + i * HOUR));
check('one a day for 30 days', Math.abs(kept(month).length - 20) <= 1, kept(month).length);
const year = Array.from({ length: 300 }, (_, i) => v(31 * DAY + i * DAY));
check('one a week after that', Math.abs(kept(year).length - 43) <= 1, kept(year).length);
check('never more than the cap', kept([...hour, ...day, ...month, ...year]).length === 60);
const named = Array.from({ length: 80 }, (_, i) => v(31 * DAY + i * MINUTE, `Named ${i}`));
check('a named version always stays', kept([...named, ...year], 5).filter((x) => x.name).length === 80 && kept([...named, ...year], 5).length === 85);
const once = kept([...hour, ...day, ...month]);
check('thinning again removes nothing more', kept(once).length === once.length);

void (async () => {
  const p = createDemoProject();
  const picture = `data:image/png;base64,${'iVBOR'.repeat(4000)}`;
  p.slides[0].background = { type: 'image', src: picture } as never;
  p.slides[1].background = { type: 'image', src: picture } as never;
  p.slides[2].notes = 'midline-media:not a real one';
  const a = await pack(p), b = await pack(structuredClone(p));
  check('one picture used twice is stored once', a.packed.media.length === new Set(a.packed.media).size && [...a.media.values()].filter((s) => s === picture).length === 1);
  check('the packed course does not hold the picture', a.packed.body.length < picture.length, a.packed.body.length);
  check('the same course has the same signature', a.sig === b.sig);
  check('nor does the layout note change it', (await pack({ ...p, resumeBase: [['a$&', 'b']] } as never)).sig === a.sig);
  p.title = 'Other';
  check('a changed course has another', (await pack(p)).sig !== a.sig);
  p.title = createDemoProject().title;
  check('unpacking gives the course back', JSON.stringify(await unpack(a.packed, a.media)) === JSON.stringify(p));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
