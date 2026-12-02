// Criptografia das sessões do Bluesky guardadas no banco: AES-256-GCM.
// O "aad" (dado autenticado) amarra o texto cifrado à linha dele: copiar o valor de uma
// pessoa para a linha de outra faz a decifragem falhar.

const toB64Url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64Url = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** @param {string} base64Key chave de 32 bytes em base64 padrão */
export async function createCipher(base64Key) {
  let raw;
  try {
    raw = Uint8Array.from(atob(base64Key), (c) => c.charCodeAt(0));
  } catch {
    throw new Error('chave de criptografia inválida');
  }
  if (raw.length !== 32) throw new Error('a chave de criptografia precisa ter 32 bytes');

  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  return {
    async encrypt(plaintext, aad) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const cipher = new Uint8Array(
        await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(aad) }, key, encoder.encode(plaintext)),
      );
      return `v1.${toB64Url(iv)}.${toB64Url(cipher)}`;
    },

    async decrypt(blob, aad) {
      const [version, iv, cipher] = String(blob).split('.');
      if (version !== 'v1' || !iv || !cipher) throw new Error('formato inválido');
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromB64Url(iv), additionalData: encoder.encode(aad) },
        key,
        fromB64Url(cipher),
      );
      return decoder.decode(plain);
    },
  };
}
