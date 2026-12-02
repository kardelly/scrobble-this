const MAX_GRAPHEMES = 300; // limite de texto de um post do Bluesky
const MAX_NAME = 40;

const segmenter = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });
export const countGraphemes = (text) => [...segmenter.segment(text)].length;

const clip = (name) => (name.length > MAX_NAME ? `${name.slice(0, MAX_NAME - 1).trimEnd()}…` : name);

/**
 * Texto curto do post. Se passar de 300 caracteres, tira artistas do topo-3
 * (do fim para o começo) até caber; o resumo e o link nunca saem.
 */
const TITLES = { pt: 'Minha semana no YouTube Music 🎧', en: 'My week on YouTube Music 🎧' };

// Assinatura de todo post: a função que publica transforma a menção em link para o perfil.
export const SIGNATURE = 'via @scrobblethis.bsky.social';

export function buildPostText({ summary, artists, profileUrl, lang = 'pt' }) {
  const top = artists.slice(0, 3).map((a, i) => `${i + 1}. ${clip(a.name)} (${a.plays})`);

  for (let n = top.length; n >= 0; n--) {
    const lines = [TITLES[lang] ?? TITLES.pt, ...top.slice(0, n), summary];
    if (profileUrl) lines.push(profileUrl);
    lines.push(SIGNATURE);
    const text = lines.join('\n');
    if (countGraphemes(text) <= MAX_GRAPHEMES) return text;
  }
  throw new Error('resumo e link não cabem em 300 caracteres');
}
