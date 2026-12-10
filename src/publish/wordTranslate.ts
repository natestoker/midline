import JSZip from 'jszip';
import type { TextUnit } from './courseText';

// Translation as a Word document, like Storyline's File > Translation >
// Export. One table row per piece of text: id, where it is, the original,
// and an empty Translation column the translator fills in. Rich text keeps
// its tags in the original, the same as the CSV and XLIFF exports, so bold
// and links survive the trip. Import reads the table back by its header
// row, so extra rows or columns a translator adds don't break it.

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');

// A cell's text as Word paragraphs: one per line.
function cellXml(text: string, width: number, opts: { bold?: boolean; shade?: string; grey?: boolean } = {}): string {
  const rPr = `<w:rPr>${opts.bold ? '<w:b/>' : ''}${opts.grey ? '<w:color w:val="666666"/>' : ''}<w:sz w:val="${opts.grey ? 16 : 20}"/></w:rPr>`;
  const paras = text.split(/\r?\n/).map((line) => `<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${line ? `<w:r>${rPr}<w:t xml:space="preserve">${esc(line)}</w:t></w:r>` : ''}</w:p>`).join('');
  return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${opts.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${opts.shade}"/>` : ''}</w:tcPr>${paras}</w:tc>`;
}

const HEAD = ['ID', 'Where', 'Original text', 'Translation'];
const WIDTHS = [1500, 2000, 5250, 5250]; // twentieths of a point; landscape A4/Letter body

export async function toDocx(units: TextUnit[], courseTitle: string): Promise<Uint8Array> {
  const head = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${HEAD.map((h, i) => cellXml(h, WIDTHS[i], { bold: true, shade: 'D9E2F3' })).join('')}</w:tr>`;
  const rows = units.map((u) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${[
    cellXml(u.id, WIDTHS[0], { grey: true }),
    cellXml(u.where, WIDTHS[1], { grey: true }),
    cellXml(u.text, WIDTHS[2]),
    cellXml('', WIDTHS[3], { shade: 'FFFDE7' })
  ].join('')}</w:tr>`).join('');
  const border = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`;
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p><w:pPr><w:spacing w:after="120"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="32"/></w:rPr><w:t xml:space="preserve">${esc(courseTitle || 'Course')}: text for translation</w:t></w:r></w:p>
<w:p><w:pPr><w:spacing w:after="240"/></w:pPr><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">Write each translation in the yellow column. Leave the ID column as it is, and keep tags such as &lt;b&gt; around the same words. Rows left empty keep the original text.</w:t></w:r></w:p>
<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>
<w:tblGrid>${WIDTHS.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${head}${rows}</w:tbl>
<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr>
</w:body></w:document>`;
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', doc);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

// The text of one table cell: its paragraphs joined by line breaks, with
// tabs and breaks inside a paragraph kept.
function cellText(cell: string): string {
  const paras = cell.match(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g) ?? [];
  return paras.map((p) => {
    let out = '';
    for (const m of p.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>|<w:cr\/>/g)) {
      if (m[1] !== undefined) out += unesc(m[1]);
      else out += m[0] === '<w:tab/>' ? '\t' : '\n';
    }
    return out;
  }).join('\n');
}

// id -> translation from a .docx made by toDocx (and edited in Word, which
// may split runs, add proofing marks or change fonts). Empty translations
// are skipped.
export async function translationsFromDocx(bytes: ArrayBuffer | Uint8Array): Promise<Map<string, string>> {
  const zip = await JSZip.loadAsync(bytes);
  const doc = await zip.file('word/document.xml')?.async('string');
  if (!doc) throw new Error('That is not a Word document Midline can read (no word/document.xml).');
  const out = new Map<string, string>();
  for (const tbl of doc.match(/<w:tbl>[\s\S]*?<\/w:tbl>/g) ?? []) {
    const rows = (tbl.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) ?? []).map((r) => (r.match(/<w:tc>[\s\S]*?<\/w:tc>/g) ?? []).map(cellText));
    if (!rows.length) continue;
    const head = rows[0].map((h) => h.trim().toLowerCase());
    const idCol = head.indexOf('id');
    const trCol = head.indexOf('translation');
    if (idCol < 0 || trCol < 0) continue;
    for (const r of rows.slice(1)) {
      const id = (r[idCol] ?? '').trim();
      const tr = r[trCol] ?? '';
      if (id && tr.trim()) out.set(id, tr);
    }
  }
  if (!out.size && !/<w:tbl>/.test(doc)) throw new Error('This Word file has no translation table. Export a fresh one from Midline and fill in its Translation column.');
  return out;
}
