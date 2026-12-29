// Open Storyline: how a slide LOOKS after import. A small package built here
// (synthetic, in the shapes Storyline writes) checks text styles, spacing,
// styled buttons, corner shapes, shadows, resized state copies, sideways
// text, text entry fields and the other objects added for round trips.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { check, eq, finish, launch, editorPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ctx = () => '<tmCtxLst version="2"><tmCtx start="0" dur="5000" untilEnd="true" /></tmCtxLst>';
const trig = ({ event, action, sub = 'spec', inner = '', other = '' }) =>
  `<trig g="t-${Math.random()}"><data enabled="true" event="${event}" action="${action}" actSubType="${sub}"><keyPress keys="None" />${inner}<other ${other} /></data><condLst /></trig>`;
const para = (style, spans) => `<Block><Style ${style} />${spans}</Block>`;
const span = (text, style) => `<Span Text="${text}"><Style ${style} /></Span>`;
const rich = (...blocks) => esc(`<Document><Content>${blocks.join('')}</Content></Document>`);
const fill = (hex) => `<solidFill><clr><srgbClr val="${hex}" /></clr></solidFill>`;

const slide = `<?xml version="1.0" encoding="utf-8"?><sld g="sld-1" name="Looks" layoutG="lay-1"><tmProps min="5000" /><bg />
<shapeLst>
  <textBox g="t-title" name="Title" rot="-1" vertAlign="t">${ctx()}<trigLst /><stateLst /><bG><noFill /></bG><loc l="40" t="20" r="640" b="80" /><animEffect />
    <text>${rich(para('StyleKey="H1"', span('HEADING', 'Spacing="3"')))}</text><textMargin l="-1" t="-1" r="-1" b="-1" /></textBox>
  <textBox g="t-ask" name="Ask" rot="-1" state="98311" vertAlign="not" horzAlign="not">${ctx()}<ph g="ph-ask" type="title" /><trigLst /><stateLst /><bG><noFill /></bG><loc l="0" t="0" r="50" b="20" /><animEffect />
    <text>${rich(para('StyleKey="Asked"', span('Which one?', '')))}</text><textMargin l="-1" t="-1" r="-1" b="-1" /></textBox>
  <textBox g="t-body" name="Body" rot="-1">${ctx()}<trigLst /><stateLst /><bG><noFill /></bG><loc l="40" t="100" r="640" b="200" /><animEffect />
    <text>${rich(
      para('LineSpacingRule="Multiple" LineSpacing="20" SpacingAfter="3"', span('Lead in.\n', 'FontFamily="Gotham Black" FontSize="14"')),
      para('LineSpacingRule="Multiple" LineSpacing="20" SpacingBefore="6"', span('Plain words.', 'FontFamily="Gotham" FontSize="14" FontIsBold="False"'))
    )}</text><textMargin l="4" t="2" r="4" b="2" /></textBox>
  <btn g="b-start" name="Button" typeName="Start" rot="-1">${ctx()}<trigLst />
    <stateLst><state name="Normal"><shapeLst>
      <btn g="b-face" name="Button"><bG>${fill('AAAAAA')}<noLine /></bG><prstGeom /><loc l="0" t="0" r="140" b="56" />
        <text>${rich(para('Justification="Center"', span('START', 'FontFamily="Gotham Black" FontSize="14" FontIsBold="True" ForegroundColor="#222222" Spacing="3"')))}</text><plain>START</plain></btn>
      <rect g="b-bar" name="Rectangle"><bG>${fill('CC1133')}<noLine /></bG><loc l="6" t="3" r="18" b="51" /></rect>
    </shapeLst></state></stateLst>
    <loc l="55" t="455" r="195" b="511" /><animEffect /></btn>
  <roundSameSideCorner g="s-arch" name="Arch" rot="-1">${ctx()}<trigLst /><stateLst /><bG>${fill('117788')}<noLine />
    <shdw sz="100" blur="0" angle="45" dist="9.899495"><preset val="none" mode="offBr" /><clr><srgbClr val="AA5533" /></clr></shdw></bG>
    <prstGeom><roundSameSideCorner vertexSet="true" l="0" r="0.5" /></prstGeom><loc l="660" t="100" r="860" b="400" /><animEffect />
    <text>${rich(para('', span('On the arch', 'FontSize="12"')))}</text></roundSameSideCorner>
  <textBox g="t-quiet" name="No shadow" rot="-1">${ctx()}<trigLst /><stateLst /><bG><noFill /><noLine />
    <shdw sz="100" blur="0" angle="45" dist="9"><preset val="none" mode="offBr" /><clr><srgbClr val="AA5533" /></clr></shdw></bG>
    <loc l="40" t="220" r="300" b="250" /><animEffect /><text>${rich(para('', span('Quiet', 'FontSize="12"')))}</text></textBox>
  <roundRect g="s-card" name="Card" rot="-1">${ctx()}<trigLst />
    <stateLst><state name="Normal"><shapeLst><roundRect g="s-card-n"><bG>${fill('FFFFFF')}</bG><loc l="0" t="0" r="280.8" b="270" />
      <text>${rich(para('', span('Card words', 'FontSize="14"')))}</text><textMargin l="11" t="172" r="11" b="7" /></roundRect></shapeLst></state>
      <state name="Visited"><shapeLst><roundRect g="s-card-v"><bG>${fill('EEEEEE')}</bG><loc l="0" t="0" r="280.8" b="270" /></roundRect></shapeLst></state></stateLst>
    <bG>${fill('FFFFFF')}</bG><loc l="338" t="225" r="712" b="585" /><animEffect />
    <text>${rich(para('', span('Card words', 'FontSize="14"')))}</text><textMargin l="15" t="230" r="15" b="10" /></roundRect>
  <textBox g="t-side" name="Sideways" rot="30" textDir="rot270" vertAlign="m">${ctx()}<trigLst /><stateLst /><bG><noFill /></bG><loc l="300" t="160" r="360" b="300" /><animEffect />
    <text>${rich(para('', span('SIDEWAYS', 'FontSize="12"')))}</text></textBox>
  <textEntry g="e-1" name="Idea" rot="-1" multi="true" createVarG="v-idea">${ctx()}<trigLst /><stateLst /><bG>${fill('FFFFFF')}<noLine /></bG><loc l="100" t="300" r="336" b="350" /><animEffect />
    <text>${rich(para('', span('Type your idea here', 'FontFamily="Gotham" FontSize="14" ForegroundColor="#333333"')))}</text><plain>Type your idea here</plain><textMargin l="4" t="1" r="10" b="4" /></textEntry>
  <textBox g="t-sys" name="System colours" rot="-1">${ctx()}<trigLst /><stateLst /><bG><noFill /></bG><loc l="40" t="260" r="300" b="320" /><animEffect />
    <text>${rich(para('', span('Light', 'FontSize="12" ForegroundColor="window"')), para('', span('Dark', 'FontSize="12" ForegroundColor="windowtext"')))}</text></textBox>
  <textBox g="t-list" name="List" rot="-1">${ctx()}<trigLst /><stateLst /><bG><noFill /></bG><loc l="40" t="330" r="300" b="400" /><animEffect />
    <text>${rich(`<Block><Style LeadingMargin="33.75"><ListStyle ListType="Bullet" BulletChar="&#8226;" /></Style>${span('First point', 'FontSize="12"')}</Block>`)}</text></textBox>
  <roundRectCallout g="s-bubble" name="Bubble" rot="-1">${ctx()}<trigLst /><stateLst /><bG>${fill('FFFFFF')}</bG><prstGeom><roundRectCallout vertexSet="true" showV="true"><v x="-0.13" y="0.08" /></roundRectCallout></prstGeom><loc l="500" t="100" r="800" b="240" /><animEffect /></roundRectCallout>
  <textBox g="t-exact" name="Exact" rot="-1">${ctx()}<trigLst /><stateLst /><bG><noFill /></bG><loc l="320" t="400" r="600" b="440" /><animEffect />
    <text>${rich(para('LineSpacingRule="Exactly" LineSpacing="14"', span('Tight lines', 'FontFamily="Arial" FontSize="14"')))}</text></textBox>
  <rect g="s-check" name="Check" rot="-1">${ctx()}<trigLst>${trig({ event: 'OnClick', action: 'changeShapeState', inner: '<shape setStateG="s-check" setStateName="Checked" />' })}</trigLst>
    <stateLst><state name="Checked"><shapeLst><rect g="s-check-c"><bG>${fill('00AA55')}</bG><loc l="0" t="0" r="40" b="40" /></rect></shapeLst></state></stateLst>
    <bG>${fill('DDDDDD')}</bG><loc l="620" t="400" r="660" b="440" /><animEffect /></rect>
  <textBox g="t-status" name="Status" rot="-1">${ctx()}<trigLst>${trig({ event: 'OnClick', action: 'changeShapeState', inner: '<shape setStateG="t-status" setStateName="Done" />' })}</trigLst>
    <stateLst><state name="Done"><shapeLst><textBox g="t-status-d"><loc l="0" t="0" r="120" b="30" /><text>${rich(para('', span('Status', 'FontSize="12" ForegroundColor="#00AA55"')))}</text></textBox></shapeLst></state></stateLst>
    <bG><noFill /></bG><loc l="680" t="400" r="800" b="430" /><animEffect /><text>${rich(para('', span('Status', 'FontSize="12"')))}</text></textBox>
  <checkMark g="s-check" name="Tick" rot="-1">${ctx()}<trigLst /><stateLst /><bG>${fill('008000')}</bG><prstGeom><checkMark vertexSet="false" cx="0.25" cy="0.25" /></prstGeom><loc l="314" t="382" r="345" b="408" /><animEffect /></checkMark>
  <star g="s-star" name="Star" rot="-1">${ctx()}<trigLst /><stateLst /><bG>${fill('117788')}</bG><prstGeom><star points="5" radius="0.38" /></prstGeom><loc l="400" t="300" r="480" b="380" /><animEffect /></star>
  <rect g="s-open" name="Open file" rot="-1">${ctx()}<trigLst>${trig({ event: 'OnClick', action: 'jumpToFileUrl', other: 'url="C:\\Users\\someone\\Desktop\\Plan.pdf"' })}${trig({ event: 'OnClick', action: 'changeShapeState', inner: '<shape setStateName="Hidden" /><frame frameStateG="ded656e9-96d2-4bb0-825c-2290fa8c4a2b" />' })}</trigLst><stateLst /><bG>${fill('222222')}</bG><loc l="500" t="460" r="600" b="500" /><animEffect /></rect>
</shapeLst>
<trigLst>${trig({ event: 'OnTimelineEvent', action: 'adjustVar', other: 'time="PT0S" varG="v-cue" op="ass" boolVal="True"' })}</trigLst><navData prev="true" next="false" submit="true" /></sld>`;

const story = `<?xml version="1.0" encoding="utf-8"?><story>
<varLst><var g="v-idea" name="IdeaText" dataType="string" val="" type="user" /><var g="v-cue" name="CueHit" dataType="bool" val="False" type="user" /></varLst>
<mediaLst><mediaLst /></mediaLst>
<sceneLst><scene g="sc1" name="Main" sceneType="scene"><sldIdLst><sldId>RA</sldId></sldIdLst></scene></sceneLst>
<propLst><prop id="1"><sz w="960" h="540" /></prop></propLst>
</story>`;
const master = `<?xml version="1.0" encoding="utf-8"?><master g="m1" name="Clean"><bg /><shapeLst />
<clrLst name="x"><dk1><srgbClr val="000000" /></dk1><lt1><srgbClr val="FFFFFF" /></lt1><accent1><srgbClr val="123ABC" /></accent1></clrLst>
<fonts name="x" major="Gotham Black" minor="Gotham Book" />
<textStyles>
  <textStyle name="Normal Text" lev="P"><bStyle lsRule="Multiple" lineSp="20"><baseSpStl fFam="+minor" fSize="14" bold="false" italic="false" spc="0" /></bStyle></textStyle>
  <textStyle name="Heading 1" lev="H1"><bStyle lsRule="Multiple" lineSp="20"><baseSpStl fFam="Gotham Black" fSize="32" bold="false" italic="false" spc="0" /></bStyle></textStyle>
  <textStyle name="Asked" lev="H1" typ="ModifiedCustom"><bStyle just="Center" lsRule="Multiple" lineSp="20"><baseSpStl fFam="Arial" fSize="18" bold="true" italic="false" spc="0" /></bStyle></textStyle>
</textStyles></master>`;
const layout = `<?xml version="1.0" encoding="utf-8"?><layout g="lay-file" internalG="lay-1" showMasterSp="false"><bg /><shapeLst><ph g="ph-ask" name="Placeholder" vertAlign="m" horzAlign="c"><ph type="title" /><loc l="600" t="450" r="900" b="530" /><textMargin l="-1" t="-1" r="-1" b="-1" /></ph></shapeLst></layout>`;
const rels = (items) => `<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([id, type, target]) => `<Relationship Type="${type}" Target="${target}" Id="${id}" />`).join('')}</Relationships>`;

const zip = new JSZip();
zip.file('story/story.xml', story);
zip.file('story/_rels/story.xml.rels', rels([['RA', 'slide', '/story/slides/slide.xml']]));
zip.file('story/slides/slide.xml', slide);
zip.file('story/slideMasters/slideMaster.xml', master);
zip.file('story/slideMasters/_rels/slideMaster.xml.rels', rels([['RL', 'slideLayout', '/story/slideLayouts/slideLayout.xml']]));
zip.file('story/slideLayouts/slideLayout.xml', layout);
const path = join(mkdtempSync(join(tmpdir(), 'ef-look-')), 'Looks.story');
writeFileSync(path, await zip.generateAsync({ type: 'nodebuffer' }));

const browser = await launch();
const ed = await editorPage(browser);
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(path);
await ed.waitForSelector('.story-report');
const notes = await ed.locator('.story-report').innerText();
check('a local file path never shows the author\'s folders', !/Users|someone|Desktop/.test(notes), notes);
await ed.locator('.story-report .btn-accent').click();

const project = await ed.evaluate(() => window.__forgeStore.getState().project);
const blocks = project.slides[0].layers[0].blocks;
const by = (name) => blocks.find((b) => b.name === name);

const title = by('Title');
eq('a heading takes its master style (font, size) and its spacing', [title.props.fontFamily, title.props.fontSize, title.props.letterSpacing], ['Gotham Black', 43, 4]);
eq('Storyline\'s default text margins (10 across, 5 down)', title.props.inset, { top: 5, right: 10, bottom: 5, left: 10 });

const ask = by('Ask');
eq('an author\'s own text style is found by its name, not its level', [ask.props.fontFamily, ask.props.fontSize, ask.props.align], ['Arial', 24, 'center']);
eq('a title nobody moved sits where its layout has it, centered top to bottom', [ask.x, ask.y, ask.w, ask.h, ask.props.valign], [600, 450, 300, 80, 'center']);

const body = by('Body');
check('paragraph space after and before come across, the first space before is skipped', /margin: 0px 0 4px;/.test(body.props.html) && /margin: 8px 0 0px;/.test(body.props.html), body.props.html);
check('a span in a lighter family resets the weight', /font-weight: 400;/.test(body.props.html), body.props.html);
eq('single spacing follows the font (Gotham sets tight)', body.props.lineHeight, 1.05);

const start = blocks.find((b) => b.type === 'button');
eq('a styled button takes its words from its Normal state', start.props.label, 'START');
eq('its look: square corners, heavy letter-spaced type, the accent bar', [start.props.radius, start.props.fontWeight, start.props.letterSpacing, start.props.decor?.[0]?.fill], [0, 900, 4, '#CC1133']);

const arch = by('Arch');
check('a same-side rounded shape is drawn as a path, round on top', Array.isArray(arch.props.nodes) && arch.props.nodes.some((n) => n.h1 || n.h2), JSON.stringify(arch.props).slice(0, 200));
eq('an offset shadow comes across', [arch.shadow?.color, arch.shadow?.distance, arch.shadow?.angle, arch.shadow?.blur, arch.shadow?.opacity], ['#AA5533', 9.9, 45, 0, 1]);
check('the words of a shadowed shape are part of the shape', Boolean(arch.props.text) && !by('Arch text'));
check('a text box with nothing to cast gets no shadow', !by('No shadow')?.shadow);

const card = by('Card');
eq('a resized shape is drawn at its Normal state\'s size', [card.w, card.h], [281, 270]);
eq('and with that copy\'s text margins', card.props.text?.inset, { top: 172, right: 11, bottom: 7, left: 11 });

const side = by('Sideways');
eq('sideways text turns the box a quarter more, about the same centre', [side.x, side.y, side.w, side.h, side.rotation], [260, 200, 140, 60, 300]);

const entry = blocks.find((b) => b.type === 'textEntry');
eq('a text entry field keeps its look and prompt', [entry.props.placeholder, entry.props.fill, entry.props.textColor, entry.props.fontFamily, entry.props.borderColor], ['Type your idea here', '#FFFFFF', '#333333', 'Gotham', 'transparent']);
eq('and writes into its variable', entry.props.variableId, project.variables.find((v) => v.name === 'IdeaText')?.id);

check('Windows system colours resolve (window is white, windowtext black)', /color: #000000;/.test(by('System colours').props.html) && by('System colours').props.color === '#FFFFFF', JSON.stringify(by('System colours').props));
check('a bulleted paragraph is a list with its indent', /<ul style="padding-left: 22.5px; margin: 0;"><li/.test(by('List').props.html), by('List').props.html);
const bubble = by('Bubble');
eq('a callout tip is read from the body\'s top left; the block grows to hold the body in its top 70%', [bubble.props.kind, bubble.props.tail, bubble.h], ['calloutRoundRect', { x: -13, y: 5.6 }, 200]);
// 14 pt exactly on 14 pt type is about 1 (the font size rounds to whole px).
check('"Exactly" line spacing is kept even when tight', Math.abs(by('Exact').props.lineHeight - 1) < 0.03, by('Exact').props.lineHeight);
eq('a custom state comes across with its look', by('Check').customStates?.Checked?.fill, '#00AA55');
check('a cue at 0 s comes in', project.slides[0].timeline?.cues?.some((c) => c.time === 0));
{
  // Storyline published this check mark (31 x 26, cx = cy = 0.25) as
  // M27.75,0 L7.75,18.2 3.25,15.6 0,18.85 7.75,26 31,3.25.
  const ck = by('Tick');
  const pts = (ck?.props.nodes ?? []).map((n) => [Math.round(n.x * 31 / 100 * 100) / 100, Math.round(n.y * 26 / 100 * 100) / 100]);
  eq('a check mark has Storyline\'s published outline', pts, [[0, 18.85], [3.25, 15.6], [7.75, 18.2], [27.75, 0], [31, 3.25], [7.75, 26]]);
}
check('a star keeps its points', by('Star').props.kind === 'star' && by('Star').props.nodes?.length === 10);
const hide = project.slides[0].triggers.find((t) => t.actions.some((a) => a.type === 'setPlayerButton'));
const act = hide?.actions.find((a) => a.type === 'setPlayerButton');
eq('hiding the Submit button is a player-button action', [act?.button, act?.hidden], ['submit', true]);

// It renders: the button shows its bar, the sideways label sits upright in
// its turned box, the field shows its prompt.
await ed.getByRole('button', { name: 'Preview options' }).click();
await ed.locator('.menu-item', { hasText: 'Preview from the start' }).click();
await ed.waitForSelector('.preview-overlay .player');
await ed.waitForTimeout(800);
const P = ed.locator('.preview-overlay');
const startEl = P.locator(`[data-block-id="${start.id}"]`);
eq('the button shows START', (await startEl.innerText()).trim(), 'START');
eq('the accent bar is drawn', await startEl.locator('span[aria-hidden="true"]').count(), 1);
eq('the field shows its prompt', await P.locator(`[data-block-id="${entry.id}"] textarea`).getAttribute('placeholder'), 'Type your idea here');
eq('lists keep their markers (the reset strips them)', await P.locator(`[data-block-id="${by('List').id}"] ul`).evaluate((el) => getComputedStyle(el).listStyleType), 'disc');
const pad = await P.locator(`[data-block-id="${title.id}"] .text-block`).evaluate((el) => getComputedStyle(el).paddingTop);
eq('a box with its own margins drops the default 8 px padding', pad, '0px');

// The 0 s cue fires once the slide starts playing.
await P.locator('.player-inspector-btn').click();
await ed.waitForTimeout(600);
const cueVal = (await P.locator('.player-inspector-row', { hasText: 'CueHit' }).locator('.player-inspector-val').innerText()).trim();
eq('a trigger on a 0 s cue runs when the slide starts', cueVal, 'true');
await ed.keyboard.press('Escape');
await ed.evaluate(() => window.__uiStore.getState().setPreviewOpen(false));
await ed.waitForTimeout(400);

// Save as Storyline writes the custom state the trigger switches to.
const JSZipX = JSZip;
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const { readFileSync } = await import('node:fs');
const out = await JSZipX.loadAsync(readFileSync(await dl.path()));
const slideXml = (await Promise.all(Object.keys(out.files).filter((f) => /^story\/slides\/slide\w*\.xml$/.test(f)).map((f) => out.file(f).async('string')))).join('');
check('the exported slide holds a Checked state for the trigger to set', /<state [^>]*name="Checked"/.test(slideXml) && /setStateName="Checked"/.test(slideXml));
check('the Checked copy carries its fill', /name="Checked"[\s\S]{0,4000}00AA55/.test(slideXml));
// Text boxes keep their states too (Codex on #20).
const at = slideXml.search(/<textBox [^>]*name="Status"/);
const statusBox = at < 0 ? '' : slideXml.slice(at, at + 12000);
check('a text box saves its own named state', /^<textBox [^>]*initState="Normal"/.test(statusBox) && /<stateLst><state [^>]*name="Normal"[\s\S]*?<state [^>]*name="Done"[\s\S]*?00AA55/.test(statusBox), statusBox.slice(0, 300));

await browser.close();
finish();
