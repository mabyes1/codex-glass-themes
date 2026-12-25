(() => {
  window.__kenAccountPanel?.dispose();
  const theme = document.getElementById('ken-glass-switcher');
  const toolbar = theme?.shadowRoot?.getElementById('glass-toolbar');
  if (!toolbar || typeof window.__kenAccountsRequest !== 'function') return false;

  const mount = document.createElement('span');
  mount.dataset.glassAccounts = '';
  const shadow = mount.attachShadow({ mode: 'closed' });
  shadow.innerHTML = `<style>
  :host {
    color-scheme: var(--kg-scheme, light dark);
    font: 13px/1.55 "Segoe UI", "Microsoft JhengHei", sans-serif;
    color: var(--account-text);
    -webkit-app-region: no-drag;
    --account-text: var(--kg-primary, CanvasText);
    --account-muted: var(--kg-muted, light-dark(#525b66, #bcc2cc));
    --account-line: var(--kg-stroke, light-dark(#1c232c22, #ffffff20));
    --account-menu: var(--glass-float, Canvas);
    --account-card: var(--glass-card, light-dark(#18202908, #ffffff0a));
    --account-hover: var(--kg-hover, light-dark(#18202912, #ffffff17));
    --account-selected: var(--kg-selected, light-dark(#1820291f, #ffffff26));
    --account-accent: var(--glass-accent, light-dark(#225fa9, #abd1fc));
    --account-inverse: var(--kg-inverse, light-dark(#fff, #182029));
    --account-danger: var(--kg-danger, light-dark(#a6273a, #ff9da5));
  }
  :host-context(html[data-theme="light"]) { color-scheme: var(--kg-scheme, light); }
  :host-context(html[data-theme="dark"]) { color-scheme: var(--kg-scheme, dark); }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  button {
    font: inherit;
    color: inherit;
    cursor: pointer;
    border: 1px solid var(--account-line);
    background: var(--account-hover);
    border-radius: 9px;
    padding: 5px 10px;
    min-height: 30px;
  }
  button:hover { background: var(--account-selected); }
  button:disabled { opacity: .55; cursor: default; }
  button:focus-visible { outline: 2px solid var(--account-accent); outline-offset: 2px; }
  #toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 28px;
    min-height: 0;
    padding: 0 10px;
    border-radius: 8px;
    background: var(--glass-toolbar, var(--account-menu));
    box-shadow: inset 0 1px 0 var(--kg-gleam, transparent);
    font-size: 12px;
    line-height: 1;
    white-space: nowrap;
    -webkit-app-region: no-drag;
  }
  #toggle:hover, #toggle[aria-expanded="true"] { background: var(--glass-toolbar-hover, var(--account-selected)); }
  dialog {
    width: min(460px, calc(100vw - 24px));
    max-height: min(780px, calc(100dvh - 32px));
    padding: 0;
    border-radius: 17px;
    border: 1px solid var(--account-line);
    color: inherit;
    background: var(--account-menu);
    background: linear-gradient(145deg, var(--glass-shine, transparent), transparent 55%),
      color-mix(in srgb, var(--account-menu) 80%, transparent);
    backdrop-filter: blur(24px) saturate(135%);
    box-shadow: inset 0 1px 0 var(--kg-gleam, transparent), 0 22px 70px #0007;
    overflow: hidden;
  }
  dialog[open] { display: flex; flex-direction: column; }
  dialog::backdrop { background: light-dark(#10131a26, #03081340); }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex: none;
    padding: 12px 16px;
    border-bottom: 1px solid var(--account-line);
  }
  h2, p { margin: 0; }
  h2 { font-size: 17px; line-height: 1.3; outline: none; }
  .header-actions { display: flex; align-items: center; gap: 6px; flex: none; }
  #quota-all { white-space: nowrap; }
  #quota-all:not(:disabled), #confirm:not(:disabled) {
    background: var(--account-accent);
    color: var(--account-inverse);
    border-color: transparent;
  }
  #quota-all:not(:disabled):hover, #confirm:not(:disabled):hover {
    background: color-mix(in srgb, var(--account-accent) 88%, var(--account-inverse));
  }
  #close {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border-color: transparent;
    background: transparent;
    color: var(--account-muted);
  }
  #close:hover { background: var(--account-hover); color: var(--account-text); }
  .close-mark { position: relative; display: block; width: 14px; height: 14px; pointer-events: none; }
  .close-mark::before, .close-mark::after {
    content: "";
    position: absolute;
    left: 50%;
    top: 50%;
    width: 12px;
    height: 1.5px;
    border-radius: 1px;
    background: currentColor;
    transform: translate(-50%, -50%) rotate(45deg);
  }
  .close-mark::after { transform: translate(-50%, -50%) rotate(-45deg); }
  .body {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: color-mix(in srgb, var(--account-muted) 50%, transparent) transparent;
    padding: 12px 16px;
  }
  footer { flex: none; padding: 10px 16px 12px; border-top: 1px solid var(--account-line); }
  .muted, #status, #quota-batch-status { color: var(--account-muted); }
  #quota-batch-status { margin-bottom: 8px; }
  #quota-batch-status:empty { display: none; }
  #quota-batch-status[data-failure], .quota-failed { color: var(--account-danger); font-weight: 600; }
  .quota-failed {
    font-size: 11px;
    border: 1px solid color-mix(in srgb, var(--account-danger) 45%, transparent);
    border-radius: 6px;
    padding: 1px 6px;
  }
  .stamp-group { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; }
  #active, .email { overflow-wrap: anywhere; }
  #active-card, .list { display: grid; gap: 8px; }
  #active-card:not(:empty) + .list { margin-top: 8px; }
  .row { padding: 9px 10px; border: 1px solid var(--account-line); border-radius: 11px; background: var(--account-card); }
  .row[data-active] { border-color: color-mix(in srgb, var(--account-accent) 35%, transparent); }
  .card-top, .card-bottom { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .card-bottom { margin-top: 7px; flex-wrap: wrap; }
  .account-name { display: flex; align-items: baseline; flex-wrap: wrap; gap: 3px 7px; flex: 1; min-width: 0; }
  .plan-label {
    display: inline-block;
    max-width: 100%;
    padding: 1px 7px;
    border: 1px solid var(--account-line);
    border-radius: 6px;
    background: var(--kg-accent-wash, var(--account-hover));
    color: var(--account-text);
    font-size: 11px;
    line-height: 1.45;
  }
  .row button, .current { flex: none; }
  .row button { font-size: 12px; padding: 3px 7px; min-height: 26px; }
  .current { color: var(--account-accent); font-size: 12px; font-weight: 600; }
  .actions { display: flex; flex-wrap: wrap; gap: 7px; }
  .metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 8px 0 0; border-top: 1px solid var(--account-line); padding-top: 6px; }
  .metric { padding: 0 6px; border-inline-start: 1px solid var(--account-line); }
  .metric:first-child { padding-inline-start: 0; border: 0; }
  .metric dt, .stamp { color: var(--account-muted); font-size: 12px; }
  .metric dd { margin: 0; font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .empty { padding: 9px 0; }
  #status { margin-top: 6px; font-size: 12px; }
  #status:empty { display: none; }
  #confirmation { margin: 10px 0; padding: 10px; background: var(--account-hover); border: 1px solid var(--account-line); border-radius: 10px; }
  #confirmation p { margin: 3px 0 8px; }
  #target { overflow-wrap: anywhere; }
  :host-context(html[data-ken-glass]) {
    & :is(button,#toggle,#close,#quota-all,#confirm) {
      border-radius: 8px;
      color: inherit;
      background: var(--kg-frost-film), var(--kg-frost-control);
      border-color: var(--kg-frost-border);
      box-shadow: var(--kg-frost-control-shadow);
    }
    & :is(.row,#confirmation) {
      background: var(--kg-frost-film), var(--kg-frost-card);
      box-shadow: var(--kg-frost-control-shadow);
    }
    & dialog {
      background: var(--kg-frost-film), var(--kg-frost-float);
      backdrop-filter: var(--kg-frost-blur);
      box-shadow: var(--kg-frost-card-shadow), 0 18px 46px var(--kg-shadow);
    }
    & :is(button,#toggle,#close,#quota-all,#confirm):hover:not(:disabled) {
      background-color: var(--kg-frost-hover);
    }
    & :is(#toggle[aria-expanded=true],#quota-all,#confirm):not(:disabled) {
      background-color: var(--kg-frost-selected);
      border-color: var(--kg-frost-selected-border);
    }
    & :is(button,#quota-all,#confirm):active:not(:disabled) {
      box-shadow: var(--kg-frost-pressed-shadow);
    }
  }
  @media (max-width: 400px) {
    .body, header, footer { padding-inline: 11px; }
    .account-name { align-items: flex-start; flex-direction: column; }
    header { gap: 6px; }
  }
</style>
<button id="toggle" aria-haspopup="dialog" aria-expanded="false" aria-controls="accounts">帳號</button>
<dialog id="accounts" aria-labelledby="heading">
  <header>
    <h2 id="heading" tabindex="-1" autofocus>Codex 帳號</h2>
    <div class="header-actions">
      <button id="quota-all" disabled>全部更新</button>
      <button id="close" aria-label="關閉帳號面板"><span class="close-mark" aria-hidden="true"></span></button>
    </div>
  </header>
  <div class="body">
    <p id="quota-batch-status" role="status"></p>
    <div id="active-card" aria-label="目前登入"></div>
    <div id="rows" class="list" aria-label="已儲存的帳號"></div>
  </div>
  <footer>
    <div id="confirmation" hidden>
      <strong id="target"></strong>
      <p>Codex 會關閉再開啟。請先等執行中的工作完成。</p>
      <div class="actions"><button id="back">返回</button><button id="confirm">切換並重開</button></div>
    </div>
    <div class="actions"><button id="save">儲存目前帳號</button><button id="add">登入其他帳號</button><button id="cancel" hidden>取消登入</button></div>
    <p id="status" role="status"></p>
  </footer>
</dialog>`;
  toolbar.prepend(mount);
  const byId = id => shadow.getElementById(id);
  const dialog = byId('accounts');
  const rows = byId('rows');
  let requestSequence = 0;
  let busy = '';
  let model = null;
  let selection = null;
  let quotaId = null;
  const quotaFailures = new Map();
  const planLabels = {
    plus: '個人 Plus', pro: '個人 Pro', business: 'Business',
    free: '個人 Free', go: '個人 Go', enterprise: 'Enterprise', edu: 'Edu'
  };

  function request(action, id) {
    window.__kenAccountsRequest(JSON.stringify({ request: ++requestSequence, action, id }));
  }

  function accountCard(account) {
    const card = document.createElement('div');
    card.className = 'row';
    const top = document.createElement('div');
    top.className = 'card-top';
    const label = document.createElement('strong');
    label.className = 'email';
    label.textContent = account.email;
    const name = document.createElement('div');
    name.className = 'account-name';
    const plan = document.createElement('span');
    plan.className = 'plan-label';
    plan.textContent = planLabels[account.plan] || '方案未確認';
    name.append(label, plan);
    top.append(name);
    if (account.active) {
      card.dataset.active = '';
      label.id = 'active';
      const active = document.createElement('span');
      active.className = 'current';
      active.textContent = '使用中';
      top.append(active);
    } else if (!account.needsLogin) {
      const button = document.createElement('button');
      button.textContent = '切換';
      button.dataset.accountSwitch = account.id;
      button.setAttribute('aria-label', '切換至 ' + account.email);
      button.disabled = Boolean(busy || selection) || !model.supported || !model.current;
      button.onclick = event => {
        if (!event.isTrusted || busy) return;
        selection = account;
        byId('status').textContent = '';
        update();
        byId('confirm').focus();
      };
      top.append(button);
    }
    const metrics = document.createElement('dl');
    metrics.className = 'metrics';
    for (const [name, value, unit] of [
      ['5 小時剩餘', account.quota?.fiveHour, '%'],
      ['每週剩餘', account.quota?.weekly, '%'],
      ['重置券', account.quota?.resetCredits, ' 張']
    ]) {
      const metric = document.createElement('div');
      metric.className = 'metric';
      const term = document.createElement('dt');
      term.textContent = name;
      const number = document.createElement('dd');
      number.textContent = Number.isFinite(value) ? value + unit : '—';
      metric.append(term, number);
      metrics.append(metric);
    }
    const footer = document.createElement('div');
    footer.className = 'card-bottom';
    const time = document.createElement('span');
    time.className = 'stamp';
    const date = account.quota?.updatedAt;
    time.textContent = Number.isFinite(date) && date > 0
      ? '更新 ' + new Intl.DateTimeFormat('zh-TW', {
        month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
      }).format(date)
      : '尚未讀取額度';
    const meta = document.createElement('div');
    meta.className = 'stamp-group';
    meta.append(time);
    const failure = account.needsLogin
      ? 'Codex 拒絕這份已儲存的登入。重新登入後就會繼續更新。'
      : quotaFailures.get(account.id);
    if (failure) {
      const badge = document.createElement('span');
      badge.className = 'quota-failed';
      badge.textContent = account.needsLogin ? '需重新登入' : '更新失敗';
      badge.title = failure;
      meta.append(badge);
    }
    const updateButton = document.createElement('button');
    updateButton.textContent = account.needsLogin ? '重新登入' : '更新額度';
    updateButton.dataset.accountQuota = account.id;
    updateButton.setAttribute('aria-label', account.needsLogin ? '重新登入 ' + account.email : '更新 ' + account.email + ' 的額度');
    updateButton.disabled = Boolean(busy || selection) || !model.supported;
    updateButton.onclick = event => start(account.needsLogin ? 'add' : 'quota', event, account.id);
    footer.append(meta, updateButton);
    card.append(top, metrics, footer);
    return card;
  }

  function update() {
    byId('quota-all').disabled = Boolean(busy || selection) || !model?.supported || !(model.current || model.accounts.length);
    byId('save').disabled = Boolean(busy || selection) || !model?.current || !model?.supported;
    byId('add').disabled = Boolean(busy || selection) || !model?.supported;
    byId('cancel').hidden = busy !== 'add' && model?.phase !== 'add';
    byId('confirm').disabled = Boolean(busy);
    byId('confirmation').hidden = !selection;
    byId('target').textContent = selection ? '切換至 ' + selection.email + '？' : '';
    const active = byId('active-card');
    active.replaceChildren();
    rows.replaceChildren();
    if (!model) return;
    if (model.current) {
      active.append(accountCard({active: true, id: 'current', email: model.current, quota: model.currentQuota, plan: model.currentPlan}));
    } else {
      const message = document.createElement('p');
      message.id = 'active';
      message.className = 'muted';
      message.textContent = '目前未讀到 ChatGPT 登入';
      active.append(message);
    }
    const saved = model.accounts.filter(account => !account.active);
    if (!saved.length) {
      const empty = document.createElement('p');
      empty.className = 'muted empty';
      empty.textContent = model.accounts.length ? '還沒有其他帳號。' : '還沒有已儲存的帳號。';
      rows.append(empty);
    }
    for (const account of saved) rows.append(accountCard(account));
  }

  function showBatchStatus(message, failed = false) {
    const status = byId('quota-batch-status');
    status.textContent = message || (model?.refreshMinutes ? `Codex 開啟時每 ${model.refreshMinutes} 分鐘自動更新額度。` : '');
    status.toggleAttribute('data-failure', failed);
  }

  function start(action, event, id) {
    if (!event.isTrusted || busy) return;
    busy = action;
    if (action === 'quota') quotaId = id;
    if (action === 'quota-all') {
      showBatchStatus('準備更新全部帳號額度…');
      byId('status').textContent = '';
    }
    const messages = {
      add: '會開啟官方登入頁，請在瀏覽器完成登入。',
      save: '正在儲存目前登入。',
      switch: '正在準備切換並重新開啟 Codex。',
      quota: '正在讀取額度。'
    };
    if (messages[action]) byId('status').textContent = messages[action];
    update();
    request(action, id);
  }

  byId('toggle').onclick = event => {
    if (!event.isTrusted || dialog.open) return;
    selection = null;
    const themeToggle = toolbar.querySelector('[aria-controls="panel"]');
    if (themeToggle?.getAttribute('aria-expanded') === 'true') themeToggle.click();
    dialog.showModal();
    byId('toggle').setAttribute('aria-expanded', 'true');
    dialog.querySelector('.body').scrollTop = 0;
    byId('status').textContent = busy ? byId('status').textContent : '讀取帳號中…';
    update();
    if (!busy) request('list');
  };
  byId('close').onclick = event => { if (event.isTrusted) dialog.close(); };
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    byId('toggle').setAttribute('aria-expanded', 'false');
    if (mount.isConnected) byId('toggle').focus({ preventScroll: true });
  });
  byId('save').onclick = event => start('save', event);
  byId('quota-all').onclick = event => start('quota-all', event);
  byId('add').onclick = event => start('add', event);
  byId('cancel').onclick = event => { if (event.isTrusted) request('cancel'); };
  byId('back').onclick = event => {
    if (!event.isTrusted) return;
    const id = selection?.id;
    selection = null;
    update();
    if (id) rows.querySelector('[data-account-switch="' + CSS.escape(id) + '"]')?.focus({ preventScroll: true });
  };
  byId('confirm').onclick = event => {
    if (selection) start('switch', event, selection.id);
  };

  window.__kenAccountPanel = {
    showQuotaProgress({ completed, total }) {
      if (busy === 'quota-all') showBatchStatus('正在更新額度（' + completed + '/' + total + '）…');
    },
    receive(action, data) {
      if (action === 'quota-auto') {
        if (busy || selection || !Array.isArray(data.accounts)) return;
        model = data;
        if (data.currentQuota) quotaFailures.delete('current');
        for (const account of data.accounts) if (account.quota) quotaFailures.delete(account.active ? 'current' : account.id);
        for (const failure of data.quotaBatch?.failures || []) quotaFailures.set(failure.id, failure.message);
        if (dialog.open) {
          const {accountSwitch,accountQuota} = shadow.activeElement?.dataset || {};
          update();
          if (accountSwitch) rows.querySelector(`[data-account-switch="${CSS.escape(accountSwitch)}"]`)?.focus({preventScroll:true});
          if (accountQuota) shadow.querySelector(`[data-account-quota="${CSS.escape(accountQuota)}"]`)?.focus({preventScroll:true});
        }
        return;
      }
      if (action !== 'list' && action !== 'cancel') busy = '';
      if (action === 'quota-all') {
        if (data.quotaBatch) {
          const { total, needsLogin, failures } = data.quotaBatch;
          quotaFailures.clear();
          for (const failure of failures) quotaFailures.set(failure.id, failure.message);
          const parts = [`已更新 ${total - failures.length - needsLogin} 個帳號`];
          if (needsLogin) parts.push(`${needsLogin} 個需重新登入`);
          if (failures.length) parts.push(`${failures.length} 個更新失敗`);
          showBatchStatus(parts.join('，') + '。', failures.length > 0);
        } else {
          showBatchStatus(data.error || '', Boolean(data.error));
        }
      }
      if (action === 'quota') {
        if (!data.error) quotaFailures.delete(quotaId);
        quotaId = null;
        showBatchStatus('');
      }
      if (data.error) {
        if (Array.isArray(data.accounts)) model = data;
        byId('status').textContent = action === 'quota-all' ? '' : data.error;
      } else {
        model = data;
        if (action === 'switch') {
          selection = null;
          quotaFailures.clear();
          showBatchStatus('');
        }
        const messages = {
          save: '已儲存目前帳號。',
          add: '登入操作已結束。',
          cancel: '已要求取消登入。',
          quota: '已更新額度。'
        };
        byId('status').textContent = model.supported
          ? (action === 'quota-all' ? '' : messages[action] || model.status || '')
          : '目前只支援 Windows 上的檔案型 ChatGPT 登入。';
      }
      if (action === 'list' && !byId('quota-batch-status').textContent) showBatchStatus('');
      update();
    },
    attached: () => mount.isConnected,
    dispose() {
      if (dialog.open) dialog.close();
      mount.remove();
      delete window.__kenAccountPanel;
    }
  };
  return true;
})()
