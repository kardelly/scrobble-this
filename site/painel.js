(() => {
  const API = 'https://hakkzimswrcgyieptykr.supabase.co/functions/v1/auth';
  const KEY = 'scrobble.session';

  const $ = (id) => document.getElementById(id);
  const ORIGIN = window.location.origin;

  // A extensão avisa, por um script que só roda nesta página, que está instalada.
  const extension = { present: false, connected: false, waiting: null };
  let lastMe = null;
  const views = { loading: $('view-loading'), login: $('view-login'), panel: $('view-panel') };

  const ERRORS = {
    handle_invalido: 'Esse handle não parece válido. Use o formato fulano.bsky.social.',
    login_cancelado: 'Você cancelou o login no Bluesky.',
    login_falhou: 'Não consegui confirmar a sua conta. Tente de novo.',
    login_indisponivel: 'O login está indisponível agora. Tente de novo em alguns minutos.',
    erro_interno: 'Algo deu errado do nosso lado. Tente de novo.',
    sessao_expirada: 'Sua sessão expirou. Entre de novo.',
    post_cancelado: 'Você cancelou no Bluesky. O post semanal continua desligado.',
    post_nao_autorizado:
      'O Bluesky não concedeu as duas permissões (criar posts e enviar imagens), ou a conta autorizada era outra. O post semanal continua desligado.',
    post_falhou: 'Não consegui concluir a autorização no Bluesky. Tente de novo.',
  };
  const SUCCESS = {
    post_ligado: 'Post semanal ligado. Se você ouvir pelo menos 5 músicas na semana, o próximo post sai no domingo.',
  };

  function show(name) {
    for (const [key, el] of Object.entries(views)) el.hidden = key !== name;
  }

  function notify(text) {
    const el = $('status');
    el.textContent = text ?? '';
    el.hidden = !text;
  }

  const session = {
    get: () => sessionStorage.getItem(KEY),
    set: (token) => sessionStorage.setItem(KEY, token),
    clear: () => sessionStorage.removeItem(KEY),
  };

  async function api(path, { method = 'GET', body } = {}) {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { authorization: `Bearer ${session.get()}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) {
      const error = new Error('sessao_expirada');
      error.code = 'sessao_expirada';
      throw error;
    }
    if (!res.ok) throw new Error(`http_${res.status}`);
    return res.status === 204 ? null : res.json();
  }

  /** Mostra o erro certo: sessão vencida volta ao login, o resto vira aviso na própria tela. */
  function handleFailure(error) {
    if (error.code === 'sessao_expirada') showLogin(ERRORS.sessao_expirada);
    else notify(ERRORS.erro_interno);
  }

  // ---------- login ----------
  function showLogin(message) {
    session.clear();
    notify(message);
    show('login');
  }

  $('login-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const handle = $('handle').value.trim().replace(/^@/, '');
    const error = $('handle-error');
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(handle)) {
      error.textContent = ERRORS.handle_invalido;
      error.hidden = false;
      $('handle').focus();
      return;
    }
    error.hidden = true;
    window.location.href = `${API}/login?handle=${encodeURIComponent(handle)}`;
  });

  // ---------- painel ----------
  function formatDate(iso) {
    return new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  const WEEKLY_OFF_TEXT =
    'Todo domingo, às 20h de Brasília, publicamos no seu Bluesky uma imagem com os seus artistas mais ouvidos da semana. ' +
    'Para isso o Bluesky vai pedir duas permissões: criar posts e enviar imagens. Nada além disso. ' +
    'Você desliga quando quiser, aqui ou nas configurações do Bluesky.';

  function renderWeekly(weekly) {
    $('weekly').hidden = !weekly?.available;
    if (!weekly?.available) return;

    const needsReconnect = weekly.enabled && (!weekly.connected || weekly.error === 'reauth');
    const warn = $('weekly-warn');
    warn.hidden = true;

    if (!weekly.enabled) {
      $('weekly-explain').textContent = WEEKLY_OFF_TEXT;
      $('weekly-on').textContent = 'Ligar post semanal';
      $('weekly-on').hidden = false;
      $('weekly-off').hidden = true;
      return;
    }

    const last = weekly.last_posted_at ? ` O último post foi em ${formatDate(weekly.last_posted_at)}.` : '';
    $('weekly-explain').textContent = needsReconnect
      ? 'O post semanal está ligado, mas precisa de uma nova autorização.'
      : `Ligado. O próximo post sai no domingo, às 20h de Brasília, se você ouvir pelo menos 5 músicas na semana.${last}`;

    if (needsReconnect) {
      warn.textContent = 'A permissão do Bluesky expirou ou foi retirada. Reconecte para o post voltar a sair.';
      warn.hidden = false;
    } else if (weekly.error === 'falha_post') {
      warn.textContent = 'O último post não saiu. Vamos tentar de novo no próximo domingo.';
      warn.hidden = false;
    }

    $('weekly-on').textContent = 'Reconectar';
    $('weekly-on').hidden = !needsReconnect;
    $('weekly-off').hidden = false;
  }

  function render(me) {
    $('who').textContent = me.handle ? `@${me.handle}` : me.did;

    const plural = me.scrobbles === 1 ? 'música registrada' : 'músicas registradas';
    const last = me.last_scrobble_at ? ` A última foi em ${formatDate(me.last_scrobble_at)}.` : '';
    $('stats').textContent = `${me.scrobbles} ${plural}.${last}`;

    lastMe = me;
    renderExtension(me);
    renderWeekly(me.weekly);
    show('panel');
  }

  function renderExtension(me) {
    const connect = $('connect-ext');
    const manual = $('make-token');
    if (extension.present) {
      connect.hidden = false;
      connect.textContent = extension.connected ? 'Conectar de novo' : 'Conectar extensão';
      manual.className = 'btn btn-ghost';
      manual.textContent = 'Gerar token para colar à mão';
      $('token-explain').textContent = extension.connected
        ? 'A extensão deste navegador já está conectada. Conectar de novo gera uma conexão nova, e a anterior deixa de valer.'
        : 'A extensão está instalada neste navegador. Conecte com um clique, sem copiar nada.';
      return;
    }
    connect.hidden = true;
    manual.className = 'btn btn-solid';
    manual.textContent = me.has_token ? 'Gerar novo token' : 'Gerar token';
    $('token-explain').textContent = me.has_token
      ? 'Não encontrei a extensão neste navegador. Se ela estiver em outro, gere um token e cole nas opções dela. Gerar outro invalida o anterior.'
      : 'Instale a extensão e volte aqui para conectar com um clique, ou gere um token para colar nas opções dela.';
  }

  /** Entrega o token à extensão e espera a confirmação dela (até 5s). */
  function sendToExtension(token) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => ((extension.waiting = null), resolve(false)), 5000);
      extension.waiting = (ok) => {
        clearTimeout(timer);
        extension.waiting = null;
        resolve(ok);
      };
      window.postMessage({ type: 'scrobble-this:connect', token }, ORIGIN);
    });
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== ORIGIN) return;
    const msg = event.data;
    if (msg?.type === 'scrobble-this:extension-present') {
      extension.present = true;
      extension.connected = msg.connected === true;
      if (lastMe) renderExtension(lastMe);
    } else if (msg?.type === 'scrobble-this:connected' && extension.waiting) {
      extension.waiting(msg.ok === true);
    }
  });

  $('connect-ext').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    const status = $('ext-status');
    status.hidden = true;
    try {
      const { token } = await api('/me/token', { method: 'POST' });
      if (await sendToExtension(token)) {
        extension.connected = true;
        status.textContent = 'Extensão conectada. Pode voltar ao YouTube Music: as próximas músicas já vão para a sua conta.';
        status.hidden = false;
        $('token-box').hidden = true;
      } else {
        // A extensão não respondeu: o token já foi gerado, então mostra para colar à mão.
        $('token-value').textContent = token;
        $('token-box').hidden = false;
        status.textContent = 'Não consegui falar com a extensão. Copie o token abaixo e cole nas opções dela.';
        status.hidden = false;
      }
      render(await api('/me'));
    } catch (error) {
      handleFailure(error);
    } finally {
      button.disabled = false;
    }
  });

  async function loadPanel() {
    try {
      render(await api('/me'));
    } catch (error) {
      showLogin(ERRORS[error.code] ?? ERRORS.erro_interno);
    }
  }

  $('make-token').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const { token } = await api('/me/token', { method: 'POST' });
      $('token-value').textContent = token;
      $('token-box').hidden = false;
      $('copy-token').textContent = 'Copiar';
      $('token-value').focus();
      notify('');
      render(await api('/me'));
    } catch (error) {
      handleFailure(error);
    } finally {
      button.disabled = false;
    }
  });

  $('copy-token').addEventListener('click', async () => {
    const value = $('token-value').textContent;
    try {
      await navigator.clipboard.writeText(value);
      $('copy-token').textContent = 'Copiado';
    } catch {
      const range = document.createRange();
      range.selectNodeContents($('token-value'));
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      $('copy-token').textContent = 'Selecionado, use Ctrl+C';
    }
  });

  // ---------- post semanal ----------
  $('weekly-on').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const { url } = await api('/me/weekly/connect', { method: 'POST' });
      // A função devolve o endereço de autorização do Bluesky; só seguimos se for HTTPS.
      if (new URL(url).protocol !== 'https:') throw new Error('endereço inesperado');
      window.location.href = url;
    } catch (error) {
      button.disabled = false;
      handleFailure(error);
    }
  });

  $('weekly-off').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await api('/me/weekly/disconnect', { method: 'POST' });
      notify('Post semanal desligado. A permissão no Bluesky foi revogada.');
      render(await api('/me'));
    } catch (error) {
      handleFailure(error);
    } finally {
      button.disabled = false;
    }
  });

  // ---------- conta ----------
  $('logout').addEventListener('click', async () => {
    try {
      await api('/logout', { method: 'POST' });
    } catch {
      // se a sessão já não valia, sair localmente basta
    }
    $('token-box').hidden = true;
    showLogin('Você saiu.');
  });

  $('ask-delete').addEventListener('click', () => {
    $('confirm-delete').hidden = false;
    $('cancel-delete').focus();
  });
  $('cancel-delete').addEventListener('click', () => {
    $('confirm-delete').hidden = true;
    $('ask-delete').focus();
  });
  $('do-delete').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await api('/me', { method: 'DELETE', body: { confirm: 'apagar-tudo' } });
      $('token-box').hidden = true;
      $('confirm-delete').hidden = true;
      showLogin('Tudo foi apagado, e a permissão de postar no Bluesky foi revogada. Se a extensão ainda estiver ligada, ela vai parar de enviar músicas.');
    } catch (error) {
      handleFailure(error);
    } finally {
      button.disabled = false;
    }
  });

  // ---------- início ----------
  function start() {
    // O servidor devolve a sessão no fragmento (#s=...), que nunca chega a servidor algum.
    const params = new URLSearchParams(window.location.search);
    const fromHash = window.location.hash.match(/^#s=(ps_[A-Za-z0-9_-]+)$/);
    const error = params.get('erro');
    const ok = params.get('ok');
    if (fromHash || error || ok || window.location.hash) {
      history.replaceState(null, '', window.location.pathname);
    }

    if (fromHash) session.set(fromHash[1]);

    // Pergunta se a extensão está aí (caso o script dela tenha rodado antes desta página).
    window.postMessage({ type: 'scrobble-this:ping' }, ORIGIN);

    // Erros do post semanal acontecem com a pessoa já logada: ela volta ao painel com o aviso.
    if (error?.startsWith('post_') && session.get()) {
      notify(ERRORS[error] ?? ERRORS.erro_interno);
      return loadPanel();
    }
    if (error) return showLogin(ERRORS[error] ?? ERRORS.erro_interno);
    if (!session.get()) return showLogin('');
    if (ok && SUCCESS[ok]) notify(SUCCESS[ok]);
    loadPanel();
  }

  start();
})();
