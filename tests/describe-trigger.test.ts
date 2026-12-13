import { describeTrigger } from '../src/engine/describeTrigger';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const blk = (id: string, name: string, type = 'button') => ({ id, name, type, props: {} }) as any;
const slide: any = {
  id: 's1', name: 'Quiz', width: 1, height: 1, triggers: [],
  timeline: { cues: [{ id: 'c1', name: 'Reveal', time: 2 }] },
  layers: [
    { id: 'l0', name: 'Base layer', blocks: [blk('b1', 'Submit'), blk('b2', 'Hint'), blk('b3', '', 'image'),
      { id: 'g1', type: 'group', name: 'Cards', props: { blocks: [blk('b4', 'Card A')] } }] },
    { id: 'l1', name: 'Feedback', blocks: [] }
  ]
};
const project: any = {
  id: 'p', title: 't', scenes: [{ id: 'sc1', name: 'Module 2' }],
  variables: [{ id: 'v1', name: 'Score', type: 'number', defaultValue: 0 }, { id: 'v2', name: 'LearnerName', type: 'text', defaultValue: '' }],
  resources: [{ id: 'r1', title: 'Job aid.pdf', url: 'data:application/pdf;base64,JVBERg==' }, { id: 'r2', title: 'Plan.docx', url: '' }],
  slides: [{ id: 's0', name: 'Welcome', layers: [], triggers: [] }, slide, { id: 's2', name: 'Results', layers: [], triggers: [] }]
};
const t = (event: string, actions: any[], extra: any = {}) => ({ id: 't', event, conditions: [], actions, ...extra }) as any;
const d = (tr: any) => describeTrigger(tr, slide, project);

// 3D model actions name the model and, for a camera move, the saved view.
const modelSlide: any = { ...slide, layers: [{ id: 'l0', name: 'Base layer', blocks: [
  { id: 'm1', type: 'model3d', name: 'Pump', props: { views: [{ id: 'vw1', name: 'Inlet side', yaw: 90, pitch: 0, zoom: 1 }], hotspots: [{ id: 'hs1', title: 'Inlet valve', body: '', position: [0, 0, 1] }] } }] }, { id: 'l1', name: 'Feedback', blocks: [] }] };
const dm = (tr: any) => describeTrigger(tr, modelSlide, project);
eq('3D model: camera to a saved view',
  dm(t('onSlideLoad', [{ type: 'model3d', blockId: 'm1', op: 'goToView', viewId: 'vw1' }])),
  'Move the camera on Pump to the view Inlet side when the slide loads.');
eq('3D model: a click on one hotspot names the hotspot',
  dm(t('onClick', [{ type: 'showLayer', layerId: 'l1' }], { sourceBlockId: 'm1', hotspotId: 'hs1' })),
  'Show layer Feedback when hotspot "Inlet valve" on Pump is clicked.');
eq('3D model: a deleted hotspot still reads as a sentence',
  dm(t('onClick', [{ type: 'showLayer', layerId: 'l1' }], { sourceBlockId: 'm1', hotspotId: 'gone' })),
  'Show layer Feedback when a deleted hotspot on Pump is clicked.');
eq('3D model: turn left reads as left',
  dm(t('onSlideLoad', [{ type: 'model3d', blockId: 'm1', op: 'rotate', degrees: -45 }])),
  'Turn Pump 45 degrees to the left when the slide loads.');

eq('click, show layer, number condition',
  d(t('onClick', [{ type: 'showLayer', layerId: 'l1' }], { sourceBlockId: 'b1', conditions: [{ variableId: 'v1', operator: 'gte', value: 80 }] })),
  'Show layer Feedback when Submit is clicked, if Score is at least 80.');
eq('dropped on a target',
  d(t('onDropOn', [{ type: 'showLayer', layerId: 'l1' }], { sourceBlockId: 'b2', targetBlockId: 'b1' })),
  'Show layer Feedback when Hint is dropped on Submit.');
eq('go to a scene by name',
  d(t('onClick', [{ type: 'goToScene', sceneId: 'sc1' }], { sourceBlockId: 'b1' })),
  'Go to scene Module 2 when Submit is clicked.');
eq('go to a slide by number and name',
  d(t('onClick', [{ type: 'goToSlide', slideId: 's2' }], { sourceBlockId: 'b2' })),
  'Go to slide 3, Results when Hint is clicked.');
eq('two actions join with and',
  d(t('onSlideLoad', [{ type: 'hideBlock', blockId: 'b2' }, { type: 'setVariable', variableId: 'v2', value: 'Sam' }])),
  'Hide Hint and set LearnerName to "Sam" when the slide loads.');
eq('three actions use commas',
  d(t('onTimelineEnd', [{ type: 'pauseTimeline' }, { type: 'adjustVariable', variableId: 'v1', delta: 10 }, { type: 'nextSlide' }])),
  'Pause the timeline, add 10 to Score and go to the next slide when the timeline ends.');
eq('a negative adjust reads as subtract',
  d(t('onSubmit', [{ type: 'adjustVariable', variableId: 'v1', delta: -5 }])),
  'Subtract 5 from Score when Submit is pressed.');
eq('or conditions, block state and score',
  d(t('onNext', [{ type: 'completeCourse' }], { conditionLogic: 'or', conditions: [{ variableId: '', blockId: 'b2', blockState: 'visited' }, { variableId: '', score: true, operator: 'gte', value: 70 }] })),
  'Complete the course when Next is pressed, if Hint is visited or the score is at least 70.');
eq('a key press names the key',
  d(t('onKeyPress', [{ type: 'prevSlide' }], { key: 'ArrowLeft' })),
  'Go to the previous slide when the Left arrow key is pressed.');
eq('a cue is named',
  d(t('onCuePoint', [{ type: 'pulseBlock', blockId: 'b1', emphasis: 'pulse' }], { cueId: 'c1' })),
  'Emphasize Submit (pulse) when the timeline reaches cue Reveal.');
eq('all blocks reach a state',
  d(t('onStateAll', [{ type: 'setPlayerButton', button: 'next', enabled: true }], { watchBlockIds: ['b1', 'b2'], watchState: 'visited' })),
  'Enable the Next button when Submit and Hint are all visited.');
eq('a block inside a group is found, an unnamed block uses its type',
  d(t('onHover', [{ type: 'showBlock', blockId: 'b3' }], { sourceBlockId: 'b4' })),
  'Show Image when the pointer moves over Card A.');
eq('a deleted target still reads as a sentence, with no id in it',
  d(t('onClick', [{ type: 'showLayer', layerId: 'gone' }, { type: 'setVariable', variableId: 'nope', value: 1 }], { sourceBlockId: 'blk_x9' })),
  'Show layer (deleted layer) and set (deleted variable) to 1 when (deleted block) is clicked.');
eq('nothing chosen yet',
  d(t('onClick', [])),
  'Do nothing (no action chosen) when (no block chosen) is clicked.');
eq('a trigger that is switched off says so',
  d(t('onSlideLoad', [{ type: 'restartTimeline' }], { enabled: false })),
  'Off: Restart the timeline when the slide loads.');
eq('between and empty',
  d(t('onVariableChange', [{ type: 'exitCourse' }], { watchVariableId: 'v1', conditions: [{ variableId: 'v1', operator: 'between', value: 1, value2: 5 }, { variableId: 'v2', operator: 'notEmpty' }] })),
  'Exit the course when Score changes, if Score is between 1 and 5 and LearnerName is not empty.');

eq('variable math reads as words',
  d(t('onClick', [{ type: 'mathVariable', variableId: 'v1', op: 'random', value: 1, max: 6 }, { type: 'mathVariable', variableId: 'v1', op: 'copy', fromVariableId: 'v2' }], { sourceBlockId: 'b1' })),
  'Set Score to a random whole number from 1 to 6 and set Score to the value of LearnerName when Submit is clicked.');
eq('media end and lose focus',
  d(t('onMediaEnd', [{ type: 'setFocus', blockId: 'b2' }], { sourceBlockId: 'b1' })) + ' ' + d(t('onLoseFocus', [{ type: 'stopMedia', blockId: 'b1' }], { sourceBlockId: 'b2' })),
  'Move focus to Hint when Submit finishes playing. Stop Submit when Hint loses focus.');

eq('right-click, swipe, timeline time and mouse-out sentences',
  [d(t('onRightClick', [{ type: 'showLayer', layerId: 'l1' }], { sourceBlockId: 'b2' })), d(t('onSwipe', [{ type: 'nextSlide' }], { swipeDir: 'up' })),
    d(t('onTimelineTime', [{ type: 'pauseTimeline' }], { time: 2.5 })), d(t('onMouseLeaveSlide', [{ type: 'sendEmail', to: 'a@b.co', subject: 'Help' }]))],
  ['Show layer Feedback when Hint is right-clicked.', 'Go to the next slide when the learner swipes up.', 'Pause the timeline when the timeline reaches 2.5s.',
    'Start an email to a@b.co with the subject "Help" when the pointer leaves the slide.']);

eq('open file names the file', d(t('onClick', [{ type: 'openFile', resourceId: 'r1' }], { sourceBlockId: 'b2' })), 'Open the file "Job aid.pdf" when Hint is clicked.');
eq('open file with no file attached says so', d(t('onClick', [{ type: 'openFile', resourceId: 'r2' }], { sourceBlockId: 'b2' })), 'Open the file "Plan.docx" (no file attached) when Hint is clicked.');

// Every action type and event produces text with no ids, arrows or em dashes.
const ACTIONS: any[] = [
  { type: 'showLayer', layerId: 'l1' }, { type: 'hideLayer', layerId: 'l1' }, { type: 'showBlock', blockId: 'b1' }, { type: 'hideBlock', blockId: 'b1' },
  { type: 'toggleBlock', blockId: 'b1' }, { type: 'setState', blockId: 'b1', state: 'disabled' }, { type: 'resetBlock', blockId: 'b1' },
  { type: 'pulseBlock', blockId: 'b1', emphasis: 'shake' }, { type: 'playMotion', blockId: 'b1' }, { type: 'goToSlide', slideId: 's0' }, { type: 'goToScene', sceneId: 'sc1' }, { type: 'goToScene', sceneId: 'gone' },
  { type: 'nextSlide' }, { type: 'prevSlide' }, { type: 'restartSlide' }, { type: 'openLightbox', slideId: 's2' }, { type: 'closeLightbox' },
  { type: 'openUrl', url: 'https://example.com' }, { type: 'openFile', resourceId: 'r1' }, { type: 'openFile', resourceId: '' }, { type: 'completeCourse' }, { type: 'exitCourse' }, { type: 'resetQuiz' }, { type: 'submitResults' }, { type: 'reviewResults' }, { type: 'printResults' }, { type: 'markCorrect' },
  { type: 'markIncorrect' }, { type: 'submitQuestion' }, { type: 'setVariable', variableId: 'v1', value: 3 }, { type: 'adjustVariable', variableId: 'v1', delta: 1 },
  { type: 'resetVariable', variableId: 'v1' }, { type: 'setScore', score: 50 }, { type: 'playAudio', blockId: 'b1' }, { type: 'pauseAudio', blockId: 'b1' },
  { type: 'pauseTimeline' }, { type: 'resumeTimeline' }, { type: 'seekTimeline', seconds: 4 }, { type: 'restartTimeline' },
  { type: 'setPlayerButton', button: 'submit', enabled: false }, { type: 'executeJs', code: 'x()' },
  { type: 'stopMedia', blockId: 'b1' }, { type: 'setFocus', blockId: 'b1' }, { type: 'sendEmail', to: 'help@example.com', subject: 'Hi' }, { type: 'sendEmail', to: '' },
  ...['multiply', 'divide', 'modulus', 'random', 'toggle', 'copy'].map((op) => ({ type: 'mathVariable', variableId: 'v1', op, value: 2, max: 6, fromVariableId: 'v2' }))
];
const EVENTS = ['onClick', 'onDoubleClick', 'onHover', 'onMouseLeave', 'onBlockEnters', 'onBlockExits', 'onAnimationComplete', 'onSlideLoad', 'onTimelineStart',
  'onTimelineEnd', 'onSubmit', 'onKeyPress', 'onNext', 'onBack', 'onLayerShown', 'onCuePoint', 'onVariableChange', 'onStateAll', 'onMediaEnd', 'onLoseFocus',
  'onRightClick', 'onMouseLeaveSlide', 'onSwipe', 'onTimelineTime', 'onDragOver', 'onDropOn'];
const all = [...ACTIONS.map((a) => d(t('onClick', [a], { sourceBlockId: 'b1' }))), ...EVENTS.map((e) => d(t(e, [{ type: 'nextSlide' }], { sourceBlockId: 'b1', targetBlockId: 'b2', layerId: 'l1', cueId: 'c1', key: 'a' })))];
eq('every action and event gives a full sentence', all.filter((s) => !/^[A-Z].+\.$/.test(s)), []);
eq('no ids, arrows or em dashes in any sentence', all.filter((s) => /\b(b\d|l\d|s\d|v\d|c1)\b|→|—|undefined/.test(s)), []);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
