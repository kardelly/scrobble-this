(() => {
  const API = 'https://hakkzimswrcgyieptykr.supabase.co/functions/v1/auth';
  const KEY = 'scrobble.session';

  const $ = (id) => document.getElementById(id);
  const views = { loading: $('view-loading'), login: $('view-login'), panel: $('view-panel') };

  const ERRORS = {
    handle_invalido: 'Esse handle não parece válido. Use o formato fulano.bsky.social.',
    login_cancelado: 'Você cancelou o login no Bluesky.',
    login_falhou: 'Não consegui confirmar a sua conta. Tente de novo.',
    login_indisponivel: 'O login está indisponível agora. Tente de novo em alguns minutos.',
    erro_interno: 'Algo deu errado do nosso lado. Tente de novo.',
    sessao_expirada: 'Sua sessão expirou. Entre de novo.',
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

  function render(me) {
    $('who').textContent = me.handle ? `@${me.handle}` : me.did;

    const plural = me.scrobbles === 1 ? 'música registrada' : 'músicas registradas';
    const last = me.last_scrobble_at ? ` A última foi em ${formatDate(me.last_scrobble_at)}.` : '';
    $('stats').textContent = `${me.scrobbles} ${plural}.${last}`;

    $('token-explain').textContent = me.has_token
      ? 'Você já tem um token. Gerar outro invalida o anterior, e a extensão vai precisar do novo.'
      : 'Você ainda não tem um token. A extensão precisa dele para enviar as suas músicas.';
    $('make-token').textContent = me.has_token ? 'Gerar novo token' : 'Gerar token';
    show('panel');
  }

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
      if (error.code === 'sessao_expirada') showLogin(ERRORS.sessao_expirada);
      else notify(ERRORS.erro_interno);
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
      showLogin('Tudo foi apagado. Se a extensão ainda estiver ligada, ela vai parar de enviar músicas.');
    } catch (error) {
      if (error.code === 'sessao_expirada') showLogin(ERRORS.sessao_expirada);
      else notify(ERRORS.erro_interno);
    } finally {
      button.disabled = false;
    }
  });

  // ---------- início ----------
  function start() {
    // O servidor devolve a sessão no fragmento (#s=...), que nunca chega a servidor algum.
    const fromHash = window.location.hash.match(/^#s=(ps_[A-Za-z0-9_-]+)$/);
    const error = new URLSearchParams(window.location.search).get('erro');
    if (fromHash || error || window.location.hash) {
      history.replaceState(null, '', window.location.pathname);
    }

    if (fromHash) session.set(fromHash[1]);

    if (error) return showLogin(ERRORS[error] ?? ERRORS.erro_interno);
    if (!session.get()) return showLogin('');
    loadPanel();
  }

  start();
})();
