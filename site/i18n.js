// Idiomas do site: inglês (padrão) e português.
// Escolha: o que a pessoa escolheu no botão EN/PT; se não escolheu, o idioma do navegador.
//   data-i18n="chave"            -> textContent
//   data-i18n-html="chave"       -> innerHTML (só textos deste arquivo, com <a>, <em>, <code>)
//   data-i18n-attr="alt:chave"   -> atributos (vários separados por ;)
//   data-lang="en|pt"            -> blocos longos (a política): mostra só o do idioma atual
//   data-auth-link="chave"       -> texto alternativo para quem já entrou no painel
//   data-lang-switch             -> botão EN/PT
//   <meta name="i18n-title" content="chave"> -> título da página
(() => {
  const REPO = 'https://github.com/kardelly/scrobble-this';
  const STORE = 'https://chromewebstore.google.com/detail/scrobble-this/glkfedgppoabeakloedmemadfdlckpkc';
  const POST = 'https://bsky.app/profile/kardelly.bsky.social/post/3n3oxck2glt2o';

  const STRINGS = {
    en: {
      // comum
      skip: 'Skip to content',
      mark_label: 'scrobble this, home',
      nav_how: 'How it works',
      nav_privacy: 'Privacy',
      nav_home: 'Home',
      nav_signin: 'Sign in',
      nav_my_panel: 'My panel',
      lang_switch_label: 'Mudar para português',
      footer_disclaimer: 'An independent project, not affiliated with YouTube, Google, Bluesky or Teal.fm. Those names belong to their owners.',

      // landing
      title_home: 'scrobble this: your week in music, on your Bluesky',
      pill: 'Free and open source',
      hero_title: 'Your week in music, on your feed.',
      hero_lead: 'Scrobbles what you play on YouTube Music and, every Sunday, posts to Bluesky a collage of your most-played artists.',
      cta_install: 'Add to Chrome',
      cta_code: 'Code on GitHub',
      hero_img_alt: 'A collage of the five most-played artists of the week, November 26 to December 2. Sabotage, with 3 plays, takes the large tile on the left. Next to it are Queens of the Stone Age, Yaadcore & Spirit Revolution, The Interrupters and The Rolling Stones, with 1 play each.',
      hero_caption: `My week, <a href="${POST}">as it appeared on Bluesky</a>. Covers belong to their owners.`,
      how_title: 'How it works',
      step1_title: 'Listen as usual',
      step1_body: 'The extension follows the YouTube Music player and only scrobbles what you actually heard: half of the track, or four minutes.',
      step2_title: 'Every song becomes a record',
      step2_body: 'Artist, track, album, cover art and time. Nothing else.',
      step3_title: 'Sunday, a post',
      demo_label: 'The extension popup while a song plays: connected, progress bar a little past halfway, scrobbles in 1:08, 17 songs today.',
      demo_connected: 'Connected',
      demo_eta: 'Scrobbles in 1:08',
      demo_today: 'Today: 17',
      demo_open_panel: 'Open panel',
      demo_caption: 'The orange ring fills while the song plays. When it counts, it goes to your history.',
      step3_body: 'At 8 PM Brasília time, scrobble this adds up your week and posts to your Bluesky an image with your most-played artists, the top one highlighted. Fewer than 5 songs that week? It doesn’t post. You turn the post on in the panel and off whenever you like.',
      step4_title: 'Also on Teal.fm, if you want',
      step4_body: 'Turn on “Send to Teal.fm” in the panel and every song is also saved to your Bluesky account as a Teal play, about every 15 minutes. It shows up on teal.fm and in any app that reads that format.',
      sample_title: 'Every song, in your history',
      sample_lead: 'Everything the extension scrobbles shows up in your panel, newest first, grouped by day.',
      sample_cta: 'Sign in to see yours',
      sample_cta_in: 'See yours in the panel',
      sample_caption: 'Songs from the creator’s own history.',
      sample_t1: '8:44 AM',
      sample_t2: '8:40 AM',
      sample_t3: '4:08 PM',
      sample_t4: '3:35 PM',
      sample_t5: '3:10 PM',
      privacy_title: 'What we keep',
      privacy_keep: 'We keep',
      keep1: 'Artist, track, album, cover art, duration and when you listened.',
      keep2: 'Your Bluesky identifier, to post in the right place.',
      keep3: 'Only a cryptographic digest of your token. The token itself stays in your browser.',
      privacy_never: 'We never keep',
      never1: 'Your Bluesky account password.',
      never2: 'What you listen to outside YouTube Music.',
      never3: 'Your browsing history.',
      privacy_more: 'Read the full privacy policy',
      install_title: 'Install in two minutes',
      install1: `Add scrobble this to Chrome from the <a href="${STORE}">Chrome Web Store</a>.`,
      install2: 'Sign in to the panel with your Bluesky account and click “Connect extension”.',
      install3: 'Want the Sunday post? Turn on the weekly post in the panel too.',
      install4: 'Use Teal.fm? Turn on “Send to Teal.fm” and your songs go there as well.',
      install_note: `Signing in only asks Bluesky to confirm who you are. Prefer to read the code first? It’s all on <a href="${REPO}">GitHub</a>, under the MIT license.`,
      cta_signin: 'Sign in with Bluesky',
      cta_open_panel: 'Open my panel',

      // política
      title_privacy: 'Privacy policy · scrobble this',

      // painel
      title_panel: 'Panel · scrobble this',
      loading: 'Loading…',
      loading_label: 'Loading',
      login_title: 'Sign in',
      login_lead: 'Use your Bluesky account to see your history and connect the extension.',
      handle_label: 'Your Bluesky handle',
      handle_placeholder: 'you',
      handle_hint: 'Just your name is enough. Using your own domain? Type it in full.',
      login_button: 'Sign in with Bluesky',
      login_loading: 'Opening Bluesky…',
      login_note: 'Bluesky will only ask to confirm who you are. We get no access to post or read anything from your account.',
      hello: 'Hi,',
      stats_one: '{n} song scrobbled.',
      stats_many: '{n} songs scrobbled.',
      stats_last: ' The last one was on {date}.',
      history_title: 'Recently played',
      history_empty: 'Nothing here yet. Play something on YouTube Music with the extension connected.',
      history_more: 'Show more',
      history_today: 'Today',
      history_yesterday: 'Yesterday',
      history_error: 'I couldn’t load your history. Please try again.',
      ext_title: 'Extension',
      connect_ext: 'Connect extension',
      reconnect_ext: 'Connect again',
      make_token: 'Generate token',
      make_new_token: 'Generate new token',
      make_token_manual: 'Generate a token to paste by hand',
      ext_desc: 'Scrobbles what you play on YouTube Music. Connect it once in each browser.',
      ext_state_connected: 'Connected in this browser',
      ext_state_ready: 'Installed, not connected yet',
      ext_state_absent: 'Not found in this browser',
      ext_present_connected: 'Connecting again creates a new connection, and the previous one stops working.',
      ext_present: 'Connect it in one click, nothing to copy.',
      ext_absent_with_token: 'If it’s in another browser, generate a token and paste it into its settings. A new token invalidates the previous one.',
      ext_absent: 'Install the extension and come back here to connect it in one click, or generate a token to paste into its settings.',
      ext_connected: 'Extension connected. Go back to YouTube Music: your next songs already go to your account.',
      ext_failed: 'I couldn’t reach the extension. Copy the token below and paste it into its settings.',
      token_warn_strong: 'Copy it now.',
      token_warn: ' This token won’t be shown again.',
      token_label: 'Your token',
      copy: 'Copy',
      copied: 'Copied',
      copy_selected: 'Selected, press Ctrl+C',
      token_note: 'Paste it into the extension’s settings, together with the API URL: <code>https://hakkzimswrcgyieptykr.supabase.co/functions/v1/api</code>',
      weekly_title: 'Weekly post on Bluesky',
      weekly_desc: 'Every Sunday at 8 PM Brasília time, an image with your most-played artists goes to your Bluesky. It only asks Bluesky for two permissions: create posts and upload images.',
      weekly_state_on: 'On',
      weekly_state_off: 'Off',
      weekly_status_on: 'Next post on Sunday, if you listen to at least 5 songs that week.',
      weekly_status_off: 'Turning it on takes you to Bluesky to give permission.',
      weekly_reconnect: 'Reconnect',
      weekly_last: ' The last post was on {date}.',
      weekly_warn_reauth: 'The Bluesky permission expired or was removed. Reconnect so the post goes out again.',
      weekly_warn_failed: 'The last post didn’t go out. We’ll try again next Sunday.',
      weekly_turned_off: 'Weekly post turned off. The Bluesky permission was revoked.',
      weekly_turned_off_kept: 'Weekly post turned off. The Bluesky permission stays, because sending to Teal.fm still uses it.',
      teal_title: 'Send to Teal.fm',
      teal_desc: 'Every song scrobbled here is also saved to your Bluesky account in the Teal.fm format, so it shows up on teal.fm and in other apps that read it. It only asks Bluesky for one permission: create Teal plays. These records are public, like your posts.',
      teal_status_on: 'New songs go to Teal every 15 minutes or so.',
      teal_status_off: 'Turning it on takes you to Bluesky to give permission. Only songs from that moment on are sent.',
      teal_last: ' Last sent on {date}.',
      teal_warn_reauth: 'The Bluesky permission expired or was removed. Reconnect so songs go to Teal again.',
      teal_warn_failed: 'Some songs didn’t go through. We’ll keep trying.',
      teal_turned_off: 'Sending to Teal.fm turned off. Songs already sent stay in your Bluesky account.',
      post_lang_label: 'Post language',
      post_lang_saved: 'Saved. Your next post will be in {lang}.',
      account_title: 'Account',
      account_desc: 'Signing out keeps your history. Deleting removes everything here and revokes the permission on Bluesky.',
      logout: 'Sign out',
      ask_delete: 'Delete my data',
      confirm_title: 'Delete everything?',
      confirm_body: 'This deletes your listening history and your account here, and can’t be undone. Posts already on your Bluesky stay there.',
      cancel: 'Cancel',
      delete_all: 'Delete everything',
      deleted: 'Everything was deleted, and the permission to post on Bluesky was revoked. If the extension is still on, it will stop sending songs.',
      logged_out: 'You signed out.',
      err_handle_invalido: 'That doesn’t look like a valid handle. Type your name, like name, or your full domain.',
      err_login_cancelado: 'You cancelled the sign-in on Bluesky.',
      err_login_falhou: 'I couldn’t confirm your account. Please try again.',
      err_login_indisponivel: 'Sign-in is unavailable right now. Try again in a few minutes.',
      err_erro_interno: 'Something went wrong on our side. Please try again.',
      err_sessao_expirada: 'Your session expired. Please sign in again.',
      err_post_cancelado: 'You cancelled on Bluesky. The weekly post stays off.',
      err_post_nao_autorizado: 'Bluesky didn’t grant both permissions (create posts and upload images), or a different account was authorized. The weekly post stays off.',
      err_post_falhou: 'I couldn’t finish the authorization on Bluesky. Please try again.',
      ok_post_ligado: 'Weekly post turned on. If you listen to at least 5 songs this week, the next post goes out on Sunday.',
      err_teal_cancelado: 'You cancelled on Bluesky. Sending to Teal.fm stays off.',
      err_teal_nao_autorizado: 'Bluesky didn’t grant the permission to create Teal plays, or a different account was authorized. Sending to Teal.fm stays off.',
      err_teal_falhou: 'I couldn’t finish the authorization on Bluesky. Please try again.',
      ok_teal_ligado: 'Sending to Teal.fm turned on. Songs from now on go to your Bluesky account.',
    },

    pt: {
      skip: 'Pular para o conteúdo',
      mark_label: 'scrobble this, página inicial',
      nav_how: 'Como funciona',
      nav_privacy: 'Privacidade',
      nav_home: 'Início',
      nav_signin: 'Entrar',
      nav_my_panel: 'Meu painel',
      lang_switch_label: 'Switch to English',
      footer_disclaimer: 'Projeto independente, sem vínculo com YouTube, Google, Bluesky ou Teal.fm. Esses nomes pertencem aos seus donos.',

      title_home: 'scrobble this: sua semana em música, no seu Bluesky',
      pill: 'Grátis e de código aberto',
      hero_title: 'Sua semana em música, no seu feed.',
      hero_lead: 'Registra o que você ouve no YouTube Music e, todo domingo, publica no Bluesky uma montagem dos seus artistas mais ouvidos.',
      cta_install: 'Adicionar ao Chrome',
      cta_code: 'Código no GitHub',
      hero_img_alt: 'Montagem dos cinco artistas mais ouvidos da semana, de 26 de novembro a 2 de dezembro. Sabotage, com 3 plays, ocupa o bloco grande à esquerda. Ao lado ficam Queens of the Stone Age, Yaadcore & Spirit Revolution, The Interrupters e The Rolling Stones, com 1 play cada.',
      hero_caption: `Minha semana, <a href="${POST}">como saiu no Bluesky</a>. As capas pertencem aos seus donos.`,
      how_title: 'Como funciona',
      step1_title: 'Ouça como sempre',
      step1_body: 'A extensão acompanha o player do YouTube Music e só registra o que você ouviu de verdade: metade da faixa, ou quatro minutos.',
      step2_title: 'Cada música vira um registro',
      step2_body: 'Artista, faixa, álbum, capa e horário. Nada além disso.',
      step3_title: 'Domingo, um post',
      demo_label: 'O popup da extensão enquanto uma música toca: conectada, barra de progresso pouco depois da metade, registra em 1:08, 17 músicas hoje.',
      demo_connected: 'Conectada',
      demo_eta: 'Registra em 1:08',
      demo_today: 'Hoje: 17',
      demo_open_panel: 'Abrir painel',
      demo_caption: 'O anel laranja enche enquanto a música toca. Quando conta, ela entra no seu histórico.',
      step3_body: 'Às 20h de Brasília, o scrobble this soma a semana e publica no seu Bluesky uma imagem com os artistas mais ouvidos, o número 1 em destaque. Menos de 5 músicas na semana? Ele não posta. Você liga o post no painel e desliga quando quiser.',
      step4_title: 'Também no Teal.fm, se quiser',
      step4_body: 'Ligue “Enviar ao Teal.fm” no painel e cada música também é gravada na sua conta do Bluesky como um registro do Teal, a cada 15 minutos mais ou menos. Ela aparece no teal.fm e em qualquer app que leia esse formato.',
      sample_title: 'Cada música no seu histórico',
      sample_lead: 'Tudo o que a extensão registra aparece no seu painel, da mais recente para a mais antiga, separado por dia.',
      sample_cta: 'Entre para ver o seu',
      sample_cta_in: 'Ver o seu no painel',
      sample_caption: 'Músicas do histórico de quem criou o projeto.',
      sample_t1: '08:44',
      sample_t2: '08:40',
      sample_t3: '16:08',
      sample_t4: '15:35',
      sample_t5: '15:10',
      privacy_title: 'O que fica guardado',
      privacy_keep: 'Guardamos',
      keep1: 'Artista, faixa, álbum, capa, duração e o horário em que você ouviu.',
      keep2: 'O seu identificador do Bluesky, para publicar no lugar certo.',
      keep3: 'Apenas o resumo criptográfico do seu token. O token em si fica só no seu navegador.',
      privacy_never: 'Nunca guardamos',
      never1: 'A senha da sua conta do Bluesky.',
      never2: 'O que você ouve fora do YouTube Music.',
      never3: 'Seu histórico de navegação.',
      privacy_more: 'Ler a política de privacidade completa',
      install_title: 'Instale em dois minutos',
      install1: `Adicione o scrobble this ao Chrome pela <a href="${STORE}">Chrome Web Store</a>.`,
      install2: 'Entre no painel com o seu Bluesky e clique em “Conectar extensão”.',
      install3: 'Quer o post de domingo? Ligue o post semanal no painel também.',
      install4: 'Usa o Teal.fm? Ligue “Enviar ao Teal.fm” e as suas músicas vão para lá também.',
      install_note: `O login pede só para o Bluesky confirmar quem você é. Prefere ler o código antes? Está tudo no <a href="${REPO}">GitHub</a>, sob a licença MIT.`,
      cta_signin: 'Entrar com Bluesky',
      cta_open_panel: 'Abrir meu painel',

      title_privacy: 'Política de privacidade · scrobble this',

      title_panel: 'Painel · scrobble this',
      loading: 'Carregando…',
      loading_label: 'Carregando',
      login_title: 'Entrar',
      login_lead: 'Use a sua conta do Bluesky para ver o seu histórico e conectar a extensão.',
      handle_label: 'Seu handle do Bluesky',
      handle_placeholder: 'voce',
      handle_hint: 'Basta o seu nome. Tem domínio próprio? Digite ele completo.',
      login_button: 'Entrar com Bluesky',
      login_loading: 'Abrindo o Bluesky…',
      login_note: 'O Bluesky vai pedir só para confirmar quem você é. Não temos acesso para postar nem para ler nada da sua conta.',
      hello: 'Olá,',
      stats_one: '{n} música registrada.',
      stats_many: '{n} músicas registradas.',
      stats_last: ' A última foi em {date}.',
      history_title: 'Tocadas recentemente',
      history_empty: 'Nada por aqui ainda. Toque algo no YouTube Music com a extensão conectada.',
      history_more: 'Mostrar mais',
      history_today: 'Hoje',
      history_yesterday: 'Ontem',
      history_error: 'Não consegui carregar o seu histórico. Tente de novo.',
      ext_title: 'Extensão',
      connect_ext: 'Conectar extensão',
      reconnect_ext: 'Conectar de novo',
      make_token: 'Gerar token',
      make_new_token: 'Gerar novo token',
      make_token_manual: 'Gerar token para colar à mão',
      ext_desc: 'Registra o que você ouve no YouTube Music. Conecte uma vez em cada navegador.',
      ext_state_connected: 'Conectada neste navegador',
      ext_state_ready: 'Instalada, ainda não conectada',
      ext_state_absent: 'Não encontrada neste navegador',
      ext_present_connected: 'Conectar de novo cria uma conexão nova, e a anterior deixa de valer.',
      ext_present: 'Conecte com um clique, sem copiar nada.',
      ext_absent_with_token: 'Se ela estiver em outro navegador, gere um token e cole nas opções dela. Um token novo invalida o anterior.',
      ext_absent: 'Instale a extensão e volte aqui para conectar com um clique, ou gere um token para colar nas opções dela.',
      ext_connected: 'Extensão conectada. Pode voltar ao YouTube Music: as próximas músicas já vão para a sua conta.',
      ext_failed: 'Não consegui falar com a extensão. Copie o token abaixo e cole nas opções dela.',
      token_warn_strong: 'Copie agora.',
      token_warn: ' Este token não aparece de novo.',
      token_label: 'Seu token',
      copy: 'Copiar',
      copied: 'Copiado',
      copy_selected: 'Selecionado, use Ctrl+C',
      token_note: 'Cole na tela de configurações da extensão, junto com a URL da API: <code>https://hakkzimswrcgyieptykr.supabase.co/functions/v1/api</code>',
      weekly_title: 'Post semanal no Bluesky',
      weekly_desc: 'Todo domingo, às 20h de Brasília, uma imagem com os seus artistas mais ouvidos vai para o seu Bluesky. Ele pede ao Bluesky só duas permissões: criar posts e enviar imagens.',
      weekly_state_on: 'Ligado',
      weekly_state_off: 'Desligado',
      weekly_status_on: 'Próximo post no domingo, se você ouvir pelo menos 5 músicas na semana.',
      weekly_status_off: 'Ao ligar, você vai ao Bluesky para dar a permissão.',
      weekly_reconnect: 'Reconectar',
      weekly_last: ' O último post foi em {date}.',
      weekly_warn_reauth: 'A permissão do Bluesky expirou ou foi retirada. Reconecte para o post voltar a sair.',
      weekly_warn_failed: 'O último post não saiu. Vamos tentar de novo no próximo domingo.',
      weekly_turned_off: 'Post semanal desligado. A permissão no Bluesky foi revogada.',
      weekly_turned_off_kept: 'Post semanal desligado. A permissão no Bluesky continua, porque o envio ao Teal.fm ainda usa.',
      teal_title: 'Enviar ao Teal.fm',
      teal_desc: 'Cada música registrada aqui também é gravada na sua conta do Bluesky no formato do Teal.fm, e aparece no teal.fm e em outros apps que leem esse formato. Ele pede ao Bluesky só uma permissão: criar registros de músicas do Teal. Esses registros são públicos, como os seus posts.',
      teal_status_on: 'As músicas novas vão para o Teal a cada 15 minutos, mais ou menos.',
      teal_status_off: 'Ao ligar, você vai ao Bluesky para dar a permissão. Só vão as músicas a partir desse momento.',
      teal_last: ' Último envio em {date}.',
      teal_warn_reauth: 'A permissão do Bluesky expirou ou foi retirada. Reconecte para as músicas voltarem a ir para o Teal.',
      teal_warn_failed: 'Algumas músicas não foram enviadas. Vamos continuar tentando.',
      teal_turned_off: 'Envio ao Teal.fm desligado. As músicas já enviadas continuam na sua conta do Bluesky.',
      post_lang_label: 'Idioma do post',
      post_lang_saved: 'Salvo. O próximo post sai em {lang}.',
      account_title: 'Conta',
      account_desc: 'Sair mantém o seu histórico. Apagar remove tudo daqui e revoga a permissão no Bluesky.',
      logout: 'Sair',
      ask_delete: 'Apagar meus dados',
      confirm_title: 'Apagar tudo?',
      confirm_body: 'Isso apaga o seu histórico de músicas e a sua conta aqui, e não dá para desfazer. Os posts que já foram para o seu Bluesky continuam lá.',
      cancel: 'Cancelar',
      delete_all: 'Apagar tudo',
      deleted: 'Tudo foi apagado, e a permissão de postar no Bluesky foi revogada. Se a extensão ainda estiver ligada, ela vai parar de enviar músicas.',
      logged_out: 'Você saiu.',
      err_handle_invalido: 'Esse handle não parece válido. Digite o seu nome, como fulano, ou o seu domínio completo.',
      err_login_cancelado: 'Você cancelou o login no Bluesky.',
      err_login_falhou: 'Não consegui confirmar a sua conta. Tente de novo.',
      err_login_indisponivel: 'O login está indisponível agora. Tente de novo em alguns minutos.',
      err_erro_interno: 'Algo deu errado do nosso lado. Tente de novo.',
      err_sessao_expirada: 'Sua sessão expirou. Entre de novo.',
      err_post_cancelado: 'Você cancelou no Bluesky. O post semanal continua desligado.',
      err_post_nao_autorizado: 'O Bluesky não concedeu as duas permissões (criar posts e enviar imagens), ou a conta autorizada era outra. O post semanal continua desligado.',
      err_post_falhou: 'Não consegui concluir a autorização no Bluesky. Tente de novo.',
      ok_post_ligado: 'Post semanal ligado. Se você ouvir pelo menos 5 músicas na semana, o próximo post sai no domingo.',
      err_teal_cancelado: 'Você cancelou no Bluesky. O envio ao Teal.fm continua desligado.',
      err_teal_nao_autorizado: 'O Bluesky não concedeu a permissão de criar registros de músicas do Teal, ou a conta autorizada era outra. O envio ao Teal.fm continua desligado.',
      err_teal_falhou: 'Não consegui concluir a autorização no Bluesky. Tente de novo.',
      ok_teal_ligado: 'Envio ao Teal.fm ligado. As músicas a partir de agora vão para a sua conta do Bluesky.',
    },
  };

  const LANG_KEY = 'scrobble.lang';
  let saved = null;
  try {
    saved = localStorage.getItem(LANG_KEY);
  } catch {
    // armazenamento bloqueado: segue o idioma do navegador
  }
  const browserPt = (navigator.languages?.[0] ?? navigator.language ?? '').toLowerCase().startsWith('pt');
  const lang = saved === 'en' || saved === 'pt' ? saved : browserPt ? 'pt' : 'en';
  const locale = lang === 'pt' ? 'pt-BR' : 'en-US';

  function t(key, vars = {}) {
    let text = STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
    for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, String(value));
    return text;
  }

  function loggedIn() {
    try {
      return Boolean(localStorage.getItem('scrobble.session') || sessionStorage.getItem('scrobble.session'));
    } catch {
      return false;
    }
  }

  function apply(root = document) {
    document.documentElement.lang = locale === 'pt-BR' ? 'pt-BR' : 'en';
    for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of root.querySelectorAll('[data-i18n-html]')) el.innerHTML = t(el.dataset.i18nHtml);
    for (const el of root.querySelectorAll('[data-i18n-attr]')) {
      for (const pair of el.dataset.i18nAttr.split(';')) {
        const [attr, key] = pair.split(':');
        el.setAttribute(attr.trim(), t(key.trim()));
      }
    }
    for (const el of root.querySelectorAll('[data-lang]')) el.hidden = el.dataset.lang !== lang;
    if (loggedIn()) for (const el of root.querySelectorAll('[data-auth-link]')) el.textContent = t(el.dataset.authLink);

    const titleKey = document.querySelector('meta[name="i18n-title"]')?.content;
    if (titleKey) document.title = t(titleKey);

    for (const el of root.querySelectorAll('[data-lang-switch]')) {
      el.textContent = lang === 'pt' ? 'EN' : 'PT';
      el.setAttribute('aria-label', t('lang_switch_label'));
      el.setAttribute('lang', lang === 'pt' ? 'en' : 'pt-BR');
      el.onclick = (event) => {
        event.preventDefault();
        try {
          localStorage.setItem(LANG_KEY, lang === 'pt' ? 'en' : 'pt');
        } catch {
          // sem armazenamento a escolha vale só para esta visita
        }
        window.location.reload();
      };
    }
  }

  window.I18N = { lang, locale, t, apply, STRINGS };
  apply();
})();
