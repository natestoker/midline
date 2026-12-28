// Writes src/schema/demos/icons.ts: the Fluent Emoji pictures the sample
// courses use, as SVG data URLs. Run it again after changing the list:
//   npm pack @iconify-json/fluent-emoji-flat   (then unpack it)
//   node scripts/build-demo-icons.mjs path/to/package/icons.json
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const NAMES = {
  envelope: 'e-mail', hook: 'fishing-pole',
  extinguisher: 'fire-extinguisher', fire: 'fire', wood: 'wood', fuel: 'fuel-pump', laptop: 'laptop', pan: 'cooking', bolt: 'nut-and-bolt', 
  hotel: 'hotel', moon: 'crescent-moon', stars: 'glowing-star',
  milk: 'glass-of-milk', egg: 'egg', fish: 'fish', shrimp: 'shrimp', chestnut: 'chestnut', peanuts: 'peanuts', wheat: 'sheaf-of-rice', beans: 'beans', bagel: 'bagel',
  coffee: 'hot-beverage', croissant: 'croissant', grapes: 'grapes', spaghetti: 'spaghetti', salad: 'green-salad', cook: 'cook-medium',
  receipt: 'receipt', calendar: 'spiral-calendar', card: 'credit-card', plane: 'airplane', check: 'check-mark-button'
};
const icons = JSON.parse(readFileSync(process.argv[2], 'utf8')).icons;
const line = ([key, name]) => {
  const icon = icons[name];
  if (!icon) throw new Error(`No icon called ${name}`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 32 32">${icon.body}</svg>`;
  return `  ${key}: 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}'`;
};
const PHISHING = ['envelope', 'hook'];
const all = Object.entries(NAMES);
const first = all.filter(([k]) => PHISHING.includes(k)).map(line), rest = all.filter(([k]) => !PHISHING.includes(k)).map(line);
writeFileSync(fileURLToPath(new URL('../src/schema/demos/icons.ts', import.meta.url)), `// Pictures for the sample courses: Microsoft Fluent Emoji, Flat style
// (https://github.com/microsoft/fluentui-emoji), MIT License, Copyright (c)
// Microsoft Corporation. See THIRD_PARTY_NOTICES.md. Written by
// scripts/build-demo-icons.mjs.
/* eslint-disable */
// Apart from the rest: the course Midline starts with uses only these.
export const PHISHING_ICONS = {
${first.join(',\n')}
} as const;
export const ICONS = {
${rest.join(',\n')}
} as const;
export type IconName = keyof typeof ICONS;
`);
console.log(`${all.length} icons`);
