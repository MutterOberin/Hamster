import { writeFileSync } from 'node:fs';

// Reproducible 128 × 128 level. Run with node tools/generate-stress-level.mjs.
const size = 128;
const palette = [
  '#F4BFCB', '#F8C8A8', '#F7D6A0', '#F5E6A7', '#DDEAB0', '#BFE3B4', '#A9DFC7', '#A9DFE5',
  '#A9CFEF', '#B6C5F2', '#C9B9EE', '#DFB9EC', '#EAB9DA', '#D5D5F4', '#C4DBDC', '#F2D1C0'
];
let seed = 29417;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const lines = [
  '<level>',
  '  <header name="Stress grid 128 × 128" size="16384" startRoom="1" startDirection="East">',
  '    <description>A fully connected 128 × 128 grid with 16,384 rooms.</description>',
  '  </header>',
  '  <rooms>'
];
for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    const id = y * size + x + 1;
    const color = palette[Math.floor(random() * palette.length)];
    const batteries = id === 1 ? 12 : random() < .08 ? 1 + Math.floor(random() * 20) : 0;
    const doors = [];
    if (y > 0) doors.push(['North', id - size]);
    if (x < size - 1) doors.push(['East', id + 1]);
    if (y < size - 1) doors.push(['South', id + size]);
    if (x > 0) doors.push(['West', id - 1]);
    const connections = doors.map(([direction, to]) => '<door direction="' + direction + '" to="' + to + '" />').join('');
    const exit = id === size * size ? ' exit="true"' : '';
    lines.push('    <room id="' + id + '"' + exit + ' x="' + x + '" y="' + y + '" batteries="' + batteries + '" color="' + color + '">' + connections + '</room>');
  }
}
lines.push('  </rooms>', '</level>', '');
writeFileSync(new URL('../src/Hamster.Web/Levels/stress-128.xml', import.meta.url), lines.join('\n'), 'utf8');
