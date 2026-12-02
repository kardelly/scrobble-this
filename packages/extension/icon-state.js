// Decide o que o ícone da barra do Chrome mostra. Função pura: recebe o que a extensão
// já guarda (configuração, fila, faixa tocando) e devolve o estado do desenho e a dica.
//
// Prioridade quando mais de um vale: atenção > sem conexão > registrado > tocando > ocioso.
// Um problema sempre aparece antes de um "tudo certo".

export const STALE_MS = 10_000; // sem notícia do player por 10s = nada tocando
export const PROGRESS_STEPS = 8; // o anel avança em 8 passos, não a cada segundo

export const DOT_COLORS = {
  registered: '#1d9e75',
  attention: '#e5484d',
  offline: '#3e8ee8', // azul: âmbar ficaria igual ao laranja do anel a 16 px
};

function formatClock(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * @returns {{kind: 'attention'|'offline'|'registered'|'playing'|'idle', ring: 'dim'|'progress'|'full', progress: number, dot: string|null, title: string}}
 */
export function computeIconState({ configured, status, queueLength = 0, nowPlaying, now = Date.now() }, t = (key) => key) {
  if (!configured) {
    return { kind: 'attention', ring: 'dim', progress: 0, dot: DOT_COLORS.attention, title: t('iconConnect') };
  }
  if (status === 'invalid-token') {
    return { kind: 'attention', ring: 'dim', progress: 0, dot: DOT_COLORS.attention, title: t('iconExpired') };
  }
  if (queueLength > 0 || status === 'offline') {
    let title = t('iconOffline');
    if (queueLength === 1) title = t('iconQueueOne');
    else if (queueLength > 1) title = t('iconQueueMany', [String(queueLength)]);
    return { kind: 'offline', ring: 'dim', progress: 0, dot: DOT_COLORS.offline, title };
  }

  const fresh = nowPlaying && Number.isFinite(nowPlaying.updatedAt) && now - nowPlaying.updatedAt < STALE_MS;
  if (!fresh) return { kind: 'idle', ring: 'dim', progress: 0, dot: null, title: t('iconIdle') };

  if (nowPlaying.scrobbled) {
    return { kind: 'registered', ring: 'full', progress: 1, dot: DOT_COLORS.registered, title: t('iconScrobbled', [nowPlaying.title]) };
  }

  const ratio = nowPlaying.needed > 0 ? Math.min(1, Math.max(0, nowPlaying.played / nowPlaying.needed)) : 0;
  const progress = Math.floor(ratio * PROGRESS_STEPS) / PROGRESS_STEPS;

  let title;
  if (!nowPlaying.playing) title = t('hintPaused');
  else if (nowPlaying.needed > 0) title = t('hintScrobblesIn', [formatClock(nowPlaying.needed - nowPlaying.played)]);
  else title = t('hintTooShort');

  return { kind: 'playing', ring: 'progress', progress, dot: null, title };
}

/** Chave do desenho: só redesenha o ícone quando isto muda (a dica pode mudar sem redesenho). */
export function iconKey(state) {
  return `${state.kind}:${state.ring}:${state.progress}:${state.dot ?? ''}`;
}
