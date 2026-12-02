import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { renderCollage, buildAltText } from '../src/collage.js';

const base = { rangeLabel: '24 a 30 nov', summary: '10 músicas' };

test('gera JPEG 1080 de largura, abaixo de 1 MB, mesmo sem capas', async () => {
  const artists = Array.from({ length: 9 }, (_, i) => ({ name: `Banda ${i + 1}`, plays: 20 - i }));
  const { image, mimeType } = await renderCollage({ ...base, artists });
  const meta = await sharp(image).metadata();
  assert.equal(mimeType, 'image/jpeg');
  assert.equal(meta.format, 'jpeg');
  assert.equal(meta.width, 1080);
  assert.ok(image.length < 1_000_000);
});

test('com 5 artistas usa só duas fileiras (imagem mais baixa)', async () => {
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ name: `B${i}`, plays: 9 - i }));
  const small = await sharp((await renderCollage({ ...base, artists: mk(5) })).image).metadata();
  const full = await sharp((await renderCollage({ ...base, artists: mk(9) })).image).metadata();
  assert.ok(small.height < full.height);
});

test('nome com caracteres especiais não quebra o SVG', async () => {
  const { image } = await renderCollage({
    ...base,
    artists: [{ name: 'Tom & Jerry <3 "Live"', plays: 3 }],
  });
  assert.ok(image.length > 0);
});

test('capa inválida cai no fallback em vez de falhar', async () => {
  const { image } = await renderCollage({
    ...base,
    artists: [{ name: 'X', plays: 1, cover: Buffer.from('não é imagem') }],
  });
  assert.ok(image.length > 0);
});

test('lança erro sem artistas', async () => {
  await assert.rejects(renderCollage({ ...base, artists: [] }));
});

test('texto alternativo traz o ranking', () => {
  const alt = buildAltText([{ name: 'A', plays: 2 }, { name: 'B', plays: 1 }], '1 a 7');
  assert.match(alt, /1\. A, 2 plays; 2\. B, 1 play\./);
});
