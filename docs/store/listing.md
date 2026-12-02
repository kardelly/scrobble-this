# Chrome Web Store: textos para colar

Pacote: `node scripts/pack-extension.js` gera `out/scrobble-this-<versão>.zip`. A cada envio novo,
aumente a `version` em `packages/extension/manifest.json`.

Antes de enviar, recomendo publicar como **Não listada** (só quem tem o link instala): a política
de privacidade ainda é preliminar. Quando ela for revisada, troque para **Pública**.

---

## Aba "Store listing"

**Nome** (vem do manifest): scrobble this

**Resumo** (vem do manifest, 102 de 132 caracteres):
Registra o que você ouve no YouTube Music e, se você quiser, publica um resumo semanal no seu Bluesky.

**Descrição detalhada:**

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

Projeto independente e de código aberto, sem vínculo com YouTube, Google ou Bluesky.
Código: https://github.com/kardelly/scrobble-this
```

**Categoria:** Estilo de vida › Entretenimento
**Idioma:** Português (Brasil)

**Imagens** (em `docs/store/`):
- Ícone da loja: `packages/extension/icons/icon-128.png`
- Capturas de tela, 1280×800: `screenshot-1-popup.png`, `screenshot-2-painel.png`, `screenshot-3-post.png`
- Imagem promocional pequena, 440×280: `promo-440x280.png`

**Site oficial:** https://kardelly.github.io/scrobble-this/
**URL de suporte:** https://github.com/kardelly/scrobble-this/issues

---

## Aba "Privacy"

**Propósito único:**

```
Registrar as músicas que a pessoa ouve no YouTube Music e enviá-las ao histórico dela no serviço scrobble this, de onde ela pode publicar um resumo semanal no próprio Bluesky.
```

**Justificativa das permissões:**

| Permissão | Justificativa (colar) |
|---|---|
| `storage` | Guarda no navegador o token de conexão da pessoa, a fila de músicas ainda não enviadas (quando a conexão cai) e o estado mostrado no popup. |
| `alarms` | Reenvia a cada minuto as músicas que ficaram na fila quando a API estava fora do ar, e atualiza o ícone quando a aba do YouTube Music é fechada. |
| Host `https://music.youtube.com/*` | Ler, na página do player, o título, o artista, o álbum, a capa e o tempo ouvido da música que está tocando. É o único site de onde a extensão lê dados. |
| Host `https://hakkzimswrcgyieptykr.supabase.co/*` | Enviar cada música registrada à API do próprio serviço, que guarda o histórico da pessoa. |
| Script em `https://kardelly.github.io/scrobble-this/painel.html` | Receber o token quando a pessoa clica em "Conectar extensão" no painel do próprio serviço, para ela não precisar copiar e colar. O script só aceita mensagens da própria página do painel. |

**Código remoto:** Não, não uso código remoto. (Todo o código está no pacote.)

**Uso de dados**, marque:
- **Atividade do usuário**: as músicas ouvidas no YouTube Music e o horário.
- **Conteúdo do site**: título, artista, álbum e capa lidos da página do player.
- **Informações de autenticação**: o token de conexão com o próprio serviço, guardado só no navegador e enviado só à API do projeto.

E marque as três declarações: não vendo dados a terceiros; não uso nem transfiro dados para fins não relacionados ao propósito único; não uso nem transfiro dados para avaliar crédito ou conceder empréstimos.

**Política de privacidade:** https://kardelly.github.io/scrobble-this/privacidade.html

---

## Instruções para a revisão (campo "Test instructions")

```
1. Instale a extensão e abra https://music.youtube.com. Toque qualquer música: o popup mostra a faixa, a capa e a barra de progresso; o ícone mostra o anel enchendo. Isso funciona sem login.
2. Sem conectar, as músicas registradas ficam na fila (o popup mostra "Na fila: N" e o ícone um ponto azul/vermelho).
3. Para enviar ao serviço: clique em "Conectar" no popup, entre no painel com uma conta do Bluesky (o login pede só identidade) e clique em "Conectar extensão". A fila é enviada na hora.
4. O post semanal é opcional e fica no painel do site, fora da extensão.
```

Observações para você (não colar):
- Não ponha senha nem token nas instruções. Se a revisão pedir uma conta, crie uma conta de teste no Bluesky só para isso.
- A loja exibe "Ler e alterar seus dados em music.youtube.com e kardelly.github.io". É esperado: o segundo é o script do painel.
- Algumas opções (como "Não listada") e a declaração de "trader" (União Europeia) aparecem na aba de distribuição. Confira lá na hora de enviar.
