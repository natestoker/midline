// Screen recording helpers: file type, labels, messages, and writing a
// length into a live WebM.
import { clockLabel, explainRecordError, fixWebmDuration, pickRecordType, sizeLabel } from '../src/editor/screenRecord';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

eq('VP9 WebM first when the browser has it', pickRecordType(() => true), 'video/webm;codecs=vp9,opus');
eq('MP4 where WebM is not offered (Safari)', pickRecordType((t) => t === 'video/mp4'), 'video/mp4');
eq('MP4 first for a file to hand on, where the browser writes it', [pickRecordType(() => true, true), pickRecordType((t) => t.startsWith('video/webm'), true)], ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus']);
eq('nothing supported, or the check throws', [pickRecordType(() => false), pickRecordType(() => { throw new Error('x'); })], ['', '']);
eq('sizes', [sizeLabel(10), sizeLabel(300 * 1024), sizeLabel(5.25 * 1024 * 1024)], ['1 KB', '300 KB', '5.3 MB']);
eq('clock', [clockLabel(0), clockLabel(9.9), clockLabel(75), clockLabel(600)], ['0:00', '0:09', '1:15', '10:00']);
eq('closing the share picker is explained plainly', explainRecordError({ name: 'NotAllowedError' }).startsWith('Nothing was shared'), true);
eq('anything else gets a general message', explainRecordError(new Error('boom')), 'The recording could not start in this browser.');

// ---- a live WebM, built by hand -----------------------------------------------------
const el = (id: number[], data: number[]) => [...id, 0x80 | data.length, ...data];
const EBML = el([0x1a, 0x45, 0xdf, 0xa3], el([0x42, 0x82], [0x77, 0x65, 0x62, 0x6d])); // DocType "webm"
const INFO_DATA = [...el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40]), ...el([0x4d, 0x80], [0x4d]), ...el([0x57, 0x41], [0x4d])]; // scale 1,000,000
const CLUSTER = [0x1f, 0x43, 0xb6, 0x75, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xe7, 0x81, 0x00];
const live = (info: number[], extra: number[] = []) => new Uint8Array([...EBML, 0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, ...extra, ...el([0x15, 0x49, 0xa9, 0x66], info), ...CLUSTER]);
const file = live(INFO_DATA);
const fixed = fixWebmDuration(file, 4200);
eq('eleven bytes are added: the length', fixed.length, file.length + 11);
const at = fixed.findIndex((b, i) => b === 0x44 && fixed[i + 1] === 0x89 && fixed[i + 2] === 0x88);
eq('the length is written in milliseconds for the usual time scale', new DataView(fixed.buffer, fixed.byteOffset + at + 3, 8).getFloat64(0), 4200);
const infoAt = fixed.findIndex((b, i) => b === 0x15 && fixed[i + 1] === 0x49 && fixed[i + 2] === 0xa9 && fixed[i + 3] === 0x66);
eq('the info block says its new size', fixed[infoAt + 4], 0x80 | (INFO_DATA.length + 11));
eq('everything after it is untouched', [...fixed.slice(-CLUSTER.length)], CLUSTER);
eq('everything before it is untouched', [...fixed.slice(0, infoAt + 4)], [...file.slice(0, infoAt + 4)]);
eq('a file that already has a length is left alone', fixWebmDuration(fixed, 9000), fixed);
eq('elements before the info block are stepped over', fixWebmDuration(live(INFO_DATA, el([0xec], [0, 0, 0])), 1000).length, file.length + 5 + 11);
const coarse = fixWebmDuration(live([...el([0x2a, 0xd7, 0xb1], [0x1e, 0x84, 0x80])]), 3000); // scale 2,000,000
const cAt = coarse.findIndex((b, i) => b === 0x44 && coarse[i + 1] === 0x89);
eq('another time scale is honored', new DataView(coarse.buffer, coarse.byteOffset + cAt + 3, 8).getFloat64(0), 1500);
// An info block that grows past 126 bytes needs a two-byte size.
const fat = live([...el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40]), ...el([0x4d, 0x80], Array(110).fill(0x41))]);
const fatFixed = fixWebmDuration(fat, 1000);
const fAt = fatFixed.findIndex((b, i) => b === 0x15 && fatFixed[i + 1] === 0x49 && fatFixed[i + 2] === 0xa9 && fatFixed[i + 3] === 0x66);
eq('a bigger info block gets a wider size field', [fatFixed[fAt + 4], fatFixed[fAt + 5], fatFixed.length], [0x40, 7 + 113 + 11, fat.length + 12]);
eq('not a WebM: left alone', fixWebmDuration(new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70]), 1000).length, 8);
eq('cut short: left alone', fixWebmDuration(file.slice(0, 20), 1000).length, 20);
eq('no length to write: left alone', fixWebmDuration(file, 0), file);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
