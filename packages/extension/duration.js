// Duração da faixa que está tocando. Carregado antes do content.js (script clássico).
//
// Não dá para confiar só em video.duration: quando um álbum toca sem pausa entre as faixas,
// o YouTube Music mantém o mesmo vídeo e a duração vai acumulando (faixa 6 de um álbum ao
// vivo chegou a 37 min). A barra do player mostra a duração de cada faixa.

/** "4:05" → 245; "1:02:03" → 3723; qualquer outra coisa → NaN. */
function parseClock(text) {
  const parts = String(text ?? '').trim().split(':');
  if (parts.length < 2 || parts.length > 3 || !parts.every((p) => /^\d+$/.test(p))) return NaN;
  return parts.reduce((total, p) => total * 60 + Number(p), 0);
}

/**
 * @param {{sliderMax?: string|null, timeInfo?: string|null, videoDuration?: number}} player
 *   sliderMax: aria-valuemax de #progress-bar; timeInfo: texto ".time-info" ("1:23 / 4:05")
 */
function trackDuration({ sliderMax, timeInfo, videoDuration } = {}) {
  const fromSlider = Number(sliderMax);
  if (Number.isFinite(fromSlider) && fromSlider > 0) return fromSlider;
  const fromText = parseClock(String(timeInfo ?? '').split('/')[1]);
  if (fromText > 0) return fromText;
  return Number.isFinite(videoDuration) ? videoDuration : 0;
}
