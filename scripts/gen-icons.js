// Gera os ícones fixos da extensão a partir de um único desenho (grade de 128, a mesma de
// packages/extension/icon-draw.js):
//  - icon-*.png: o ícone da marca (anel com progresso), usado na loja e em chrome://extensions;
//  - idle-*.png: o ícone padrão da barra (anel apagado) antes de o estado ser desenhado.
//
//   node scripts/gen-icons.js
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const OUT = new URL('../packages/extension/icons/', import.meta.url);

// Arco de 60% do anel, começando no topo (mesmo da proposta aprovada).
const angle = -Math.PI / 2 + Math.PI * 2 * 0.6;
const arcEnd = { x: (64 + 38 * Math.cos(angle)).toFixed(2), y: (64 + 38 * Math.sin(angle)).toFixed(2) };

function svg(size, { arc }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 128 128">
  <rect x="8" y="8" width="112" height="112" rx="26" fill="#3f1a6b"/>
  <circle cx="64" cy="64" r="38" fill="none" stroke="#ffffff" stroke-opacity="0.3" stroke-width="12"/>
  ${arc ? `<path d="M64 26 A38 38 0 1 1 ${arcEnd.x} ${arcEnd.y}" fill="none" stroke="#ff8a3d" stroke-width="12" stroke-linecap="round"/>` : ''}
  <circle cx="64" cy="64" r="11" fill="#ffffff"/>
</svg>`;
}

// Ícone padrão da barra (ocioso), transparente: mesma geometria de paintToolbarIcon.
function toolbarSvg(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 128 128">
  <circle cx="64" cy="64" r="50" fill="none" stroke="#9b7bd4" stroke-width="20"/>
  <circle cx="64" cy="64" r="17" fill="#9b7bd4"/>
</svg>`;
}

mkdirSync(OUT, { recursive: true });
const jobs = [
  ...[16, 32, 48, 128].map((size) => ({ name: `icon-${size}.png`, size, arc: true })),
  ...[16, 32].map((size) => ({ name: `idle-${size}.png`, size, toolbar: true })),
];
for (const { name, size, arc, toolbar } of jobs) {
  const source = toolbar ? toolbarSvg(size) : svg(size, { arc });
  const png = await sharp(Buffer.from(source)).png({ compressionLevel: 9 }).toBuffer();
  writeFileSync(new URL(name, OUT), png);
  console.log(`${name} (${png.length} bytes)`);
}
writeFileSync(new URL('icon.svg', OUT), svg(128, { arc: true }));
console.log('icon.svg (fonte)');
