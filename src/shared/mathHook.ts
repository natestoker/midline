// LaTeX math is turned into MathML while authoring, so the player (and every
// published course) shows it with the browser's own MathML support and
// carries no math library. The editor registers the converter here at start
// up; block canvases that the player also loads only see this small hook.

export type MathRenderer = (latex: string, display: boolean) => string;

let renderer: MathRenderer | null = null;
export function setMathRenderer(fn: MathRenderer | null): void { renderer = fn; }
export function getMathRenderer(): MathRenderer | null { return renderer; }
