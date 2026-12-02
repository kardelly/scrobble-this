/** Chave do mapa que escolhe o item mais frequente (empate: o primeiro que apareceu). */
function mostCommon(counts) {
  let best;
  let bestCount = 0;
  for (const [value, count] of counts) {
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

/**
 * Agrupa os scrobbles por artista (ignorando maiúsculas) e ordena do mais ao menos tocado.
 * Empate em plays: quem foi ouvido mais recentemente vem primeiro, depois ordem alfabética.
 * @param {{artist: string, cover_url?: string|null, duration_s?: number|null, played_at: string}[]} scrobbles
 */
export function aggregateWeek(scrobbles) {
  const byArtist = new Map();
  let totalSeconds = 0;

  for (const s of scrobbles) {
    totalSeconds += s.duration_s ?? 0;
    const key = s.artist.trim().toLowerCase();
    let a = byArtist.get(key);
    if (!a) {
      a = { names: new Map(), covers: new Map(), plays: 0, latest: 0 };
      byArtist.set(key, a);
    }
    a.plays += 1;
    bump(a.names, s.artist.trim());
    if (s.cover_url) bump(a.covers, s.cover_url);
    a.latest = Math.max(a.latest, Date.parse(s.played_at) || 0);
  }

  const artists = [...byArtist.values()]
    .map((a) => ({ name: mostCommon(a.names), plays: a.plays, cover: mostCommon(a.covers), latest: a.latest }))
    .sort((x, y) => y.plays - x.plays || y.latest - x.latest || x.name.localeCompare(y.name))
    .map(({ latest, ...rest }) => rest);

  return { artists, totalTracks: scrobbles.length, totalSeconds };
}

export function formatListening(totalSeconds) {
  const minutes = Math.round(totalSeconds / 60);
  if (minutes < 60) return `${minutes} min de escuta`;
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')} de escuta`;
}

export function buildSummary({ totalTracks, totalSeconds }) {
  return `${totalTracks} ${totalTracks === 1 ? 'música' : 'músicas'} · ${formatListening(totalSeconds)}`;
}
