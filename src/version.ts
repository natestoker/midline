// Midline's release number, from package.json (injected by vite.config.ts).
// Semantic versioning: 0.2.0-alpha is "Alpha 0.2"; each release bumps the
// last number (0.2.1-alpha, 0.2.2-alpha ...). Beta starts at 0.3.0-beta.1.
declare const __APP_VERSION__: string | undefined;

export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

// "0.2.0-alpha" -> "Alpha 0.2", "0.2.7-alpha" -> "Alpha 0.2.7",
// "0.3.0-beta.2" -> "Beta 0.3 (2)", "1.0.0" -> "1.0".
export function versionLabel(v: string = APP_VERSION): string {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([a-z]+)(?:\.(\d+))?)?$/i.exec(v);
  if (!m) return v;
  const [, major, minor, patch, stage, build] = m;
  const num = `${major}.${minor}${patch !== '0' ? `.${patch}` : ''}`;
  if (!stage) return num;
  const name = stage[0].toUpperCase() + stage.slice(1).toLowerCase();
  return `${name} ${num}${build ? ` (${build})` : ''}`;
}
