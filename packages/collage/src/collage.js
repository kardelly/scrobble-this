import sharp from 'sharp';

const SIZE = 1080;
const MARGIN = 32;
const GAP = 12;
const HEADER_H = 88;
const FOOTER_H = 72;
const COLS = 4;
const CELL = (SIZE - 2 * MARGIN - (COLS - 1) * GAP) / COLS;
const MAX_BYTES = 900_000; // limite do Bluesky é ~1 MB por imagem

// col, row, colSpan, rowSpan — o nº 1 ocupa 2x2.
const SLOTS = [
  [0, 0, 2, 2],
  [2, 0, 1, 1],
  [3, 0, 1, 1],
  [2, 1, 1, 1],
  [3, 1, 1, 1],
  [0, 2, 1, 1],
  [1, 2, 1, 1],
  [2, 2, 1, 1],
  [3, 2, 1, 1],
];

const FALLBACK_COLORS = ['#7a3fb5', '#d4537e', '#1d9e75', '#d85a30', '#378add', '#639922', '#ba7517', '#534ab7', '#5f5e5a'];

const playsLabel = (n) => `${n} ${n === 1 ? 'play' : 'plays'}`;

// Textos da montagem em cada idioma do post ('pt' é o padrão).
const LABELS = {
  pt: { title: 'Minha semana em música', alt: (range, list) => `Montagem dos artistas mais ouvidos (${range}): ${list}.` },
  en: { title: 'My week in music', alt: (range, list) => `Collage of the most-played artists (${range}): ${list}.` },
};
const labelsFor = (lang) => LABELS[lang] ?? LABELS.pt;

const esc = (s) =>
  String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);

function truncate(text, maxChars) {
  return text.length > maxChars ? `${text.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…` : text;
}

function initials(name) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

async function loadCover(artist, w, h) {
  const src = artist.cover;
  if (!src) return null;
  try {
    let input = src;
    if (typeof src === 'string') {
      if (!src.startsWith('https://')) return null;
      const res = await fetch(src, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return null;
      input = Buffer.from(await res.arrayBuffer());
    }
    const buf = await sharp(input).resize(w, h, { fit: 'cover' }).jpeg({ quality: 85 }).toBuffer();
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } catch {
    return null; // capa quebrada vira bloco colorido; nunca derruba a montagem
  }
}

/** Texto alternativo com o ranking completo, para acessibilidade no Bluesky. */
export function buildAltText(artists, rangeLabel, lang = 'pt') {
  const list = artists.map((a, i) => `${i + 1}. ${a.name}, ${playsLabel(a.plays)}`).join('; ');
  return labelsFor(lang).alt(rangeLabel, list);
}

/**
 * @param {object} opts
 * @param {{name: string, plays: number, cover?: string|Buffer}[]} opts.artists já ordenados, do mais tocado ao menos
 * @param {string} opts.rangeLabel ex.: "24 a 30 nov"
 * @param {string} opts.summary ex.: "142 músicas · 9h12 de escuta"
 * @param {string} [opts.footerRight] ex.: "nomedoapp.com/usuario"
 * @returns {Promise<{image: Buffer, mimeType: 'image/jpeg', alt: string}>}
 */
export async function renderCollage({ artists, rangeLabel, summary, footerRight = '', lang = 'pt' }) {
  const labels = labelsFor(lang);
  const list = artists.slice(0, SLOTS.length);
  if (list.length === 0) throw new Error('renderCollage precisa de ao menos 1 artista');

  const rows = list.length <= 5 ? 2 : 3;
  const gridH = rows * CELL + (rows - 1) * GAP;
  const height = HEADER_H + gridH + FOOTER_H + MARGIN / 2;

  const tiles = await Promise.all(
    list.map(async (artist, i) => {
      const [col, row, cs, rs] = SLOTS[i];
      const x = MARGIN + col * (CELL + GAP);
      const y = HEADER_H + row * (CELL + GAP);
      const w = cs * CELL + (cs - 1) * GAP;
      const h = rs * CELL + (rs - 1) * GAP;
      const cover = await loadCover(artist, Math.round(w), Math.round(h));
      return { artist, i, x, y, w, h, cover, big: i === 0 };
    }),
  );

  const svgTiles = tiles
    .map(({ artist, i, x, y, w, h, cover, big }) => {
      const nameSize = big ? 40 : 22;
      const maxChars = Math.floor((w - 32) / (nameSize * 0.55));
      const color = FALLBACK_COLORS[i % FALLBACK_COLORS.length];
      const body = cover
        ? `<image href="${cover}" x="${x}" y="${y}" width="${w}" height="${h}" clip-path="url(#c${i})"/>`
        : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${color}"/>
           <text x="${x + w / 2}" y="${y + h / 2}" text-anchor="middle" dominant-baseline="central" font-size="${big ? 120 : 56}" fill="#ffffff" fill-opacity="0.85" font-family="sans-serif" font-weight="700">${esc(initials(artist.name))}</text>`;
      const badgeR = big ? 26 : 18;
      return `
        <clipPath id="c${i}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14"/></clipPath>
        ${body}
        <rect x="${x}" y="${y + h * 0.5}" width="${w}" height="${h * 0.5}" rx="14" fill="url(#shade)"/>
        <circle cx="${x + 16 + badgeR}" cy="${y + 16 + badgeR}" r="${badgeR}" fill="#ffffff"/>
        <text x="${x + 16 + badgeR}" y="${y + 16 + badgeR}" text-anchor="middle" dominant-baseline="central" font-size="${big ? 28 : 20}" font-weight="700" font-family="sans-serif" fill="#16141f">${i + 1}</text>
        <text x="${x + 16}" y="${y + h - (big ? 52 : 38)}" font-size="${nameSize}" font-weight="700" font-family="sans-serif" fill="#ffffff">${esc(truncate(artist.name, maxChars))}</text>
        <text x="${x + 16}" y="${y + h - (big ? 18 : 14)}" font-size="${big ? 26 : 18}" font-family="sans-serif" fill="#e8e6f0">${playsLabel(artist.plays)}</text>`;
    })
    .join('');

  const footerY = HEADER_H + gridH + 44;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${height}" viewBox="0 0 ${SIZE} ${height}">
    <defs>
      <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#000000" stop-opacity="0"/>
        <stop offset="1" stop-color="#000000" stop-opacity="0.78"/>
      </linearGradient>
    </defs>
    <rect width="${SIZE}" height="${height}" fill="#16141f"/>
    <text x="${MARGIN}" y="58" font-size="36" font-weight="700" font-family="sans-serif" fill="#ffffff">${esc(labels.title)}</text>
    <text x="${SIZE - MARGIN}" y="58" text-anchor="end" font-size="26" font-family="sans-serif" fill="#b8b4c8">${esc(rangeLabel)}</text>
    ${svgTiles}
    <text x="${MARGIN}" y="${footerY}" font-size="26" font-family="sans-serif" fill="#b8b4c8">${esc(summary)}</text>
    <text x="${SIZE - MARGIN}" y="${footerY}" text-anchor="end" font-size="26" font-family="sans-serif" fill="#b8b4c8">${esc(footerRight)}</text>
  </svg>`;

  // Reduz a qualidade se passar do limite do Bluesky.
  let image;
  for (const quality of [85, 75, 65, 50]) {
    image = await sharp(Buffer.from(svg)).jpeg({ quality, mozjpeg: true }).toBuffer();
    if (image.length <= MAX_BYTES) break;
  }
  if (image.length > MAX_BYTES) throw new Error(`imagem de ${image.length} bytes excede o limite`);

  return { image, mimeType: 'image/jpeg', width: SIZE, height, alt: buildAltText(list, rangeLabel, lang) };
}
