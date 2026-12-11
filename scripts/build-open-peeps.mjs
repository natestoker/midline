// Builds src/editor/characters/openPeepsParts.json from the react-peeps
// package (MIT wrapper around Pablo Stanley's Open Peeps, CC0 art).
//   npm pack react-peeps@0.1.10 && tar xzf react-peeps-0.1.10.tgz
//   node scripts/build-open-peeps.mjs package/lib/peeps src/editor/characters/openPeepsParts.json
// The package's files are read as TEXT and parsed with the TypeScript parser;
// nothing from it is executed. Parts become SVG strings with {S} (line color)
// and {B} (fill color) placeholders. Path numbers are rounded to 1 decimal.
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const ts = createRequire(import.meta.url)('typescript');
const [root, out] = process.argv.slice(2);
const K = ts.SyntaxKind;
function lit(n) {
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return n.text;
  if (ts.isNumericLiteral(n)) return n.text;
  if (ts.isBinaryExpression(n) && n.operatorToken.kind === K.BarBarToken && ts.isIdentifier(n.left)) {
    if (n.left.text === 'strokeColor') return '{S}';
    if (n.left.text === 'backgroundColor') return '{B}';
  }
  if (ts.isIdentifier(n) && n.text === 'strokeColor') return '{S}';
  if (ts.isIdentifier(n) && n.text === 'backgroundColor') return '{B}';
  throw new Error('unknown value ' + n.getText());
}
const attrName = (k) => ({ fillRule: 'fill-rule', clipRule: 'clip-rule', stopColor: 'stop-color' }[k] || k);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
function el(call) {
  const [tag, props, ...kids] = call.arguments;
  if (tag.getText().endsWith('Fragment')) return kids.map(node).join('');
  if (!ts.isStringLiteral(tag)) throw new Error('component tag ' + tag.getText());
  let attrs = '';
  if (props && props.kind !== K.NullKeyword) {
    for (const p of props.properties) attrs += ` ${attrName(p.name.text)}="${esc(lit(p.initializer))}"`;
  }
  const inner = kids.map(node).join('');
  return `<${tag.text}${attrs}>${inner}</${tag.text}>`;
}
function node(n) {
  while (ts.isParenthesizedExpression(n)) n = n.expression;
  if (ts.isCallExpression(n) && n.expression.getText().endsWith('createElement')) return el(n);
  throw new Error('unexpected child ' + n.kind);
}
function part(file) {
  const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.ES2015, true);
  let found = null;
  const visit = (n) => {
    if (!found && ts.isReturnStatement(n) && n.expression && /createElement/.test(n.expression.getText())) { found = node(n.expression); return; }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!found) return '';
  return found;
}
function dir(d) {
  const res = {};
  for (const f of readdirSync(d).sort()) {
    if (!f.endsWith('.js') || f === 'index.js' || f === 'z_options.js') continue;
    res[f.slice(0, -3)] = part(join(d, f));
  }
  return res;
}
const data = {
  pose: { standing: dir(join(root, 'pose/standing')), sitting: dir(join(root, 'pose/sitting')), bust: dir(join(root, 'pose/bust')) },
  hair: dir(join(root, 'hair')), face: dir(join(root, 'face')), facialHair: dir(join(root, 'facialHair')), accessories: dir(join(root, 'accessories'))
};
const round = (svg) => svg.replace(/ d="([^"]+)"/g, (m, d) => ` d="${d.replace(/-?\d+\.\d+/g, (n) => String(Math.round(parseFloat(n) * 10) / 10))}"`);
for (const [k, v] of Object.entries(data)) {
  const groups = k === 'pose' ? Object.values(v) : [v];
  for (const g of groups) for (const n of Object.keys(g)) g[n] = round(g[n]);
}
const s = JSON.stringify(data);
writeFileSync(out, s);
console.log('bytes', s.length, Object.fromEntries(Object.entries(data).map(([k, v]) => [k, k === 'pose' ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, Object.keys(b).length])) : Object.keys(v).length])));
