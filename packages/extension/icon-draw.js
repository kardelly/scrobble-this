// Desenha o ícone num contexto 2D. A geometria é a mesma do SVG de scripts/gen-icons.js
// (grade de 128): quadrado roxo, anel do disco, ponto central e, se houver, ponto de estado.

const PURPLE = '#3f1a6b';
const ORANGE = '#ff8a3d';
const WHITE = '#ffffff';
const TRACK = 'rgba(255, 255, 255, 0.3)';

export function paintIcon(ctx, size, state) {
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.scale(size / 128, size / 128);

  ctx.fillStyle = PURPLE;
  ctx.beginPath();
  ctx.roundRect(8, 8, 112, 112, 26);
  ctx.fill();

  // trilho do anel
  ctx.lineWidth = 12;
  ctx.strokeStyle = TRACK;
  ctx.beginPath();
  ctx.arc(64, 64, 38, 0, Math.PI * 2);
  ctx.stroke();

  // anel cheio ou progresso em laranja (começa no topo, sentido horário)
  ctx.strokeStyle = ORANGE;
  if (state.ring === 'full') {
    ctx.beginPath();
    ctx.arc(64, 64, 38, 0, Math.PI * 2);
    ctx.stroke();
  } else if (state.ring === 'progress' && state.progress > 0) {
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(64, 64, 38, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * state.progress);
    ctx.stroke();
  }

  // ponto central do disco
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.arc(64, 64, 11, 0, Math.PI * 2);
  ctx.fill();

  // ponto de estado no canto, com borda branca para destacar em qualquer fundo
  if (state.dot) {
    ctx.beginPath();
    ctx.arc(104, 24, 21, 0, Math.PI * 2);
    ctx.fillStyle = state.dot;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = WHITE;
    ctx.stroke();
  }

  ctx.restore();
}

/** ImageData pronta para chrome.action.setIcon (só existe no service worker / navegador). */
export function drawIcon(size, state) {
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d');
  paintIcon(ctx, size, state);
  return ctx.getImageData(0, 0, size, size);
}

// ---------- ícone da barra: transparente e ocupando quase todo o espaço ----------
// Sem o quadrado roxo, o disco fica bem maior a 16 e 32 px. O anel usa um lilás que
// aparece tanto na barra clara quanto na escura do Chrome.
const LAVENDER = '#9b7bd4';
const RING_R = 50;
const RING_W = 20;
const DOT_AT = { x: 106, y: 22, r: 20, gap: 28 };

export function paintToolbarIcon(ctx, size, state) {
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.scale(size / 128, size / 128);
  ctx.lineWidth = RING_W;

  // trilho do disco
  ctx.strokeStyle = LAVENDER;
  ctx.beginPath();
  ctx.arc(64, 64, RING_R, 0, Math.PI * 2);
  ctx.stroke();

  // progresso ou anel completo, em laranja
  ctx.strokeStyle = ORANGE;
  if (state.ring === 'full') {
    ctx.beginPath();
    ctx.arc(64, 64, RING_R, 0, Math.PI * 2);
    ctx.stroke();
  } else if (state.ring === 'progress' && state.progress > 0) {
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(64, 64, RING_R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * state.progress);
    ctx.stroke();
  }

  // centro do disco
  ctx.fillStyle = LAVENDER;
  ctx.beginPath();
  ctx.arc(64, 64, 17, 0, Math.PI * 2);
  ctx.fill();

  // ponto de estado: abre um recorte transparente em volta para destacar em qualquer fundo
  if (state.dot) {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(DOT_AT.x, DOT_AT.y, DOT_AT.gap, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = state.dot;
    ctx.beginPath();
    ctx.arc(DOT_AT.x, DOT_AT.y, DOT_AT.r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/** ImageData do ícone da barra (transparente). */
export function drawToolbarIcon(size, state) {
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d');
  paintToolbarIcon(ctx, size, state);
  return ctx.getImageData(0, 0, size, size);
}
