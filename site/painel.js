(() => {
  const API = 'https://hakkzimswrcgyieptykr.supabase.co/functions/v1/auth';
  const KEY = 'scrobble.session';

  const $ = (id) => document.getElementById(id);
  const ORIGIN = window.location.origin;
  const { t, locale, STRINGS } = window.I18N; // de i18n.js

  // A extensão avisa, por um script que só roda nesta página, que está instalada.
  const extension = { present: false, connected: false, waiting: null };
  let lastMe = null;
  let postLangTouched = false; // a pessoa mexeu no idioma antes de ligar o post
  const views = { loading: $('view-loading'), login: $('view-login'), panel: $('view-panel') };

  // Os códigos de erro e de sucesso vêm do servidor (?erro=..., ?ok=...); o texto vem do dicionário.
  const errorText = (code) => t(STRINGS.en[`err_${code}`] ? `err_${code}` : 'err_erro_interno');
  const successText = (code) => (STRINGS.en[`ok_${code}`] ? t(`ok_${code}`) : null);

  function show(name) {
    for (const [key, el] of Object.entries(views)) el.hidden = key !== name;
    $('panel-hero').hidden = name !== 'panel';
  }

  function notify(text) {
    const el = $('status');
    el.textContent = text ?? '';
    el.hidden = !text;
  }

  // Guardada no localStorage: vale em todas as abas e depois de fechar o navegador, até o
  // servidor expirar (30 dias) ou a pessoa sair. Sessões antigas do sessionStorage migram.
  const session = {
    get: () => {
      const legacy = sessionStorage.getItem(KEY);
      if (legacy) {
        localStorage.setItem(KEY, legacy);
        sessionStorage.removeItem(KEY);
      }
      return localStorage.getItem(KEY);
    },
    set: (token) => localStorage.setItem(KEY, token),
    clear: () => {
      localStorage.removeItem(KEY);
      sessionStorage.removeItem(KEY);
    },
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

  // "fulano" vira "fulano.bsky.social"; quem tem domínio próprio digita com ponto e fica como está
  const DEFAULT_SUFFIX = '.bsky.social';
  const fullHandle = (raw) => {
    const value = raw.trim().replace(/^@/, '');
    return value && !value.includes('.') ? value + DEFAULT_SUFFIX : value;
  };
  function syncHandleGhost() {
    const input = $('handle');
    const value = input.value.replace(/^\s+/, '');
    $('handle-typed').textContent = value || input.placeholder;
    $('handle-suffix').hidden = value.includes('.');
    $('handle-typed').parentElement.scrollLeft = input.scrollLeft;
  }
  $('handle').addEventListener('input', syncHandleGhost);
  $('handle').addEventListener('scroll', syncHandleGhost);
  syncHandleGhost();

  $('login-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const handle = fullHandle($('handle').value);
    const error = $('handle-error');
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(handle)) {
      error.textContent = errorText('handle_invalido');
      error.hidden = false;
      $('handle').focus();
      return;
    }
    error.hidden = true;
    setLoginLoading(true);
    window.location.href = `${API}/login?handle=${encodeURIComponent(handle)}`;
  });

  // O Bluesky leva alguns segundos para responder: mostra que algo está acontecendo.
  function setLoginLoading(on) {
    const button = $('login-button');
    button.disabled = on;
    button.setAttribute('aria-busy', String(on));
    button.querySelector('.spinner').hidden = !on;
    $('login-label').textContent = t(on ? 'login_loading' : 'login_button');
    $('handle').readOnly = on;
  }
  // Voltar do Bluesky pelo botão "voltar" reaproveita a página da memória: destrava o botão.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) setLoginLoading(false);
  });

  // ---------- painel ----------
  function formatDate(iso) {
    return new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function renderWeekly(weekly) {
    $('weekly').hidden = !weekly?.available;
    if (!weekly?.available) return;

    // Ligado: mostra o idioma guardado. Desligado: sugere o idioma em que a pessoa vê o painel.
    if (weekly.enabled) $('post-lang').value = weekly.post_lang === 'pt' ? 'pt' : 'en';
    else if (!postLangTouched) $('post-lang').value = window.I18N.lang;

    const on = Boolean(weekly.enabled);
    $('weekly-toggle').setAttribute('aria-checked', String(on));
    $('weekly-state').textContent = t(on ? 'weekly_state_on' : 'weekly_state_off');

    const needsReconnect = on && (!weekly.connected || weekly.error === 'reauth');
    const last = on && weekly.last_posted_at ? t('weekly_last', { date: formatDate(weekly.last_posted_at) }) : '';
    const explain = !on ? t('weekly_status_off') : needsReconnect ? '' : `${t('weekly_status_on')}${last}`;
    $('weekly-explain').textContent = explain;
    $('weekly-explain').hidden = !explain;

    const warn = $('weekly-warn');
    warn.hidden = true;
    if (needsReconnect) {
      warn.textContent = t('weekly_warn_reauth');
      warn.hidden = false;
    } else if (on && weekly.error === 'falha_post') {
      warn.textContent = t('weekly_warn_failed');
      warn.hidden = false;
    }
    $('weekly-reconnect').hidden = !needsReconnect;
  }

  function renderTeal(teal) {
    $('teal').hidden = !teal?.available;
    if (!teal?.available) return;

    const on = Boolean(teal.enabled);
    $('teal-toggle').setAttribute('aria-checked', String(on));
    $('teal-state').textContent = t(on ? 'weekly_state_on' : 'weekly_state_off');

    const needsReconnect = on && (!teal.connected || teal.error === 'reauth');
    const last = on && teal.last_sent_at ? t('teal_last', { date: formatDate(teal.last_sent_at) }) : '';
    const explain = !on ? t('teal_status_off') : needsReconnect ? '' : `${t('teal_status_on')}${last}`;
    $('teal-explain').textContent = explain;
    $('teal-explain').hidden = !explain;

    const warn = $('teal-warn');
    warn.hidden = true;
    if (needsReconnect) {
      warn.textContent = t('teal_warn_reauth');
      warn.hidden = false;
    } else if (on && teal.error === 'falha_envio') {
      warn.textContent = t('teal_warn_failed');
      warn.hidden = false;
    }
    $('teal-reconnect').hidden = !needsReconnect;
  }

  function render(me) {
    // Handles longos quebram de linha depois dos pontos, nunca no meio de uma palavra.
    const who = $('who');
    who.replaceChildren();
    (me.handle ? `@${me.handle}` : me.did).split(/(?<=\.)/).forEach((part, i) => {
      if (i) who.append(document.createElement('wbr'));
      who.append(part);
    });

    const count = t(me.scrobbles === 1 ? 'stats_one' : 'stats_many', { n: me.scrobbles.toLocaleString(locale) });
    const last = me.last_scrobble_at ? t('stats_last', { date: formatDate(me.last_scrobble_at) }) : '';
    $('stats').textContent = `${count}${last}`;

    lastMe = me;
    renderExtension(me);
    renderWeekly(me.weekly);
    renderTeal(me.teal);
    show('panel');
  }

  function renderExtension(me) {
    const connect = $('connect-ext');
    const manual = $('make-token');
    const state = $('ext-state');
    if (extension.present) {
      state.className = `state ${extension.connected ? 'ok' : 'warn'}`;
      state.textContent = t(extension.connected ? 'ext_state_connected' : 'ext_state_ready');
      connect.hidden = false;
      connect.textContent = t(extension.connected ? 'reconnect_ext' : 'connect_ext');
      // Já conectada: reconectar vira ação secundária, não o botão laranja principal.
      connect.className = extension.connected ? 'btn btn-ghost' : 'btn btn-solid';
      manual.className = 'text-link';
      manual.textContent = t('make_token_manual');
      $('token-explain').textContent = t(extension.connected ? 'ext_present_connected' : 'ext_present');
      return;
    }
    state.className = 'state';
    state.textContent = t('ext_state_absent');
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
    const extStatus = $('ext-extStatus');
    extStatus.hidden = true;
    try {
      const { token } = await api('/me/token', { method: 'POST' });
      if (await sendToExtension(token)) {
        extension.connected = true;
        extStatus.textContent = t('ext_connected');
        extStatus.hidden = false;
        $('token-box').hidden = true;
      } else {
        // A extensão não respondeu: o token já foi gerado, então mostra para colar à mão.
        $('token-value').textContent = token;
        $('token-box').hidden = false;
        extStatus.textContent = t('ext_failed');
        extStatus.hidden = false;
      }
      render(await api('/me'));
    } catch (error) {
      handleFailure(error);
    } finally {
      button.disabled = false;
    }
  });

  // ---------- histórico ----------
  const feed = { next: null, lastDay: null, list: null, loading: false };

  const dayKey = (date) => date.toLocaleDateString('en-CA'); // AAAA-MM-DD no fuso de quem vê
  function dayLabel(date) {
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    if (dayKey(date) === dayKey(today)) return t('history_today');
    if (dayKey(date) === dayKey(yesterday)) return t('history_yesterday');
    const sameYear = date.getFullYear() === today.getFullYear();
    return date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
  }

  // Tudo entra como texto (textContent), nunca como HTML: os nomes vêm do YouTube Music.
  function playRow(item) {
    const li = document.createElement('li');
    li.className = 'play';
    if (item.cover_url) {
      const img = document.createElement('img');
      img.className = 'cover';
      img.src = item.cover_url; // o servidor só aceita https
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.width = 44;
      img.height = 44;
      li.append(img);
    } else {
      const blank = document.createElement('span');
      blank.className = 'cover';
      li.append(blank);
    }
    const what = document.createElement('div');
    what.className = 'what';
    const track = document.createElement('span');
    track.className = 'track';
    track.textContent = item.track;
    const by = document.createElement('span');
    by.className = 'by';
    by.textContent = item.album ? `${item.artist} · ${item.album}` : item.artist;
    what.append(track, by);
    const time = document.createElement('time');
    const when = new Date(item.played_at);
    time.dateTime = item.played_at;
    time.textContent = when.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
    li.append(what, time);
    return li;
  }

  function appendPlays(items) {
    const container = $('history-list');
    for (const item of items) {
      const when = new Date(item.played_at);
      if (dayKey(when) !== feed.lastDay) {
        feed.lastDay = dayKey(when);
        const heading = document.createElement('h3');
        heading.className = 'day';
        heading.textContent = dayLabel(when);
        feed.list = document.createElement('ol');
        feed.list.className = 'plays';
        container.append(heading, feed.list);
      }
      feed.list.append(playRow(item));
    }
  }

  async function loadHistory({ reset = false } = {}) {
    if (feed.loading) return;
    feed.loading = true;
    const more = $('history-more');
    more.disabled = true;
    $('history-error').hidden = true;
    try {
      if (reset) Object.assign(feed, { next: null, lastDay: null, list: null });
      const query = !reset && feed.next ? `?before=${encodeURIComponent(feed.next)}` : '';
      const page = await api(`/me/scrobbles${query}`);
      if (reset) $('history-list').replaceChildren();
      appendPlays(page.items);
      feed.next = page.next;
      $('history-empty').hidden = !(reset && page.items.length === 0);
      more.hidden = !page.next;
    } catch (error) {
      if (error.code === 'sessao_expirada') return handleFailure(error);
      $('history-error').textContent = t('history_error');
      $('history-error').hidden = false;
    } finally {
      feed.loading = false;
      more.disabled = false;
    }
  }

  $('history-more').addEventListener('click', () => loadHistory());

  async function loadPanel() {
    try {
      render(await api('/me'));
    } catch (error) {
      showLogin(errorText(error.code ?? 'erro_interno'));
      return;
    }
    loadHistory({ reset: true });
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
  async function turnWeeklyOn(button) {
    button.disabled = true;
    try {
      const { url } = await api('/me/weekly/connect', { method: 'POST', body: { lang: $('post-lang').value } });
      // A função devolve o endereço de autorização do Bluesky; só seguimos se for HTTPS.
      if (new URL(url).protocol !== 'https:') throw new Error('endereço inesperado');
      window.location.href = url;
    } catch (error) {
      button.disabled = false;
      handleFailure(error);
    }
  }

  async function turnWeeklyOff(button) {
    button.disabled = true;
    try {
      await api('/me/weekly/disconnect', { method: 'POST' });
      // Com o Teal ligado, a permissão no Bluesky continua (as duas opções dividem a sessão).
      notify(t(lastMe?.teal?.enabled ? 'weekly_turned_off_kept' : 'weekly_turned_off'));
      render(await api('/me'));
    } catch (error) {
      handleFailure(error);
    } finally {
      button.disabled = false;
    }
  }

  // Interruptor: ligar leva ao Bluesky para dar a permissão; desligar revoga na hora.
  $('weekly-toggle').addEventListener('click', (event) => {
    const toggle = event.currentTarget;
    if (toggle.getAttribute('aria-checked') === 'true') turnWeeklyOff(toggle);
    else turnWeeklyOn(toggle);
  });
  $('weekly-reconnect').addEventListener('click', (event) => turnWeeklyOn(event.currentTarget));

  // ---------- envio ao Teal.fm ----------
  async function turnTealOn(button) {
    button.disabled = true;
    try {
      const { url } = await api('/me/teal/connect', { method: 'POST' });
      if (new URL(url).protocol !== 'https:') throw new Error('endereço inesperado');
      window.location.href = url;
    } catch (error) {
      button.disabled = false;
      handleFailure(error);
    }
  }

  async function turnTealOff(button) {
    button.disabled = true;
    try {
      await api('/me/teal/disconnect', { method: 'POST' });
      notify(t('teal_turned_off'));
      render(await api('/me'));
    } catch (error) {
      handleFailure(error);
    } finally {
      button.disabled = false;
    }
  }

  $('teal-toggle').addEventListener('click', (event) => {
    const toggle = event.currentTarget;
    if (toggle.getAttribute('aria-checked') === 'true') turnTealOff(toggle);
    else turnTealOn(toggle);
  });
  $('teal-reconnect').addEventListener('click', (event) => turnTealOn(event.currentTarget));

  $('post-lang').addEventListener('change', async (event) => {
    const select = event.currentTarget;
    postLangTouched = true;
    // Com o post desligado, a escolha só vale quando ele for ligado (vai junto no pedido).
    if (!lastMe?.weekly?.enabled) return;
    select.disabled = true;
    try {
      await api('/me/weekly/lang', { method: 'POST', body: { lang: select.value } });
      notify(t('post_lang_saved', { lang: select.selectedOptions[0].textContent }));
      lastMe.weekly.post_lang = select.value;
    } catch (error) {
      handleFailure(error);
    } finally {
      select.disabled = false;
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
      window.history.replaceState(null, '', window.location.pathname);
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
