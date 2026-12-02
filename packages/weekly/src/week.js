const DAY_MS = 86_400_000;

/** Janela de 7 dias terminando agora. */
export function weekWindow(now = new Date()) {
  return { since: new Date(now.getTime() - 7 * DAY_MS), until: now };
}

/**
 * Rótulo de 7 dias corridos terminando em `end`.
 * pt: "24 a 30 nov" ou "28 nov a 4 dez"; en: "Nov 24 to 30" ou "Nov 28 to Dec 4".
 */
export function formatRange(end, timeZone = 'America/Sao_Paulo', lang = 'pt') {
  const start = new Date(end.getTime() - 6 * DAY_MS);
  const fmt = new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'pt-BR', { day: 'numeric', month: 'short', timeZone });
  const parts = (d) => {
    const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
    return { day: p.day, month: p.month.replace(/\.$/, '') };
  };
  const a = parts(start);
  const b = parts(end);
  if (lang === 'en') return a.month === b.month ? `${a.month} ${a.day} to ${b.day}` : `${a.month} ${a.day} to ${b.month} ${b.day}`;
  return a.month === b.month ? `${a.day} a ${b.day} ${b.month}` : `${a.day} ${a.month} a ${b.day} ${b.month}`;
}
