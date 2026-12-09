// YouTube and Vimeo addresses become the platform's embed player.
import { videoEmbed } from '../src/blocks/video/embed';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const url = (s: string, o = {}) => videoEmbed(s, o)?.url ?? null;

eq('watch link', url('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1');
eq('short link with a start time', url('https://youtu.be/dQw4w9WgXcQ?t=1m30s'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1&start=90');
eq('shorts and embed paths', [url('https://youtube.com/shorts/abcDEF12345'), url('https://www.youtube.com/embed/abcDEF12345')].map((u) => u?.split('?')[0]),
  ['https://www.youtube-nocookie.com/embed/abcDEF12345', 'https://www.youtube-nocookie.com/embed/abcDEF12345']);
eq('options: no controls, muted autoplay, loop', url('https://youtu.be/abcDEF12345', { controls: false, autoplay: true, loop: true }),
  'https://www.youtube-nocookie.com/embed/abcDEF12345?rel=0&playsinline=1&controls=0&autoplay=1&mute=1&loop=1&playlist=abcDEF12345');
eq('vimeo', url('https://vimeo.com/76979871'), 'https://player.vimeo.com/video/76979871');
eq('unlisted vimeo keeps its hash', url('https://vimeo.com/76979871/abc123def0'), 'https://player.vimeo.com/video/76979871?h=abc123def0');
eq('unlisted vimeo hash with letters past f', url('https://vimeo.com/76979871/Zx9QwErTy1'), 'https://player.vimeo.com/video/76979871?h=Zx9QwErTy1');
eq('vimeo player link with autoplay', url('https://player.vimeo.com/video/76979871', { autoplay: true }), 'https://player.vimeo.com/video/76979871?autoplay=1&muted=1');
eq('a plain MP4, a data URL and junk are not embeds', [url('https://example.com/clip.mp4'), url('data:video/mp4;base64,AAAA'), url('youtube.com/watch?v=x'), url('https://youtube.com/watch')], [null, null, null, null]);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
