// Submit, review, reset and print results (Storyline's results slide
// actions): scoring on demand, the review walk, and the print page.
import { Runtime } from '../src/engine/runtime';
import { slideQuestionId } from '../src/engine/scoring';
import { resultsPrintHtml } from '../src/runtime/printResults';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const slide = (id: string, triggers: any[], blocks: any[] = []) => ({
  id, name: id, width: 960, height: 540, triggers,
  layers: [{ id: `l_${id}`, name: 'Base layer', visibleByDefault: true, blocks }]
});
const btn = (id: string) => ({ id, type: 'button', x: 0, y: 0, w: 100, h: 40, props: { label: id, variant: 'solid', fontSize: 16 } });
const click = (blockId: string, actions: any[]) => ({ id: `t_${blockId}`, event: 'onClick', sourceBlockId: blockId, conditions: [], actions });

// No running score: the course scores only when results are submitted.
const project: any = {
  id: 'p', title: 'Results', variables: [], completion: { mode: 'allSlides', passingScore: 50 },
  slides: [
    slide('intro', [], []),
    slide('q1', [click('r1', [{ type: 'markCorrect' }]), click('w1', [{ type: 'markIncorrect' }])], [btn('r1'), btn('w1')]),
    slide('q2', [click('r2', [{ type: 'markCorrect' }]), click('w2', [{ type: 'markIncorrect' }])], [btn('r2'), btn('w2')]),
    slide('q3', [click('r3', [{ type: 'markCorrect' }])], [btn('r3')]),
    slide('end', [
      click('submit', [{ type: 'submitResults' }]),
      click('review', [{ type: 'reviewResults' }]),
      click('reset', [{ type: 'resetQuiz' }]),
      click('print', [{ type: 'printResults' }])
    ], [btn('submit'), btn('review'), btn('reset'), btn('print')])
  ]
};

const rt = new Runtime(project);
const printed: string[] = [];
rt.onEffect((a) => { if (a.type === 'printResults') printed.push(a.type); });
rt.enterSlide('q1'); rt.clickBlock('r1');
rt.enterSlide('q2'); rt.clickBlock('w2');
rt.enterSlide('end');
eq('without a running score there is none before submitting', rt.getScore(), null);
rt.clickBlock('submit');
eq('submit results scores 1 of 3 right', rt.getScore(), 33);
eq('each question has its result, the unanswered one too', rt.questionResults().map((q) => q.result), ['correct', 'incorrect', 'unanswered']);

rt.clickBlock('review');
eq('review starts on the first question slide', rt.getSnapshot().slideId, 'q1');
eq('and says where it is and how that question went', rt.reviewInfo(), { index: 0, total: 3, results: [{ blockId: slideQuestionId('q1'), slideId: 'q1', result: 'correct' }] });
eq('a question in review takes no new answer', rt.attemptsExhausted(slideQuestionId('q1')), true);
rt.clickBlock('w1');
eq('so clicking the wrong answer changes nothing', rt.questionResults()[0].result, 'correct');
eq('Next in review goes to the next question', rt.neighborSlideId('q1', 1), 'q2');
eq('Back from the first question goes nowhere', rt.neighborSlideId('q1', -1), null);
rt.enterSlide('q3');
eq('Next after the last question goes back to the results', rt.neighborSlideId('q3', 1), 'end');
rt.enterSlide('end');
eq('leaving the questions ends review', [rt.reviewInfo(), rt.attemptsExhausted(slideQuestionId('q1'))], [null, false]);
eq('and the slide order is normal again', rt.neighborSlideId('q1', 1), 'q2');

rt.clickBlock('print');
eq('print results goes to the player', printed, ['printResults']);
const html = resultsPrintHtml(project, rt.getScore(), rt.questionResults(), new Date(0));
eq('the print page has the score and each result', [html.includes('Score: 33%'), html.includes('Not passed.'), (html.match(/class="correct"/g) ?? []).length, html.includes('Not answered')], [true, true, 1, true]);

rt.clickBlock('reset');
eq('reset results clears the score and the answers', [rt.getScore(), rt.questionResults().map((q) => q.result)], [null, ['unanswered', 'unanswered', 'unanswered']]);
eq('with no answers yet, review still walks every question', (rt.clickBlock('review'), rt.getSnapshot().slideId), 'q1');

// The Retry button: reset, then the first question.
const rt2 = new Runtime(project);
rt2.enterSlide('q1'); rt2.clickBlock('r1');
rt2.enterSlide('end'); rt2.clickBlock('submit');
rt2.resultsButton('retry');
eq('Retry resets and goes to the first question', [rt2.getScore(), rt2.getSnapshot().slideId], [null, 'q1']);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
