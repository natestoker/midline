// F6 and Shift+F6 move between the named parts of the editor: top bar, ribbon,
// slides, the slide, timeline, phone view, settings and status bar. A part is
// any element with data-part that is on screen; the order is the page order.
const shown = (el: HTMLElement) => el.offsetParent !== null || el.getClientRects().length > 0;

export function goToPart(step: 1 | -1) {
  const parts = Array.from(document.querySelectorAll<HTMLElement>('.app [data-part]')).filter(shown);
  if (!parts.length) return;
  const at = document.activeElement;
  // The timeline sits inside the slide's part, so take the innermost one.
  const here = at ? parts.indexOf(at.closest<HTMLElement>('[data-part]') as HTMLElement) : -1;
  const next = here < 0 ? (step > 0 ? 0 : parts.length - 1) : (here + step + parts.length) % parts.length;
  // The part itself takes the focus, so a screen reader says its name and Tab
  // goes on to its first control. For the slide that is the stage.
  const target = parts[next].dataset.part === 'slide' ? parts[next].querySelector<HTMLElement>('.stage') ?? parts[next] : parts[next];
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  target.focus();
}
