const MAX_TEXT = 300;

/**
 * Regra do Last.fm: conta como scrobble se a faixa tem mais de 30s e foi
 * ouvida por metade da duração ou por 4 minutos, o que vier primeiro.
 * @param {number} playedSeconds segundos realmente ouvidos
 * @param {number} durationSeconds duração da faixa
 */
export function isScrobbleEligible(playedSeconds, durationSeconds) {
  if (!Number.isFinite(playedSeconds) || !Number.isFinite(durationSeconds)) return false;
  if (durationSeconds <= 30) return false;
  return playedSeconds >= Math.min(durationSeconds / 2, 240);
}

function cleanText(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().slice(0, MAX_TEXT);
  return v.length ? v : null;
}

function cleanUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' ? u.toString().slice(0, 1000) : null;
  } catch {
    return null;
  }
}

/**
 * Valida e normaliza o corpo de um scrobble vindo da extensão.
 * @returns {{ok: true, value: object} | {ok: false, error: string}}
 */
export function validateScrobble(input, now = Date.now()) {
  if (!input || typeof input !== 'object') return { ok: false, error: 'corpo inválido' };

  const artist = cleanText(input.artist);
  const track = cleanText(input.track);
  if (!artist || !track) return { ok: false, error: 'artist e track são obrigatórios' };

  const playedAt = new Date(input.playedAt);
  if (Number.isNaN(playedAt.getTime())) return { ok: false, error: 'playedAt inválido' };
  if (playedAt.getTime() > now + 5 * 60_000) return { ok: false, error: 'playedAt no futuro' };

  const duration = Number(input.durationS);
  return {
    ok: true,
    value: {
      artist,
      track,
      album: cleanText(input.album),
      cover_url: cleanUrl(input.coverUrl),
      duration_s: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : null,
      played_at: playedAt.toISOString(),
    },
  };
}
