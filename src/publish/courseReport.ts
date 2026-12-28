import { sourceView } from '../engine/languages';
import type { Block, Project } from '../schema/types';
import { resolveMasters } from '../engine/masters';
import { collectMedia, runChecks, unreachableSlides, type Check } from './checks';
import type { FixOp } from './accessFixes';
import { runAutopilot, type AutopilotReport } from '../engine/autopilot';

// The course report: every publish check and the Test course results in one
// list, sorted into three buckets an author can act on.
//   fix    - Fix before publishing: errors. The course would be broken.
//   check  - Check in Preview: warnings worth a look before learners see it.
//   ok     - Nothing to do: checks that passed.
// Each finding carries the slide (and object or trigger) it is about, so the
// report can be read by issue or by slide, searched, and saved as Markdown or
// JSON to keep with the course. Pure: reads the project, never changes it.
//
// The three-bucket layout comes from Xogogy's course report (xogogy.com).

export type ReportBucket = 'fix' | 'check' | 'ok';

export interface ReportItem {
  bucket: ReportBucket;
  group: string;          // the issue it belongs to, for "by issue"
  title: string;
  detail?: string;
  source: 'Publish checks' | 'Test course';
  slideId?: string;
  blockId?: string;
  triggerId?: string;
  op?: FixOp;             // a one-click fix, when there is one
  opLabel?: string;
  where: string;          // "Slide 3, Quiz" or "Whole course"
}

export interface CourseReport {
  title: string;
  target: string;
  createdAt: string;
  stats: { slides: number; objects: number; triggers: number; assets: number };
  items: ReportItem[];
  autopilot: AutopilotReport;
}

export const BUCKET_LABEL: Record<ReportBucket, string> = {
  fix: 'Fix before publishing',
  check: 'Check in Preview',
  ok: 'Nothing to do'
};

const BUCKET_OF: Record<Check['sev'], ReportBucket> = { error: 'fix', warn: 'check', pass: 'ok' };

function walk(blocks: Block[]): Block[] {
  return blocks.flatMap((b) => (b.type === 'group' ? [b, ...walk((b.props as { blocks: Block[] }).blocks)] : [b]));
}

export function buildCourseReport(authored: Project, target = 'scorm12', now = new Date()): CourseReport {
  const project = resolveMasters(authored);
  const where = (slideId?: string) => {
    if (!slideId) return 'Whole course';
    const i = project.slides.findIndex((s) => s.id === slideId);
    return i < 0 ? 'Whole course' : `Slide ${i + 1}, ${project.slides[i].name}`;
  };
  const items: ReportItem[] = [];

  for (const c of runChecks(project, target)) {
    const bucket = BUCKET_OF[c.sev];
    if (c.items?.length) {
      // One finding per object (each image missing alt text, say).
      for (const it of c.items) {
        items.push({ bucket, group: c.title, title: it.label, detail: c.detail, source: 'Publish checks', slideId: it.slideId, blockId: it.blockId, triggerId: it.triggerId, op: it.op, where: where(it.slideId) });
      }
      continue;
    }
    items.push({
      bucket, group: c.title, title: c.title, detail: c.detail, source: 'Publish checks',
      slideId: c.fix?.slideId, blockId: c.fix?.blockId, triggerId: c.fix?.triggerId, op: c.op, opLabel: c.opLabel, where: where(c.fix?.slideId)
    });
  }

  const autopilot = runAutopilot(project, target);
  // A slide the publish checks already call unreachable doesn't need a
  // second "never reached" from Test course.
  const lost = new Set(unreachableSlides(project).map((s) => s.id));
  for (const is of autopilot.issues) {
    if (is.kind === 'unreached' && is.slideId && lost.has(is.slideId)) continue;
    items.push({
      bucket: is.sev === 'error' ? 'fix' : 'check', group: is.title, title: is.title, detail: is.detail,
      source: 'Test course', slideId: is.slideId, where: where(is.slideId)
    });
  }
  for (const r of autopilot.runs) {
    if (r.ending !== 'finished' && r.ending !== 'exited') continue;
    const label = r.mode === 'pass' ? 'Every answer right' : 'Every answer wrong';
    items.push({
      bucket: 'ok', group: 'Test course runs', title: `${label}: ${r.path.length} slide${r.path.length === 1 ? '' : 's'}, ${r.completed ? 'completed' : 'not completed'}${r.score !== null ? `, score ${r.score}%` : ''}`,
      source: 'Test course', where: 'Whole course'
    });
  }

  const order: Record<ReportBucket, number> = { fix: 0, check: 1, ok: 2 };
  items.sort((a, b) => order[a.bucket] - order[b.bucket]);

  return {
    title: project.title,
    target,
    createdAt: now.toISOString(),
    stats: courseStats(project),
    items,
    autopilot
  };
}

// Counts shown in the report header and the inspector footer.
export function courseStats(project: Project): CourseReport['stats'] {
  return {
    slides: project.slides.filter((s) => !s.master).length,
    objects: project.slides.reduce((n, s) => n + s.layers.reduce((m, l) => m + walk(l.blocks).length, 0), 0),
    triggers: project.slides.reduce((n, s) => n + s.triggers.length, 0),
    assets: collectMedia(sourceView(project)).media.length
  };
}

// Filter by a search string: matches the title, detail, issue or slide.
export function filterReport(items: ReportItem[], query: string): ReportItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter((i) => [i.title, i.detail ?? '', i.group, i.where].some((t) => t.toLowerCase().includes(q)));
}

const TARGET_NAME: Record<string, string> = { scorm12: 'SCORM 1.2', scorm2004: 'SCORM 2004', xapi: 'xAPI', cmi5: 'cmi5', web: 'Web', storyline: 'Storyline web object', rise: 'Rise' };

export function reportMarkdown(r: CourseReport): string {
  const lines: string[] = [];
  lines.push(`# Course report: ${r.title}`, '');
  lines.push(`${new Date(r.createdAt).toLocaleString()} · checked for ${TARGET_NAME[r.target] ?? r.target}`, '');
  lines.push(`${r.stats.slides} slides · ${r.stats.objects} objects · ${r.stats.triggers} triggers · ${r.stats.assets} media files`, '');
  for (const b of ['fix', 'check', 'ok'] as ReportBucket[]) {
    const list = r.items.filter((i) => i.bucket === b);
    lines.push(`## ${BUCKET_LABEL[b]} (${list.length})`, '');
    if (!list.length) { lines.push('Nothing here.', ''); continue; }
    for (const i of list) {
      const head = i.group !== i.title ? `${i.group}: ${i.title}` : i.title;
      lines.push(`- **${head}** (${i.where})${i.detail ? `. ${i.detail}` : ''}`);
    }
    lines.push('');
  }
  lines.push('Checked by Midline. The Test course results come from a model of a learner: no media plays and author JavaScript does not run.');
  return lines.join('\n');
}

export function reportJson(r: CourseReport): string {
  const { autopilot, ...rest } = r;
  return JSON.stringify({ ...rest, items: r.items.map(({ op: _op, opLabel: _label, ...i }) => i), testCourse: { runs: autopilot.runs, suspendChars: autopilot.suspendChars } }, null, 2);
}
