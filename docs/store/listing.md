# Chrome Web Store: textos para colar (em inglês)

Pacote: `node scripts/pack-extension.js` gera `out/scrobble-this-<versão>.zip`. A cada envio novo,
aumente a `version` em `packages/extension/manifest.json`.

Antes de enviar, recomendo publicar como **Não listada** (Unlisted): só quem tem o link instala.
A política de privacidade ainda é preliminar. Quando ela for revisada, troque para **Pública**.

Idioma principal do anúncio: **English**. A extensão já vem em inglês e português (`_locales`), então a loja deixa
cadastrar o anúncio também em **Português (Brasil)**: os textos estão no fim deste arquivo.
Os textos dentro dos blocos são para colar como estão.

---

## Aba "Store listing"

**Name** (vem do manifest): scrobble this

**Summary** (vem do `description` do manifest, 109 de 132 caracteres):
Scrobble what you play on YouTube Music and, if you want, post a weekly recap of your top artists to Bluesky.

**Description:**

```
scrobble this records the songs you play on YouTube Music, the way Last.fm does, and builds a recap of your week.

How it works
• Listen as usual. The extension follows the YouTube Music player and only counts what you actually heard: half of the track, or four minutes.
• Connect in one click. Sign in to the web panel with your Bluesky account and click "Connect extension". Nothing to copy or configure.
• A weekly post, if you want it. Every Sunday at 8 PM (Brasília time), we post to your Bluesky an image with your most-played artists, the top one highlighted. Turn it on or off in the panel.

The icon tells you what's going on
The orange ring fills while a song plays and closes when it is recorded. A colored dot tells you when the extension needs attention or is offline; songs are kept and sent once the connection is back.

Privacy
• We only store artist, track, album, cover art, duration and when you listened.
• We read nothing outside YouTube Music and never store your browsing history.
• Signing in with Bluesky only confirms who you are. Permission to post is requested only if you turn on the weekly post, and it is limited to creating posts and uploading images.
• You can delete everything from the panel at any time.

An independent, open-source project, not affiliated with YouTube, Google or Bluesky.
The extension and the web panel are available in English and Portuguese (Brazil). The weekly post is currently written in Portuguese.
Source code: https://github.com/kardelly/scrobble-this
```

**Category:** Lifestyle › Entertainment
**Language:** English

**Images** (em `docs/store/`):
- Store icon: `packages/extension/icons/icon-128.png`
- Screenshots, 1280×800: `screenshot-1-popup.png`, `screenshot-2-painel.png`, `screenshot-3-post.png`
  (em inglês; o post da captura 3 aparece em português porque é assim que ele sai hoje)
- Small promo tile, 440×280: `promo-440x280.png` (em inglês)

**Official URL:** https://kardelly.github.io/scrobble-this/
**Support URL:** https://github.com/kardelly/scrobble-this/issues

---

## Aba "Privacy"

**Single purpose:**

```
Record the songs the user plays on YouTube Music and send them to their listening history in the scrobble this service, from which they can optionally post a weekly recap to their own Bluesky account.
```

**Permission justifications:**

| Permissão | Justification (colar) |
|---|---|
| `storage` | Stores, in the browser only, the user's connection token, the queue of songs not yet sent (when the connection is down) and the state shown in the popup. |
| `alarms` | Retries the queued songs every minute while the API is unreachable, and updates the toolbar icon after the YouTube Music tab is closed. |
| Host `https://music.youtube.com/*` | Reads, from the player page, the title, artist, album, cover art and listened time of the song that is playing. This is the only site the extension reads data from. |
| Host `https://hakkzimswrcgyieptykr.supabase.co/*` | Sends each recorded song to the service's own API, which keeps the user's listening history. |
| Content script on `https://kardelly.github.io/scrobble-this/painel.html` | Receives the connection token when the user clicks "Connect extension" in the service's own web panel, so they don't have to copy and paste it. The script only accepts messages from the panel page itself. |

**Remote code:** No, I am not using remote code. (All code ships in the package.)

**Data usage**, marque:
- **User activity**: the songs played on YouTube Music and when.
- **Website content**: title, artist, album and cover art read from the player page.
- **Authentication information**: the connection token for the service itself, stored only in the browser and sent only to the project's API.

E marque as três declarações: não vendo dados a terceiros; não uso nem transfiro dados para fins não relacionados ao propósito único; não uso nem transfiro dados para avaliar crédito ou conceder empréstimos.

**Privacy policy URL:** https://kardelly.github.io/scrobble-this/privacidade.html
(a política está em português; se a revisão pedir, faço uma versão em inglês)

---

## Instruções para a revisão (campo "Test instructions")

```
1. Install the extension and open https://music.youtube.com. Play any song: the popup shows the track, cover art and a progress bar, and the toolbar icon shows an orange ring filling up. This works without signing in.
2. Without connecting, recorded songs are kept in a local queue (the popup shows "In queue: N" and the icon shows a colored dot).
3. To send songs to the service: click "Connect" in the popup, sign in to the web panel with any Bluesky account (sign-in only requests identity) and click "Connect extension". The queue is sent immediately.
4. The weekly post is optional and lives in the web panel, outside the extension.
The interface follows the browser language (English or Portuguese).
```

Observações para você (não colar):
- Não ponha senha nem token nas instruções. Se a revisão pedir uma conta, crie uma conta de teste no Bluesky só para isso.
- A loja exibe "Read and change your data on music.youtube.com and kardelly.github.io". É esperado: o segundo é o script do painel.
- A declaração de "trader" (União Europeia) e a visibilidade (Unlisted) ficam na aba de distribuição. Confira lá na hora de enviar.

---

## Anúncio em Português (Brasil), segundo idioma

**Nome:** scrobble this
**Resumo** (vem de `_locales/pt_BR`): Registra o que você ouve no YouTube Music e, se você quiser, publica um resumo semanal no seu Bluesky.

**Descrição:**

```
O scrobble this registra as músicas que você ouve no YouTube Music, como o Last.fm faz, e monta um resumo da sua semana.

Como funciona
• Ouça como sempre. A extensão acompanha o player do YouTube Music e só registra o que você ouviu de verdade: metade da faixa, ou quatro minutos.
• Conecte em um clique. Entre no painel do site com a sua conta do Bluesky e clique em "Conectar extensão". Nada para copiar ou configurar.
• Post semanal, se você quiser. Todo domingo, às 20h de Brasília, publicamos no seu Bluesky uma imagem com os seus artistas mais ouvidos, o número 1 em destaque. Você liga e desliga no painel.

O ícone mostra o que está acontecendo
O anel laranja enche enquanto a música toca e fica completo quando ela é registrada. Um ponto colorido avisa quando a extensão precisa de atenção ou está sem conexão; as músicas ficam guardadas e são enviadas quando a conexão voltar.

Privacidade
• Guardamos só artista, faixa, álbum, capa, duração e o horário em que você ouviu.
• Não lemos nada fora do YouTube Music e não guardamos o seu histórico de navegação.
• O login com o Bluesky pede só para confirmar quem você é. A permissão de postar só é pedida se você ligar o post semanal, e se limita a criar posts e enviar imagens.
• Você apaga tudo pelo painel, quando quiser.

A extensão e o painel estão em português e em inglês.
Projeto independente e de código aberto, sem vínculo com YouTube, Google ou Bluesky.
Código: https://github.com/kardelly/scrobble-this
```

Para o anúncio em português, as capturas podem ser as mesmas (em inglês) ou você pode me pedir versões em português.
