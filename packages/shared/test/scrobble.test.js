import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isScrobbleEligible, validateScrobble } from '../src/scrobble.js';

test('elegível: metade da faixa curta', () => {
  assert.equal(isScrobbleEligible(90, 180), true);
  assert.equal(isScrobbleEligible(89, 180), false);
});

test('elegível: faixa longa usa teto de 4 minutos', () => {
  assert.equal(isScrobbleEligible(240, 900), true);
  assert.equal(isScrobbleEligible(239, 900), false);
});

test('faixas de 30s ou menos nunca contam', () => {
  assert.equal(isScrobbleEligible(30, 30), false);
});

test('valida scrobble correto e normaliza', () => {
  const r = validateScrobble({
    artist: '  Banda Alfa ',
    track: 'Música',
    playedAt: '2026-11-30T20:00:00Z',
    durationS: 200.4,
    coverUrl: 'https://exemplo.com/capa.jpg',
  });
  assert.equal(r.ok, true);
  assert.equal(r.value.artist, 'Banda Alfa');
  assert.equal(r.value.duration_s, 200);
  assert.equal(r.value.cover_url, 'https://exemplo.com/capa.jpg');
});

test('rejeita sem artista, data futura e capa não-https', () => {
  assert.equal(validateScrobble({ track: 'x', playedAt: '2026-01-01' }).ok, false);
  assert.equal(
    validateScrobble({ artist: 'a', track: 'b', playedAt: '2999-01-01' }).ok,
    false,
  );
  const r = validateScrobble({
    artist: 'a',
    track: 'b',
    playedAt: '2026-01-01',
    coverUrl: 'http://inseguro.com/x.jpg',
  });
  assert.equal(r.ok, true);
  assert.equal(r.value.cover_url, null);
});
