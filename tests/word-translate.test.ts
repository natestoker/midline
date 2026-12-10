import JSZip from 'jszip';
import { toDocx, translationsFromDocx } from '../src/publish/wordTranslate';
import type { TextUnit } from '../src/publish/courseText';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const units: TextUnit[] = [
  { id: 'a|b|html', slideIndex: 0, slideId: 'a', blockId: 'b', where: 'Slide 1, text', field: 'html', format: 'html', text: '<p>Hello <b>you</b> & "them"</p>' },
  { id: 'a|c|label', slideIndex: 0, slideId: 'a', blockId: 'c', where: 'Slide 1, button', field: 'label', format: 'plain', text: 'Line one\nLine two' }
] as TextUnit[];

const run = async () => {
  const bytes = await toDocx(units, 'Safety & you');
  const zip = await JSZip.loadAsync(bytes);
  const doc = await zip.file('word/document.xml')!.async('string');
  eq('the package has the parts Word needs', ['[Content_Types].xml', '_rels/.rels', 'word/document.xml'].every((p) => zip.file(p)), true);
  eq('the header row is ID, Where, Original text, Translation', /ID[\s\S]*Where[\s\S]*Original text[\s\S]*Translation/.test(doc), true);
  eq('text is escaped, tags kept as text', doc.includes('&lt;p&gt;Hello &lt;b&gt;you&lt;/b&gt; &amp; &quot;them&quot;&lt;/p&gt;'), true);
  eq('the title is escaped', doc.includes('Safety &amp; you: text for translation'), true);
  eq('an untouched export has no translations', (await translationsFromDocx(bytes)).size, 0);

  // Fill the Translation cells the way Word saves them: split runs, a
  // proofing mark, a line break and a second paragraph.
  let n = 0;
  const filled = doc.replace(/(<w:shd w:val="clear" w:color="auto" w:fill="FFFDE7"\/><\/w:tcPr>)<w:p><w:pPr><w:spacing w:after="0"\/><\/w:pPr><\/w:p>/g, (_m, pre) => {
    n++;
    return n === 1
      ? `${pre}<w:p w14:paraId="1"><w:r><w:t>&lt;p&gt;Hola </w:t></w:r><w:proofErr w:type="spellStart"/><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">&lt;b&gt;tú&lt;/b&gt;</w:t></w:r><w:r><w:t>&lt;/p&gt;</w:t></w:r></w:p>`
      : `${pre}<w:p><w:r><w:t>Línea uno</w:t></w:r></w:p><w:p><w:r><w:t>Línea</w:t></w:r><w:r><w:tab/><w:t>dos</w:t></w:r></w:p>`;
  });
  zip.file('word/document.xml', filled);
  const back = await translationsFromDocx(await zip.generateAsync({ type: 'uint8array' }));
  eq('both rows come back', [...back.keys()], ['a|b|html', 'a|c|label']);
  eq('split runs join into one string', back.get('a|b|html'), '<p>Hola <b>tú</b></p>');
  eq('paragraphs become lines and tabs stay', back.get('a|c|label'), 'Línea uno\nLínea\tdos');

  const plain = new JSZip();
  plain.file('word/document.xml', '<w:document><w:body><w:p><w:r><w:t>Hi</w:t></w:r></w:p></w:body></w:document>');
  let err = '';
  try { await translationsFromDocx(await plain.generateAsync({ type: 'uint8array' })); } catch (e) { err = (e as Error).message; }
  eq('a Word file with no table says so', /no translation table/.test(err), true);
};

run().then(() => {
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
});
