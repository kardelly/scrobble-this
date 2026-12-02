import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// duration.js é um script clássico (content scripts não podem ser módulos): carrega num contexto isolado.
const ctx = {};
vm.runInNewContext(readFileSync(new URL('../duration.js', import.meta.url), 'utf8'), ctx);
const { parseClock, trackDuration } = ctx;

test('lê relógios do player: m:ss e h:mm:ss', () => {
  assert.equal(parseClock('4:05'), 245);
  assert.equal(parseClock('1:02:03'), 3723);
  assert.equal(parseClock(' 0:16 '), 16);
  assert.ok(Number.isNaN(parseClock('')));
  assert.ok(Number.isNaN(parseClock('ao vivo')));
});

test('prefere o máximo da barra de progresso, que é a duração da faixa', () => {
  assert.equal(trackDuration({ sliderMax: '245', timeInfo: '1:00 / 4:05', videoDuration: 2257 }), 245);
});

test('sem a barra, usa o total do texto "1:23 / 4:05"', () => {
  assert.equal(trackDuration({ sliderMax: null, timeInfo: '1:23 / 4:05', videoDuration: 2257 }), 245);
});

test('só cai na duração do vídeo quando o player não mostra nada', () => {
  assert.equal(trackDuration({ sliderMax: null, timeInfo: '', videoDuration: 200.4 }), 200.4);
  assert.equal(trackDuration({ sliderMax: '0', timeInfo: undefined, videoDuration: NaN }), 0);
  assert.equal(trackDuration({}), 0);
});
