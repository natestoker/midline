import { aiccLaunch, aiccTime, parseHacp, AiccAdapter } from '../src/tracking/aicc';
import { aiccFiles } from '../src/publish/manifests';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
(globalThis as any).location = { protocol: 'https:', search: '' };

eq('launch parameters in any case', aiccLaunch('?AICC_SID=abc%2B1&aicc_URL=https%3A%2F%2Flms.example%2Fhacp'), { url: 'https://lms.example/hacp', sid: 'abc+1' });
eq('a URL with no scheme gets the page\'s', aiccLaunch('?aicc_sid=1&aicc_url=lms.example/hacp')?.url, 'https://lms.example/hacp');
eq('no parameters, no launch', aiccLaunch('?x=1'), null);
eq('time is HH:MM:SS', [aiccTime(0), aiccTime(3_725_400), aiccTime(-5)], ['00:00:00', '01:02:05', '00:00:00']);

const resp = 'error=0\r\nerror_text=Successful\r\naicc_data=[Core]\r\nStudent_ID=42\r\nStudent_Name=Doe, Jane\r\nLesson_Location=3\r\nLesson_Status=i,r\r\nScore=55,100\r\nTime=00:10:00\r\n[Core_Lesson]\r\n{"v":2,"si":2,"n":[5]}\r\n[Core_Vendor]\r\n';
const h = parseHacp(resp);
eq('GetParam: error, core keys and the lesson data', [h.error, h.core.lesson_location, h.core.lesson_status, h.core.score, h.lesson], [0, '3', 'i,r', '55,100', '{"v":2,"si":2,"n":[5]}']);
eq('an error response', parseHacp('error=1\r\nerror_text=Invalid Command\r\n').error, 1);
eq('aicc_data on its own line works too', parseHacp('error=0\naicc_data=\n[CORE]\nlesson_status=passed\n').core.lesson_status, 'passed');

const files = aiccFiles('Fire "safety" 101', 80);
eq('four course structure files', Object.keys(files), ['course.crs', 'course.au', 'course.des', 'course.cst']);
eq('the AU launches index.html with the mastery score', files['course.au'].split('\r\n')[1], '"A1","","","index.html","100","80","","","Midline","","",""');
eq('quotes are doubled', files['course.des'].includes('"Fire ""safety"" 101"'), true);
eq('the course file names one AU', /Total_AUs=1\r\n/.test(files['course.crs']) && /Course_ID=fire-safety-101\r\n/.test(files['course.crs']), true);
eq('no pass mark leaves Mastery_Score empty', aiccFiles('x')['course.au'].split('\r\n')[1].split(',')[5], '""');

// The adapter against a fake LMS.
const run = async () => {
  const posts: Record<string, string>[] = [];
  (globalThis as any).fetch = async (_url: string, init: { body: URLSearchParams }) => {
    posts.push(Object.fromEntries(init.body));
    const cmd = init.body.get('command');
    return { text: async () => (cmd === 'GetParam' ? resp : 'error=0\r\nerror_text=Successful\r\n') };
  };
  Object.defineProperty(globalThis, 'navigator', { value: { sendBeacon: () => false }, configurable: true });
  const a = new AiccAdapter(undefined, '?aicc_sid=S9&aicc_url=https://lms.example/hacp');
  eq('initialize returns nothing at once', a.initialize(), null);
  const resume = await a.loadResume();
  eq('resume data comes from [Core_Lesson]', resume, { v: 2, si: 2, n: [5] });
  a.handle({ type: 'slideViewed', index: 4 } as any);
  a.handle({ type: 'scored', score: 90, passed: true, gated: true } as any);
  a.handle({ type: 'completed', passed: true } as any);
  a.terminate();
  await new Promise((r) => setTimeout(r, 20));
  eq('commands in order', posts.map((p) => p.command), ['GetParam', 'PutParam', 'PutParam', 'PutParam', 'PutParam', 'PutParam', 'ExitAU']);
  eq('every call carries the session id and version', posts.every((p) => p.session_id === 'S9' && p.version === '4.0'), true);
  const last = posts[posts.length - 2].aicc_data;
  eq('the last PutParam has location, status, score and the resume data', [/Lesson_Location=5\r\n/.test(last), /Lesson_Status=passed\r\n/.test(last), /Score=90\r\n/.test(last), /Time=\d\d:\d\d:\d\d\r\n/.test(last), /\[Core_Lesson\]\r\n\{"v":2,"si":2,"n":\[5\]\}/.test(last)], [true, true, true, true, true]);
  const b = new AiccAdapter(undefined, '');
  eq('no launch parameters: untracked, no calls', [b.initialize(), await b.loadResume()], [null, null]);
};
run().then(() => {
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
});
