# scrobble-this

Registra as músicas que você ouve no **YouTube Music** (como o Last.fm) e, uma vez por semana, publica no **Bluesky** uma montagem com os artistas mais ouvidos.

![Exemplo da montagem semanal](docs/montagem-exemplo.jpg)

*Exemplo com capas sintéticas. O artista nº 1 ganha o bloco grande, os demais ficam ao redor.*

> **Status: em desenvolvimento.** Funcionam a captura, o envio para o banco, o login com Bluesky (só identidade) e o painel, onde a pessoa gera o token, liga o post semanal e pode apagar os próprios dados. Falta a revisão jurídica da política de privacidade antes de divulgar o projeto.

## Como funciona

```
YouTube Music ──► Extensão Chrome ──► API (Supabase Edge Function) ──► Postgres (Supabase)
  (aba aberta)     captura e conta        valida e grava                    scrobbles
                   o tempo ouvido
                                                   │
        GitHub Actions (1x por semana) ◄───────────┘
          resume a semana ► gera a imagem ► posta no Bluesky
```

- **Extensão:** lê a faixa tocando no player e só registra quando ela foi ouvida pela metade (ou por 4 minutos), a mesma regra do Last.fm. Se a API estiver fora, guarda numa fila local e reenvia depois.
- **API:** recebe o scrobble com um token pessoal. O banco guarda só o **hash** do token.
- **Post semanal:** soma os últimos 7 dias, agrupa por artista, gera uma imagem 1080 px (JPEG, abaixo de 1 MB) com texto alternativo e publica no Bluesky de cada pessoa que ligou o post no painel. Semanas com menos de 5 músicas são puladas. A permissão de postar (só criar posts e enviar imagens) é pedida no momento em que a pessoa liga o post, e a sessão do Bluesky fica criptografada no banco.

## Estrutura

| Pasta | O que tem |
|---|---|
| `packages/extension` | Extensão Chrome (Manifest V3, JavaScript puro) |
| `packages/collage` | Gerador da montagem (`sharp`) |
| `packages/weekly` | Resumo semanal e publicação no Bluesky |
| `packages/shared` | Testes das regras compartilhadas |
| `supabase/functions` | API (Edge Function) e a validação de scrobbles |
| `supabase/schema.sql` | Tabelas do banco |
| `.github/workflows` | Rotina semanal |

## Começando

Requisitos: Node 22+, uma conta no Supabase e uma no GitHub.

```bash
npm install
npm test
```

1. **Backend:** siga o [SETUP.md](SETUP.md) para criar as tabelas, publicar a função e gerar o seu token.
2. **Extensão:** em `chrome://extensions`, ative o *Modo do desenvolvedor*, clique em *Carregar sem compactação* e escolha `packages/extension`. Depois, em *Configurações* da extensão, informe a URL da API e o token.
3. **Ver a montagem de exemplo:** `npm run sample` grava em `out/`.

## Post semanal no Bluesky

Para uma pessoa só, na sua máquina, o script **não publica sozinho**: sem a opção `--publish`, só gera um rascunho em `out/`. O job de domingo (`run-all.js`) cuida de todas as pessoas que ligaram o post; ele entrega o post pronto à função do Supabase, que é quem tem as sessões e publica.

```bash
# rascunho (não posta)
npm run draft -w @scrobbler/weekly

# publicar de verdade
npm run publish -w @scrobbler/weekly
```

Variáveis de ambiente (nunca no código):

| Variável | Uso |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | ler os scrobbles |
| `SCROBBLER_USER` | apelido do usuário na tabela `users` |
| `BSKY_HANDLE`, `BSKY_APP_PASSWORD` | só para publicar; use uma **senha de app**, nunca a senha da conta |
| `MIN_TRACKS` | mínimo de músicas na semana (padrão 5) |

**No GitHub Actions** (`weekly-post.yml`): cadastre as chaves acima em *Settings → Secrets and variables → Actions* (`SCROBBLER_USER` como *variable*, as demais como *secrets*). Aos domingos, às 20h de Brasília, o workflow gera o rascunho. Ele só publica se a variável `PUBLISH_WEEKLY` for `true`, ou se você disparar à mão com "publish" marcado.

## Privacidade e segurança

- O repositório é público: **nenhuma chave ou token** pode entrar no código. O `.gitignore` já exclui `.env` e `out/`.
- O token da extensão fica só no navegador, e o banco guarda apenas o hash dele.
- O log do Actions é público, por isso o modo `--quiet` do workflow não imprime artistas nem sobe a imagem.
- O histórico de escuta é dado pessoal. Antes de outras pessoas usarem, o projeto precisa de política de privacidade e de um botão para apagar os dados.

## Limitações

- O YouTube Music **não tem API oficial** para histórico. A extensão lê a página do player e pode quebrar se o Google mudar o site.
- Só captura o que toca no **navegador desktop** (Chrome).
- Licença: a definir.
