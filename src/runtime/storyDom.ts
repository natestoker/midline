// What scripts written for a published Storyline course expect to find in the
// page, for Execute JavaScript on slides opened from a .story file.
//
// The player gives each such object its Storyline id (data-model-id, on
// Block.storyId). This file adds the things that need the page itself:
// - an object takes the pointer once a script listens for it. Player blocks
//   let clicks through unless a trigger wants them; Storyline's objects do not.
// - a short text can be read and changed as SVG text, which is how Storyline
//   draws words: el.querySelector('text tspan').textContent = '-'.
// - sizes and places are measured in slide pixels. A script that measures an
//   object and moves it by that much (gsap x and y) would be off whenever the
//   slide is shown at any size but 100%. Left alone when a script on the slide
//   works with the pointer's place on screen, which is in screen pixels.
const SVG = 'http://www.w3.org/2000/svg';
const POINTER = /^(click|dblclick|mouse|pointer|touch)/;
const ready = new WeakSet<Element>();
const watched = new WeakSet<Element>();

function takesPointer(el: HTMLElement): void {
  const add = el.addEventListener.bind(el);
  el.addEventListener = ((type: string, ...rest: [EventListenerOrEventListenerObject, (boolean | AddEventListenerOptions)?]) => {
    if (POINTER.test(type) && !el.style.pointerEvents) el.style.pointerEvents = 'auto';
    if (/^(click|pointerdown|pointerup|mousedown|mouseup|touchend)$/.test(type)) el.removeAttribute('aria-hidden');
    add(type, ...rest);
  }) as typeof el.addEventListener;
}

function mirrorText(el: HTMLElement): void {
  if (el.querySelector('text tspan')) return;
  // Its own words, not those of an object inside it (a group's members).
  const mine = (n: Node) => Boolean(n.textContent?.trim()) && n.parentElement?.closest('[data-model-id]') === el;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, (n) => (mine(n) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP));
  const words = walker.nextNode() as Text | null;
  // One run of text only: longer text has no single place to write back to.
  if (!words || walker.nextNode()) return;
  const host = words.parentElement!;
  const look = getComputedStyle(host);
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.display = 'none';
  const text = document.createElementNS(SVG, 'text');
  text.setAttribute('font-family', look.fontFamily);
  text.setAttribute('font-size', look.fontSize);
  text.setAttribute('fill', look.color);
  const span = document.createElementNS(SVG, 'tspan');
  span.textContent = words.textContent;
  text.appendChild(span);
  svg.appendChild(text);
  el.appendChild(svg);
  new MutationObserver((changes) => {
    if (changes.some((c) => c.type === 'attributes')) host.style.color = text.getAttribute('fill') ?? '';
    if (words.textContent !== text.textContent) words.textContent = text.textContent;
  }).observe(text, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['fill'] });
}

// Where an object really is on screen, for the player's own use.
export const screenRect = (el: Element): DOMRect => Element.prototype.getBoundingClientRect.call(el);

const SCREEN_PIXELS = /\b(client|page|screen|offset|movement)[XY]\b|elements?FromPoint/;

function measuresInSlidePixels(el: Element): void {
  el.getBoundingClientRect = () => {
    const r = screenRect(el);
    const stage = el.closest<HTMLElement>('.player-stage');
    if (!stage?.offsetWidth) return r;
    const s = screenRect(stage);
    const k = s.width / stage.offsetWidth || 1;
    return new DOMRect(s.left + (r.left - s.left) / k, s.top + (r.top - s.top) / k, r.width / k, r.height / k);
  };
}

// Before a script runs. Objects that appear later (a layer opening) are got
// ready as they arrive. `scripts` is every script on the slide: they share
// the same objects.
export function readyForStoryScripts(stage: HTMLElement | null, scripts: string[]): void {
  const code = scripts.join('\n');
  if (!stage || !/data-model-id|data-acc-text|slide-object/.test(code)) return;
  const slidePixels = code.includes('getBoundingClientRect') && !SCREEN_PIXELS.test(code);
  const svgText = /tspan|querySelector(?:All)?\(\s*['"]text/.test(code);
  const pass = () => {
    stage.querySelectorAll<HTMLElement>('[data-model-id]').forEach((el) => {
      if (!ready.has(el)) { ready.add(el); takesPointer(el); }
      if (svgText) mirrorText(el);
    });
    if (slidePixels) stage.querySelectorAll('.slide-layer, [data-model-id], [data-model-id] svg').forEach((el) => {
      if (!Object.prototype.hasOwnProperty.call(el, 'getBoundingClientRect')) measuresInSlidePixels(el);
    });
  };
  pass();
  if (watched.has(stage)) return;
  watched.add(stage);
  new MutationObserver(pass).observe(stage, { childList: true, subtree: true });
}
