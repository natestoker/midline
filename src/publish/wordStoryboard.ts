import JSZip from 'jszip';
import { resolveMasters } from '../engine/masters';
import { redrawBank, redrawMembers } from '../engine/redraws';
import { bankWant } from '../engine/banks';
import type { Block, MultipleChoiceProps, Project, Slide } from '../schema/types';
import { collectText } from './courseText';
import { describeTrigger } from '../engine/describeTrigger';
import { blockDisplayName } from '../shared/blockName';

// A storyboard as a Word document, like Storyline's Publish > Word: one
// section per slide with its text on screen, the right answers of its
// questions, its notes and its triggers in plain sentences. Made for SME
// review, so it reads top to bottom with no ids. Slide pictures are not
// included (Midline has no slide renderer outside the browser view).

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Rich text to plain lines: paragraphs and breaks become new lines.
export function plain(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&')
    .split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
}

const para = (text: string, o: { bold?: boolean; size?: number; color?: string; after?: number; style?: string; indent?: boolean } = {}) => {
  const rPr = `<w:rPr>${o.bold ? '<w:b/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}<w:sz w:val="${o.size ?? 21}"/></w:rPr>`;
  const runs = text.split('\n').map((line, i) => `${i ? '<w:br/>' : ''}<w:r>${rPr}<w:t xml:space="preserve">${esc(line)}</w:t></w:r>`).join('');
  return `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ''}<w:spacing w:after="${o.after ?? 80}"/>${o.indent ? '<w:ind w:left="360"/>' : ''}</w:pPr>${runs}</w:p>`;
};
const label = (text: string) => para(text, { bold: true, size: 20, color: '44546A', after: 40 });

// The right answers of the questions on a slide, one line each.
function answers(slide: Slide): string[] {
  const out: string[] = [];
  const blocks = slide.layers.flatMap((l) => l.blocks);
  for (const b of blocks) {
    if (b.type !== 'multipleChoice') continue;
    const p = b.props as MultipleChoiceProps;
    if (p.scoreByChoice) {
      out.push(`${plain(p.question) || blockDisplayName(b)}, scored by choice: ${p.choices.map((c) => `${plain(c.text)} (${p.choicePoints?.[c.id] ?? 0})`).join('; ')}`);
    } else {
      const right = p.choices.filter((c) => p.correctChoiceIds.includes(c.id)).map((c) => plain(c.text));
      if (right.length) out.push(`${plain(p.question) || blockDisplayName(b)}: ${right.join('; ')}`);
    }
    for (const c of p.choices) if (p.choiceFeedback?.[c.id]) out.push(`Feedback for ${plain(c.text)}: ${p.choiceFeedback[c.id]}`);
  }
  const q = slide.question;
  if (q) {
    const name = (id: string) => { const b = blocks.find((x) => x.id === id); return b ? blockDisplayName(b as Block) : 'a deleted object'; };
    if (q.scoreByChoice && (q.kind === 'pickOne' || q.kind === 'pickMany' || q.kind === 'hotspot')) {
      out.push(`${q.kind === 'pickOne' ? 'Pick one' : q.kind === 'pickMany' ? 'Pick many' : 'Hotspot'}, scored by choice: ${q.choices.map((c) => `${name(c.blockId)} (${c.points ?? 0})`).join('; ')}`);
    } else if (q.kind === 'pickOne' || q.kind === 'pickMany') {
      const right = q.choices.filter((c) => c.correct).map((c) => name(c.blockId));
      if (right.length) out.push(`Pick ${q.kind === 'pickOne' ? 'one' : 'many'}: ${right.join('; ')}`);
    } else if (q.kind === 'hotspot') {
      const right = q.choices.filter((c) => c.correct).map((c) => name(c.blockId));
      if (right.length) out.push(`Hotspot: a click in ${right.join(' or ')}`);
    } else if (q.kind === 'dragDrop') {
      const pairs = q.choices.filter((c) => c.targetId).map((c) => `${name(c.blockId)} on ${name(c.targetId!)}`);
      if (pairs.length) out.push(`Drag and drop: ${pairs.join('; ')}`);
    } else if (q.kind === 'textEntry' && q.answers?.length) {
      out.push(`Text entry: ${q.answers.join('; ')}`);
    } else if (q.kind === 'shortcutKey' && q.key) {
      out.push(`Shortcut key: ${q.key}`);
    }
  }
  return out;
}

export async function storyboardDocx(authored: Project): Promise<Uint8Array> {
  // Each slide is listed with its master's objects, the way it plays.
  const project = resolveMasters(authored);
  const units = collectText(project);
  const sceneName = (s: Slide) => project.scenes?.find((x) => x.id === s.sceneId)?.name;
  let body = para(project.title || 'Course', { bold: true, size: 36, after: 60 });
  body += para(`Storyboard, ${project.slides.length} slide${project.slides.length === 1 ? '' : 's'}`, { size: 20, color: '666666', after: 240 });
  let lastScene: string | undefined;
  project.slides.forEach((slide, i) => {
    const scene = sceneName(slide);
    if (scene && scene !== lastScene) body += para(scene, { bold: true, size: 30, after: 120, style: 'Heading1' });
    lastScene = scene;
    body += para(`Slide ${i + 1}: ${slide.name || 'Untitled slide'}`, { bold: true, size: 26, after: 80, style: 'Heading2' });
    const prefix = new RegExp(`^Slide ${i + 1}(, )?`);
    const own = units.filter((u) => u.slideId === slide.id && u.blockId);
    if (own.length) {
      body += label('On screen');
      for (const u of own) {
        const where = u.where.replace(prefix, '').replace(/: (text|html|label)$/, '').trim();
        const text = u.format === 'html' ? plain(u.text) : u.text.trim();
        if (!text) continue;
        body += para(where ? `${where}: ${text}` : text, { indent: true, after: 40 });
      }
    }
    const again = redrawBank(project, slide);
    if (again) body += para(`Draws ${bankWant(again, redrawMembers(project, slide).map((s) => s.id))} more from the question bank "${again.name}".`, { indent: true, after: 40 });
    const right = answers(slide);
    if (right.length) {
      body += label('Correct answers');
      for (const a of right) body += para(a, { indent: true, after: 40 });
    }
    if (slide.notes?.trim()) {
      body += label('Notes');
      body += para(slide.notes.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join('\n'), { indent: true, after: 40 });
    }
    const trigs = slide.triggers.filter((t) => t.enabled !== false);
    if (trigs.length) {
      body += label('Triggers');
      for (const t of trigs) body += para(describeTrigger(t, slide, project), { indent: true, after: 40 });
    }
    body += para('', { after: 200 });
  });
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="540" w:footer="540" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="21"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="BFBFBF"/></w:pBdr><w:outlineLvl w:val="1"/></w:pPr></w:style></w:styles>`;
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  zip.file('word/document.xml', doc);
  zip.file('word/styles.xml', styles);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

// Build the storyboard and hand it to the browser as a download.
export async function downloadStoryboard(project: Project): Promise<string> {
  const bytes = await storyboardDocx(project);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
  a.download = `${(project.title || 'course').replace(/[\\/:*?"<>|]/g, '_')}-storyboard.docx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return a.download;
}
