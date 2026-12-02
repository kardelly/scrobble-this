// Observa o player do YouTube Music e avisa o background quando uma faixa
// foi ouvida o bastante para contar como scrobble (regra do Last.fm).

const POLL_MS = 1000;

let current = null; // { key, startedAt, playedSeconds, sent, meta }
let lastTick = Date.now();

function readTrack() {
  const bar = document.querySelector('ytmusic-player-bar');
  const video = document.querySelector('video');
  if (!bar || !video) return null;

  const meta = navigator.mediaSession?.metadata;
  const title = meta?.title || bar.querySelector('.title')?.textContent?.trim();
  // Verificado em music.youtube.com: o texto fica em .subtitle (não em .byline),
  // no formato "Artista • Álbum • Ano", e só é preenchido quando há faixa carregada.
  const byline = (bar.querySelector('.subtitle')?.textContent ?? '').replace(/\s+/g, ' ');
  const [domArtist, domAlbum] = byline.split('•').map((s) => s.trim());
  const artist = meta?.artist || domArtist;
  const album = meta?.album || domAlbum || null;
  if (!title || !artist) return null;

  const artwork = meta?.artwork?.at(-1)?.src || bar.querySelector('img.image')?.src || null;
  // trackDuration vem de duration.js (carregado antes deste arquivo)
  const duration = trackDuration({
    sliderMax: bar.querySelector('#progress-bar')?.getAttribute('aria-valuemax'),
    timeInfo: bar.querySelector('.time-info')?.textContent,
    videoDuration: video.duration,
  });

  return { title, artist, album, artwork, duration, playing: !video.paused, video };
}

function eligible(played, duration) {
  if (!Number.isFinite(duration) || duration <= 30) return false;
  return played >= Math.min(duration / 2, 240);
}

let lastPublish = 0;

// Estado para o popup mostrar o que está tocando (no máx. 1 escrita a cada 2s).
function publishState(t) {
  const now = Date.now();
  if (now - lastPublish < 2000) return;
  lastPublish = now;
  const needed = t.duration > 30 ? Math.min(t.duration / 2, 240) : 0;
  chrome.storage.local.set({
    nowPlaying: {
      title: t.title,
      artist: t.artist,
      cover: t.artwork,
      playing: t.playing,
      played: Math.round(current.playedSeconds),
      needed: Math.round(needed),
      scrobbled: current.sent,
      updatedAt: now,
    },
  });
}

function tick() {
  const now = Date.now();
  const delta = (now - lastTick) / 1000;
  lastTick = now;

  const t = readTrack();
  if (!t) return;

  const key = `${t.artist}::${t.title}`;
  if (!current || current.key !== key) {
    current = { key, startedAt: now, playedSeconds: 0, sent: false };
  }

  // Só soma tempo de reprodução real (ignora pausa e saltos grandes).
  if (t.playing && delta < 5) current.playedSeconds += delta;

  publishState(t);

  if (!current.sent && eligible(current.playedSeconds, t.duration)) {
    current.sent = true;
    chrome.runtime.sendMessage({
      type: 'scrobble',
      payload: {
        artist: t.artist,
        track: t.title,
        album: t.album,
        coverUrl: t.artwork,
        durationS: t.duration,
        playedAt: new Date(current.startedAt).toISOString(),
      },
    });
  }
}

setInterval(tick, POLL_MS);
