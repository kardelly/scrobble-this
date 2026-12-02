(() => {
  const API = 'https://hakkzimswrcgyieptykr.supabase.co/functions/v1/auth';
  const KEY = 'scrobble.session';

  const $ = (id) => document.getElementById(id);
  const ORIGIN = window.location.origin;
  const { t, locale, STRINGS } = window.I18N; // de i18n.js

  // A extensão avisa, por um script que só roda nesta página, que está instalada.
  const extension = { present: false, connected: false, waiting: null };
  let lastMe = null;
  const views = { loading: $('view-loading'), login: $('view-login'), panel: $('view-panel') };

  // Os códigos de erro e de sucesso vêm do servidor (?erro=..., ?ok=...); o texto vem do dicionário.
  const errorText = (code) => t(STRINGS.en[`err_${code}`] ? `err_${code}` : 'err_erro_interno');
  const successText = (code) => (STRINGS.en[`ok_${code}`] ? t(`ok_${code}`) : null);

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
    if (error.code === 'sessao_expirada') showLogin(errorText('sessao_expirada'));
    else notify(errorText('erro_interno'));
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
      error.textContent = errorText('handle_invalido');
      error.hidden = false;
      $('handle').focus();
      return;
    }
    error.hidden = true;
    window.location.href = `${API}/login?handle=${encodeURIComponent(handle)}`;
  });

  // ---------- painel ----------
  function formatDate(iso) {
    return new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function renderWeekly(weekly) {
    $('weekly').hidden = !weekly?.available;
    if (!weekly?.available) return;

    const needsReconnect = weekly.enabled && (!weekly.connected || weekly.error === 'reauth');
    const warn = $('weekly-warn');
    warn.hidden = true;

    if (!weekly.enabled) {
      $('weekly-explain').textContent = t('weekly_off_text');
      $('weekly-on').textContent = t('weekly_turn_on');
      $('weekly-on').hidden = false;
      $('weekly-off').hidden = true;
      return;
    }

    const last = weekly.last_posted_at ? t('weekly_last', { date: formatDate(weekly.last_posted_at) }) : '';
    $('weekly-explain').textContent = needsReconnect ? t('weekly_needs_auth') : `${t('weekly_on_text')}${last}`;

    if (needsReconnect) {
      warn.textContent = t('weekly_warn_reauth');
      warn.hidden = false;
    } else if (weekly.error === 'falha_post') {
      warn.textContent = t('weekly_warn_failed');
      warn.hidden = false;
    }

    $('weekly-on').textContent = t('weekly_reconnect');
    $('weekly-on').hidden = !needsReconnect;
    $('weekly-off').hidden = false;
  }

  function render(me) {
    $('who').textContent = me.handle ? `@${me.handle}` : me.did;

    const count = t(me.scrobbles === 1 ? 'stats_one' : 'stats_many', { n: me.scrobbles.toLocaleString(locale) });
    const last = me.last_scrobble_at ? t('stats_last', { date: formatDate(me.last_scrobble_at) }) : '';
    $('stats').textContent = `${count}${last}`;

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
      connect.textContent = t(extension.connected ? 'reconnect_ext' : 'connect_ext');
      manual.className = 'btn btn-ghost';
      manual.textContent = t('make_token_manual');
      $('token-explain').textContent = t(extension.connected ? 'ext_present_connected' : 'ext_present');
      return;
    }
    connect.hidden = true;
    manual.className = 'btn btn-solid';
    manual.textContent = t(me.has_token ? 'make_new_token' : 'make_token');
    $('token-explain').textContent = t(me.has_token ? 'ext_absent_with_token' : 'ext_absent');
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
        status.textContent = t('ext_connected');
        status.hidden = false;
        $('token-box').hidden = true;
      } else {
        // A extensão não respondeu: o token já foi gerado, então mostra para colar à mão.
        $('token-value').textContent = token;
        $('token-box').hidden = false;
        status.textContent = t('ext_failed');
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
      showLogin(errorText(error.code ?? 'erro_interno'));
    }
  }

  $('make-token').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const { token } = await api('/me/token', { method: 'POST' });
      $('token-value').textContent = token;
      $('token-box').hidden = false;
      $('copy-token').textContent = t('copy');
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
      $('copy-token').textContent = t('copied');
    } catch {
      const range = document.createRange();
      range.selectNodeContents($('token-value'));
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      $('copy-token').textContent = t('copy_selected');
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
      notify(t('weekly_turned_off'));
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
    showLogin(t('logged_out'));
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
      showLogin(t('deleted'));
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
      notify(errorText(error));
      return loadPanel();
    }
    if (error) return showLogin(errorText(error));
    if (!session.get()) return showLogin('');
    if (ok && successText(ok)) notify(successText(ok));
    loadPanel();
  }

  start();
})();
