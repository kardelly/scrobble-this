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
/**
 * Soma o tempo de escuta. Uma música não pode ter durado mais que o intervalo até a próxima
 * começar: isso corrige as durações infladas que a extensão gravava até a 0.2.1 em álbuns
 * tocados sem pausa (o vídeo do player continuava o mesmo e a duração ia acumulando).
 */
function listeningSeconds(scrobbles) {
  const plays = scrobbles
    .map((s) => ({ at: Date.parse(s.played_at), seconds: Math.max(0, s.duration_s ?? 0) }))
    .sort((a, b) => a.at - b.at);
  let total = 0;
  plays.forEach((p, i) => {
    const gap = i + 1 < plays.length ? (plays[i + 1].at - p.at) / 1000 : Infinity;
    // intervalo zero ou data ilegível: não dá para saber, fica a duração gravada
    total += Number.isFinite(gap) && gap > 0 ? Math.min(p.seconds, gap) : p.seconds;
  });
  return total;
}

export function aggregateWeek(scrobbles) {
  const byArtist = new Map();
  const totalSeconds = listeningSeconds(scrobbles);

  for (const s of scrobbles) {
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

/** Tempo de escuta no idioma do post ('pt' ou 'en'). */
export function formatListening(totalSeconds, lang = 'pt') {
  const minutes = Math.round(totalSeconds / 60);
  if (lang === 'en') {
    if (minutes < 60) return `${minutes} min of listening`;
    return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m of listening`;
  }
  if (minutes < 60) return `${minutes} min de escuta`;
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')} de escuta`;
}

export function buildSummary({ totalTracks, totalSeconds }, lang = 'pt') {
  const noun = lang === 'en' ? (totalTracks === 1 ? 'song' : 'songs') : totalTracks === 1 ? 'música' : 'músicas';
  return `${totalTracks} ${noun} · ${formatListening(totalSeconds, lang)}`;
}
