import { compressForPublish } from '../src/publish/compress';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const PNG = 'data:image/png;base64,' + 'A'.repeat(400);
const WAV = 'data:audio/wav;base64,' + 'B'.repeat(400);
const MP4 = 'data:video/mp4;base64,' + 'C'.repeat(400);
const GIF = 'data:image/gif;base64,' + 'D'.repeat(400);
const BAD = 'data:image/png;base64,' + 'E'.repeat(400);
const blk = (id: string, type: string, props: any) => ({ id, type, x: 0, y: 0, w: 1, h: 1, props }) as any;
const project = {
  id: 'p', title: 't', variables: [],
  slides: [
    { id: 's1', name: 's1', width: 1, height: 1, triggers: [], layers: [{ id: 'l1', name: 'base', visibleByDefault: true, blocks: [blk('a', 'image', { src: PNG }), blk('b', 'image', { src: PNG }), blk('v', 'video', { src: MP4 }), blk('g', 'image', { src: GIF }), blk('x', 'image', { src: BAD })] }] },
    { id: 's2', name: 's2', width: 1, height: 1, triggers: [], timeline: { narration: WAV }, layers: [{ id: 'l2', name: 'base', visibleByDefault: true, blocks: [] }] }
  ]
} as any;
void (async () => {
const before = JSON.stringify(project);
const calls: string[] = [];
const progress: string[] = [];
const out = await compressForPublish(project, 'small', (n, total) => progress.push(`${n}/${total}`), async (d, q) => {
  calls.push(`${d.slice(5, 14)} ${q}`);
  if (d === BAD) throw new Error('cannot decode');
  const next = d.startsWith('data:image') ? 'data:image/webp;base64,xx' : 'data:audio/mpeg;base64,yy';
  return { dataUrl: next, before: d.length, after: next.length, kind: 'image' };
});
const blocks = out.project.slides[0].layers[0].blocks as any[];
eq('the author\'s project is not changed', JSON.stringify(project), before);
eq('both uses of one picture are swapped', [blocks[0].props.src, blocks[1].props.src], ['data:image/webp;base64,xx', 'data:image/webp;base64,xx']);
eq('a picture used twice is compressed once, at the level asked for', calls.filter((c) => c.startsWith('image/png')).length, 2);
eq('every call carries the level', calls.every((c) => c.endsWith(' small')), true);
eq('audio is compressed', (out.project.slides[1] as any).timeline.narration, 'data:audio/mpeg;base64,yy');
eq('video and GIFs are left alone', [blocks[2].props.src, blocks[3].props.src], [MP4, GIF]);
eq('a file that cannot be read is published as it is', [blocks[4].props.src, out.failed], [BAD, 1]);
eq('three different files were looked at', out.files, 3);
eq('the sizes add up', [out.before, out.after], [PNG.length + BAD.length + WAV.length, 'data:image/webp;base64,xx'.length + BAD.length + 'data:audio/mpeg;base64,yy'.length]);
eq('progress counts every place a file is used', progress[progress.length - 1], '4/4');

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
})();
