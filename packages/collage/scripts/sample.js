// Gera montagens de exemplo em /out usando capas sintéticas (sem rede).
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { renderCollage } from '../src/collage.js';

const names = ['Banda Alfa', 'Banda Beta', 'Banda Gama', 'Banda Delta', 'Banda Épsilon', 'Banda Zeta', 'Banda Eta', 'Banda Teta com nome muito comprido'];
const plays = [41, 28, 24, 19, 17, 14, 12, 11, 9];
const hues = [270, 340, 160, 15, 210, 90, 40, 250, 0];

async function fakeCover(i) {
  const png = await sharp({
    create: { width: 600, height: 600, channels: 3, background: { r: 0, g: 0, b: 0 } },
  })
    .composite([{
      input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hues[i]},65%,55%)"/><stop offset="1" stop-color="hsl(${(hues[i] + 60) % 360},70%,30%)"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/><circle cx="300" cy="300" r="${120 + i * 12}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="12"/></svg>`),
    }])
    .png()
    .toBuffer();
  return png;
}

await mkdir(new URL('../../../out/', import.meta.url), { recursive: true });

for (const count of [9, 5]) {
  const artists = [];
  for (let i = 0; i < count; i++) {
    artists.push({
      name: names[i] ?? `Banda ${i + 1}`,
      plays: plays[i],
      // O 6º artista fica sem capa de propósito, para testar o fallback.
      cover: i === 5 ? undefined : await fakeCover(i),
    });
  }
  const { image, alt } = await renderCollage({
    artists,
    rangeLabel: '24 a 30 nov',
    summary: '142 músicas · 9h12 de escuta',
    footerRight: 'nomedoapp.com/usuario',
  });
  const file = new URL(`../../../out/collage-${count}.jpg`, import.meta.url);
  await writeFile(file, image);
  console.log(`${count} artistas -> ${file.pathname} (${(image.length / 1024).toFixed(0)} KB)`);
  console.log(`alt: ${alt.slice(0, 90)}...`);
}
