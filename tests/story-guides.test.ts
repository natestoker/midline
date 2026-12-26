// Storyline's drawing guides, read and written as story.xml text.
import assert from 'node:assert/strict';
import { courseGuides, readGuides, updateGuides, writeGuides } from '../src/publish/storyGuides';
import type { Slide } from '../src/schema/types';

const xml = '<story><guideLst><vert><guide pos="-288" /><guide pos="288" /></vert><horz><guide pos="-162" /></horz></guideLst><x /></story>';
const slide = (guides?: { axis: 'h' | 'v'; pos: number }[]) => ({ width: 960, height: 540, guides: guides?.map((g, i) => ({ id: `g${i}`, ...g })) }) as unknown as Slide;
const lines = (list: { axis: string; pos: number }[]) => list.map((g) => `${g.axis}${g.pos}`).join(' ');

const read = readGuides(xml, 960, 540);
assert.equal(lines(read), 'v192 v768 h108', 'measured from the middle of the slide');
assert.equal(new Set(read.map((g) => g.id)).size, 3);
assert.deepEqual(readGuides('<story><guideLst><vert /><horz /></guideLst></story>', 960, 540), []);
assert.deepEqual(readGuides('<story />', 960, 540), []);

assert.equal(writeGuides(xml, read, 960, 540), xml, 'written back as it was');
assert.equal(writeGuides(xml, [], 960, 540), '<story><guideLst><vert /><horz /></guideLst><x /></story>');
assert.equal(writeGuides('<toc></toc><propLst />', read.slice(0, 1), 960, 540), '<toc></toc><guideLst><vert><guide pos="-288" /></vert><horz /></guideLst><propLst />', 'a file without any gets the list after the menu');

// A new guide counts for the course once every slide has it.
assert.equal(lines(courseGuides([slide([...read, { axis: 'h', pos: 300 }]), slide(read)], read)), 'v192 v768 h108');
assert.equal(lines(courseGuides([slide([...read, { axis: 'h', pos: 300 }]), slide([{ axis: 'h', pos: 300 }])], read)), 'v192 v768 h108 h300');
// One from the file goes when no slide has it any more.
assert.equal(lines(courseGuides([slide(read.slice(1)), slide(read.slice(1))], read)), 'v768 h108');

assert.equal(updateGuides(xml, [slide(read)], read), xml);
assert.equal(updateGuides(xml, [slide()], undefined), xml, 'a course opened before guides were read leaves them alone');
assert.match(updateGuides(xml, [slide([{ axis: 'v', pos: 480 }])], read), /<vert><guide pos="0" \/><\/vert><horz \/>/);
