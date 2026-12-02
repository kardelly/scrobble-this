// Durante o login o servidor busca endereços que vêm da conta de quem está entrando
// (servidor da conta, metadados). Sem cuidado, isso vira SSRF: alguém aponta para um
// endereço interno. Este filtro só deixa passar HTTPS público, na porta padrão, sem
// seguir redirecionamentos.
//
// Limite conhecido: não resolve DNS, então um nome público que aponte para um IP
// privado (DNS rebinding) não é barrado aqui. As Edge Functions rodam isoladas, o que
// reduz o risco, mas ele não é zero.

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home.arpa', '.intranet'];

export function isSafeUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.port && url.port !== '443') return false;
  if (url.username || url.password) return false;

  const host = url.hostname.toLowerCase();
  if (!host.includes('.')) return false; // localhost, nomes internos sem domínio
  if (host.startsWith('[') || host.includes(':')) return false; // IPv6 literal
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false; // IPv4 literal
  if (/^0x[0-9a-f]+$/i.test(host.split('.').pop() ?? '')) return false; // IPv4 em hex
  if (BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) return false;
  return true;
}

export function createGuardedFetch(fetchImpl = fetch) {
  return async function guardedFetch(input, init) {
    const target = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!isSafeUrl(target)) throw new Error('requisição bloqueada');

    const res = await fetchImpl(input, { ...init, redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) throw new Error('redirecionamento bloqueado');
    return res;
  };
}
