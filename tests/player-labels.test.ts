import { LABELS_EN, LABEL_GROUPS, PLAYER_LANGUAGES, fmt, isRtlPlayer, noticeText, playerLabels } from '../src/runtime/playerLabels';
import { resultsPrintHtml } from '../src/runtime/printResults';
import { createDemoProject } from '../src/schema/factory';

// Player text labels: languages, author overrides, and the printed results.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const keys = Object.keys(LABELS_EN).sort();
const slots = (t: string) => (t.match(/\{\w+\}/g) ?? []).sort().join();
for (const lang of PLAYER_LANGUAGES) {
  eq(`${lang.code}: has every label`, Object.keys(lang.labels).sort(), keys);
  const bad = keys.filter((k) => slots((lang.labels as any)[k]) !== slots((LABELS_EN as any)[k]));
  eq(`${lang.code}: keeps the {slots} of each label`, bad, []);
  eq(`${lang.code}: no empty labels`, keys.filter((k) => !String((lang.labels as any)[k]).trim()), []);
}
eq('the editor lists every label once', LABEL_GROUPS.flatMap((g) => g.keys).sort(), keys);

eq('no settings is English', playerLabels(undefined).contents, 'Contents');
eq('a language swaps the words', playerLabels({ language: 'es' }).contents, 'Contenido');
eq('an unknown language falls back to English', playerLabels({ language: 'xx' }).contents, 'Contents');
eq('the author wording wins', playerLabels({ language: 'de', labels: { contents: 'Kapitel', bogus: 'x', notes: ' ' } }).contents, 'Kapitel');
eq('a blank override is ignored', playerLabels({ language: 'de', labels: { notes: ' ' } }).notes, 'Notizen');
eq('fmt fills slots', fmt(playerLabels({ language: 'fr' }).slideOf, { name: 'Intro', n: 2, total: 9 }), 'Intro, diapositive 2 sur 9');
eq('runtime notices are mapped', noticeText(playerLabels({ language: 'es' }), 'Choose an answer first.'), 'Primero elija una respuesta.');
eq('unknown notices pass through', noticeText(playerLabels({ language: 'es' }), 'Something else'), 'Something else');

const p: any = createDemoProject();
p.player = { ...(p.player ?? {}), language: 'es' };
const html = resultsPrintHtml(p, 40, [{ slideId: p.slides[0].id, blockId: 'nope', result: 'unanswered' } as any], new Date(0));
eq('printed results are in the course language', [html.includes('<html lang="es">'), html.includes('Sin responder'), html.includes('No aprobado.'), html.includes('<th>Pregunta</th>')], [true, true, true, true]);

eq('there are 16 player languages', PLAYER_LANGUAGES.length, 16);
eq('Arabic and Hebrew are right to left', [isRtlPlayer({ language: 'ar' }), isRtlPlayer({ language: 'he' }), isRtlPlayer({ language: 'ja' }), isRtlPlayer(undefined)], [true, true, false, false]);
eq('the author can set the direction either way', [isRtlPlayer({ language: 'ar', rtl: false }), isRtlPlayer({ language: 'en', rtl: true })], [false, true]);
p.player = { ...p.player, language: 'ar' };
const ar = resultsPrintHtml(p, 90, [], new Date(0));
eq('printed results in Arabic read right to left', [ar.includes('<html lang="ar" dir="rtl">'), ar.includes('ناجح.')], [true, true]);

if (fails) { console.log(`${fails} failed`); process.exit(1); }
