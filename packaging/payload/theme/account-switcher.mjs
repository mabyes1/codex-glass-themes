import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';

class AccountError extends Error {}
class ReauthenticationRequired extends AccountError {
  constructor() { super('Codex 拒絕這份已儲存的登入，請重新登入此帳號。'); }
}

const quotaRefreshIntervalMs = 30 * 60 * 1000;

async function interruptible(promise, signal) {
  if (!signal) return promise;
  let abort;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      abort = () => reject(signal.reason);
      if (signal.aborted) abort();
      else signal.addEventListener('abort', abort, { once: true });
    })]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

function accountPlan(value) {
  switch (typeof value === 'string' ? value.toLowerCase() : '') {
    case 'plus': return 'plus';
    case 'pro':
    case 'prolite':
    case 'promax': return 'pro';
    case 'team':
    case 'business':
    case 'self_serve_business_prolite':
    case 'self_serve_business_usage_based': return 'business';
    case 'free': return 'free';
    case 'go': return 'go';
    case 'ent26':
    case 'enterprise_cbp_automation':
    case 'enterprise_cbp_usage_based':
    case 'enterprise': return 'enterprise';
    case 'education':
    case 'edu':
    case 'edu_plus':
    case 'edu_pro': return 'edu';
    default: return null;
  }
}

function readUsage(payload, account) {
  if (!payload || (payload.accountId && payload.accountId !== account.workspace)) return null;
  const quota = quotaSnapshot(payload);
  const plan = accountPlan((payload.rateLimitsByLimitId?.codex || payload.rateLimits)?.planType);
  return quota || plan ? { quota, plan, updatedAt: payload.updatedAt || Date.now() } : null;
}

function planClaim(claims, workspace) {
  const auth = claims['https://api.openai.com/auth'];
  return auth?.chatgpt_account_id === workspace ? accountPlan(auth.chatgpt_plan_type) : null;
}

function quotaSnapshot(payload) {
  if (!payload) return null;
  const limits = payload.rateLimitsByLimitId?.codex || payload.rateLimits;
  const windows = [limits?.primary, limits?.secondary];
  function remaining(minutes, fallback) {
    const slot = windows.find(value => value?.windowDurationMins === minutes)
      || (fallback?.windowDurationMins == null ? fallback : null);
    return Number.isFinite(slot?.usedPercent) ? Math.round(Math.max(0, Math.min(100, 100 - slot.usedPercent))) : null;
  }
  const fiveHour = remaining(300, limits?.primary);
  const weekly = remaining(10080, limits?.secondary);
  const count = payload.rateLimitResetCredits?.availableCount;
  const resetCredits = Number.isSafeInteger(count) && count >= 0 ? count : null;
  if (fiveHour === null && weekly === null && resetCredits === null) return null;
  return { fiveHour, weekly, resetCredits, updatedAt: payload.updatedAt || Date.now() };
}

function identity(bytes) {
  try {
    const { tokens } = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
    const { access_token, refresh_token, id_token, account_id } = tokens;
    if (![access_token, refresh_token, id_token, account_id].every(value => typeof value === 'string' && value)) return null;
    const claims = JSON.parse(Buffer.from(id_token.split('.')[1], 'base64url').toString('utf8'));
    const user = claims['https://api.openai.com/auth']?.chatgpt_user_id || claims.sub;
    const email = claims.email || claims['https://api.openai.com/profile']?.email;
    if (!user || typeof email !== 'string' || !email.includes('@')) return null;
    let plan = planClaim(claims, account_id);
    if (!plan) {
      try {
        plan = planClaim(JSON.parse(Buffer.from(access_token.split('.')[1], 'base64url').toString('utf8')), account_id);
      } catch {}
    }
    return { user, workspace: account_id, email, plan };
  } catch {
    return null;
  }
}

const sameAccount = (a, b) => Boolean(a && b && a.user === b.user && a.workspace === b.workspace);

async function read(path) {
  try { return await readFile(path); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return null; }
}

async function replace(path, data) {
  const temporary = path + '.theme-' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, data, { flag: 'wx', mode: 0o600 });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
}

function windows(script, action, input = '') {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Action', action],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    let output = '';
    const timeout = setTimeout(() => child.kill(), 12000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', text => { output += text; });
    child.stdin.on('error', () => {});
    child.on('error', reject);
    child.on('close', code => {
      clearTimeout(timeout);
      if (code === 0) resolve(output.trim());
      else reject(new Error('Windows operation failed'));
    });
    child.stdin.end(input);
  });
}

function loginServer(executable, home) {
  const env = { ...process.env, CODEX_HOME: home };
  for (const key of ['OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN']) delete env[key];
  const child = spawn(executable, ['app-server', '--stdio'], {
    env, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore']
  });
  const pending = new Map();
  let id = 0;
  let finish;
  const completed = new Promise(resolve => { finish = resolve; });
  const closed = new Promise(resolve => child.once('close', resolve));
  const send = message => child.stdin.write(JSON.stringify(message) + '\n');
  function disconnect() {
    for (const request of pending.values()) request(null);
    pending.clear();
    finish(null);
  }
  child.on('error', disconnect);
  child.once('close', disconnect);
  child.stdin.on('error', disconnect);
  createInterface({ input: child.stdout }).on('line', line => {
    try {
      const message = JSON.parse(line);
      if (message.method === 'account/login/completed') finish(message.params);
      pending.get(message.id)?.(message.result, message.error);
    } catch {}
  });
  return {
    completed,
    initialized: () => send({ method: 'initialized' }),
    request(method, params) {
      return new Promise((resolve, reject) => {
        const requestId = ++id;
        const consume = (result, error) => {
          clearTimeout(timeout);
          pending.delete(requestId);
          if (result != null) {
            resolve(result);
          } else {
            reject(new Error(error?.message || 'Login RPC failed'));
          }
        };
        const timeout = setTimeout(() => consume(null), 15000);
        pending.set(requestId, consume);
        send({ id: requestId, method, params });
      });
    },
    async close() {
      child.stdin.end();
      const timeout = setTimeout(() => child.kill(), 1000);
      await closed;
      clearTimeout(timeout);
    }
  };
}

export function createAccountSwitcher({
  root, script, getTarget, quit, getCurrentLimits = async () => null,
  home = process.env.CODEX_HOME || join(homedir(), '.codex'),
  run = (action, input) => windows(script, action, input),
  openLogin = loginServer,
  pause = delay,
  now = Date.now
}) {
  const store = join(root, 'accounts.json');
  const liveAuth = join(home, 'auth.json');
  const status = join(root, 'switch-status.json');
  let phase = '';
  let login = null;
  let activeUsage = null;
  let nextQuotaRefresh = 0;
  let automaticRefresh = null;
  let automaticController = null;
  const savedPlanReads = new Map();
  const getAccounts = async () => JSON.parse(await read(store) || '{"accounts":[]}').accounts;
  const inspect = async () => JSON.parse(await run('inspect'));

  async function checkStorage() {
    const config = (await read(join(home, 'config.toml')))?.toString('utf8') || '';
    const setting = config.split(/^[ \t]*\[/m, 1)[0].match(/^[ \t]*cli_auth_credentials_store[ \t]*=[ \t]*([^\r\n#]+)/m);
    const ageStore = await access(join(home, 'secrets', 'codex_auth.age')).then(() => true, () => false);
    if (ageStore || (setting && !/^["']file["']$/.test(setting[1].trim()))) {
      throw new AccountError('目前只支援 Windows 上的檔案型 ChatGPT 登入。');
    }
  }

  async function save(bytes, account, usage, needsLogin = false) {
    const accounts = await getAccounts();
    const old = accounts.find(value => sameAccount(value, account));
    const encrypted = await run('protect', bytes.toString('base64'));
    if (!encrypted) throw new Error('Credential protection failed');
    const next = {
      ...account, id: old?.id || randomUUID(), encrypted,
      quota: usage?.quota || old?.quota,
      plan: usage?.plan || account.plan || accountPlan(old?.plan)
    };
    if (needsLogin) next.needsLogin = true;
    const entries = old ? accounts.map(value => value.id === old.id ? next : value) : [...accounts, next];
    await replace(store, JSON.stringify({ accounts: entries }));
  }

  async function rememberRejectedLogin(selected) {
    const accounts = await getAccounts();
    const current = accounts.find(account => account.id === selected.id);
    if (!current || current.encrypted !== selected.encrypted || current.needsLogin) return;
    current.needsLogin = true;
    await replace(store, JSON.stringify({ accounts }));
  }

  async function savedPlan(account) {
    const plan = accountPlan(account.plan);
    if (plan) return plan;
    const cached = savedPlanReads.get(account.id);
    if (cached?.encrypted === account.encrypted) return cached.plan;
    const lookup = run('unprotect', account.encrypted).then(value => {
      const login = identity(Buffer.from(value, 'base64'));
      return sameAccount(login, account) ? login.plan : null;
    }).catch(() => null);
    savedPlanReads.set(account.id, { encrypted: account.encrypted, plan: lookup });
    return lookup;
  }

  async function model() {
    const bytes = await read(liveAuth);
    const active = identity(bytes);
    const fileMode = await checkStorage().then(() => true, () => false);
    const accounts = await getAccounts();
    const currentUsage = active ? await readCurrentUsage(active) : null;
    const savedActive = accounts.find(account => sameAccount(account, active));
    const currentPlan = currentUsage?.plan || active?.plan || accountPlan(savedActive?.plan);
    return {
      phase, supported: fileMode && (!bytes || Boolean(active)), current: active?.email || '',
      currentQuota: currentUsage?.quota || savedActive?.quota || null,
      currentPlan, refreshMinutes: quotaRefreshIntervalMs / 60000,
      accounts: await Promise.all(accounts.map(async account => ({
        id: account.id, email: account.email, active: sameAccount(account, active),
        quota: account.quota || null, plan: sameAccount(account, active) ? currentPlan : await savedPlan(account),
        needsLogin: account.needsLogin === true && !sameAccount(account, active)
      }))),
      status: JSON.parse(await read(status) || 'null')
    };
  }

  async function readCurrentUsage(account, refresh = false, signal) {
    const payload = await interruptible(getCurrentLimits(refresh).catch(() => null), signal);
    const usage = readUsage(payload, account);
    if (usage && (!sameAccount(activeUsage?.account, account) || usage.updatedAt >= activeUsage.usage.updatedAt)) {
      activeUsage = { account, usage };
    }
    if (refresh) return usage;
    return sameAccount(activeUsage?.account, account) ? activeUsage.usage : null;
  }

  async function refreshQuota(id, signal) {
    const activeBytes = await read(liveAuth);
    const active = identity(activeBytes);
    const accounts = await getAccounts();
    const selected = accounts.find(account => account.id === id);
    if (id === 'current' || sameAccount(selected, active)) {
      if (!active) throw new AccountError('目前沒有登入的 ChatGPT 帳號。');
      const usage = await readCurrentUsage(active, true, signal);
      if (!usage?.quota) throw new AccountError('目前帳號的額度暫時讀不到。');
      const latest = await read(liveAuth);
      signal?.throwIfAborted();
      if (accounts.some(account => sameAccount(account, active)) && sameAccount(identity(latest), active)) {
        await save(latest, active, usage);
      }
      return;
    }
    if (!selected) throw new AccountError('找不到這個已儲存的帳號。');
    if (selected.needsLogin) throw new ReauthenticationRequired();
    const { cli } = await interruptible(inspect(), signal);
    if (!cli) throw new AccountError('找不到 Codex 官方程式，暫時無法讀取額度。');
    signal?.throwIfAborted();
    const bytes = Buffer.from(await interruptible(run('unprotect', selected.encrypted), signal), 'base64');
    signal?.throwIfAborted();
    if (!sameAccount(identity(bytes), selected)) {
      await rememberRejectedLogin(selected);
      throw new ReauthenticationRequired();
    }

    const stage = await mkdtemp(join(root, 'limits-'));
    const stageAuth = join(stage, 'auth.json');
    let client, usage, quotaError, closing;
    const closeClient = () => closing ??= client?.close();
    const cancelClient = () => { closeClient()?.catch(() => {}); };
    try {
      await writeFile(join(stage, 'config.toml'), 'cli_auth_credentials_store = "file"\n');
      await writeFile(stageAuth, bytes, { mode: 0o600 });
      signal?.throwIfAborted();
      client = openLogin(cli, stage);
      signal?.addEventListener('abort', cancelClient, { once: true });
      await client.request('initialize', { clientInfo: { name: 'codex-glass-themes', version: '1.0' } });
      signal?.throwIfAborted();
      client.initialized();
      const result = await client.request('account/rateLimits/read');
      usage = readUsage(result, selected);
    } catch (error) {
      if (!signal?.aborted && /\b(?:401|unauthorized|invalid_grant|refresh_token_(?:reused|invalidated|expired|revoked))\b/i.test(error.message)) {
        quotaError = new ReauthenticationRequired();
      }
      // Keep any rotated credentials from the isolated profile even if the usage read fails.
    } finally {
      signal?.removeEventListener('abort', cancelClient);
      try {
        await closeClient();
        const latest = await read(stageAuth);
        const refreshed = identity(latest);
        if (!sameAccount(identity(await read(liveAuth)), selected)) {
          const rejected = quotaError instanceof ReauthenticationRequired;
          if (sameAccount(refreshed, selected) && (usage || !latest.equals(bytes))) {
            await save(latest, refreshed, usage, rejected);
          } else if (rejected) {
            await rememberRejectedLogin(selected);
          }
        }
      } finally {
        await rm(stage, { recursive: true, force: true });
      }
    }
    signal?.throwIfAborted();
    if (!usage?.quota) throw quotaError || new AccountError('這個帳號的額度暫時讀不到，已保留上次數字。');
  }

  async function refreshAllQuotas(onProgress, signal) {
    const active = identity(await read(liveAuth));
    const accounts = await getAccounts();
    const ids = accounts.filter(account => !sameAccount(account, active)).map(account => account.id);
    if (active) ids.unshift('current');
    if (!ids.length) throw new AccountError('目前沒有可更新的帳號。');
    const failures = [];
    let needsLogin = 0;
    onProgress({ completed: 0, total: ids.length });
    for (const [index, id] of ids.entries()) {
      signal?.throwIfAborted();
      try {
        await refreshQuota(id, signal);
      } catch (error) {
        signal?.throwIfAborted();
        if (error instanceof ReauthenticationRequired) needsLogin++;
        else failures.push({ id, message: error instanceof AccountError ? error.message : '額度暫時讀不到。' });
      }
      onProgress({ completed: index + 1, total: ids.length });
    }
    return { total: ids.length, needsLogin, failures };
  }

  async function signIn(id) {
    const operation = login;
    let stage, client, timeout;
    try {
      const expected = id && (await getAccounts()).find(account => account.id === id);
      if (id && !expected) throw new AccountError('找不到要重新登入的帳號。');
      const { cli } = await inspect();
      if (operation.canceled) return;
      if (!cli) throw new AccountError('找不到 Codex 官方登入程式。');
      stage = await mkdtemp(join(root, 'login-'));
      await writeFile(join(stage, 'config.toml'), 'cli_auth_credentials_store = "file"\n');
      if (operation.canceled) return;
      client = openLogin(cli, stage);
      operation.client = client;
      await client.request('initialize', { clientInfo: { name: 'codex-glass-themes', version: '1.0' } });
      if (operation.canceled) return;
      client.initialized();
      const result = await client.request('account/login/start', { type: 'chatgpt' });
      operation.id = result.loginId;
      const url = new URL(result.authUrl);
      if (result.type !== 'chatgpt' || !operation.id || url.origin !== 'https://auth.openai.com') {
        throw new AccountError('Codex 沒有提供預期的官方登入頁。');
      }
      if (operation.canceled) return;
      await run('browser', url.href);
      const completed = await Promise.race([
        client.completed,
        new Promise(resolve => { timeout = setTimeout(() => resolve(null), 180000); })
      ]);
      if (operation.canceled) return;
      if (completed?.loginId !== operation.id || completed?.success !== true) {
        throw new AccountError('登入沒有完成，請再試一次。');
      }
      const bytes = await read(join(stage, 'auth.json'));
      const account = identity(bytes);
      if (!account) throw new AccountError('登入已完成，但沒有找到可儲存的 ChatGPT 帳號。');
      if (expected && !sameAccount(expected, account)) {
        throw new AccountError('登入的帳號或工作區與這張卡不同，請改用這張卡的登入。');
      }
      await save(bytes, account);
      nextQuotaRefresh = 0;
    } catch (error) {
      if (!operation.canceled) throw error;
    } finally {
      clearTimeout(timeout);
      await client?.close();
      if (stage) await rm(stage, { recursive: true, force: true });
    }
  }

  async function waitFor(check, duration) {
    const deadline = Date.now() + duration;
    do {
      if (await check()) return true;
      if (Date.now() >= deadline) break;
      await pause(650);
    } while (true);
    return false;
  }

  async function desktopStopped() {
    const { mains, desktopServers } = await inspect();
    return mains.length === 0 && desktopServers.length === 0;
  }

  async function commitAuth(expected, next) {
    const result = await run('commit', JSON.stringify({
      home, expected: expected.toString('base64'), next: next.toString('base64')
    }));
    if (result === 'committed') return true;
    if (result === 'conflict' || result === 'busy') return false;
    throw new Error('Unexpected authentication commit result');
  }

  async function switchTo(id) {
    const account = (await getAccounts()).find(value => value.id === id);
    if (!account) throw new AccountError('找不到這個已儲存的帳號。');
    if (account.needsLogin) throw new ReauthenticationRequired();
    const target = await getTarget();
    const { mains } = await inspect();
    if (!target || mains.length !== 1 || mains[0] !== target) {
      throw new AccountError('請在預設的 Codex 視窗切換帳號。');
    }
    let original = await read(liveAuth);
    const current = identity(original);
    if (!current) throw new AccountError('請先登入目前的 Codex 帳號。');
    if (sameAccount(current, account)) return;
    const incoming = Buffer.from(await run('unprotect', account.encrypted), 'base64');
    if (!sameAccount(identity(incoming), account)) throw new AccountError('登入資料無法使用，請重新加入這個帳號。');

    const currentUsage = await readCurrentUsage(current);
    await save(original, current, currentUsage);
    await replace(status, JSON.stringify('等待 Codex 結束後切換帳號。'));
    let changed = false;
    try {
      await quit();
      if (!await waitFor(desktopStopped, 30000)) {
        throw new AccountError('Codex 桌面版還沒退出，登入維持原帳號。');
      }
      await checkStorage();
      for (let attempt = 0; attempt < 3; attempt++) {
        original = await read(liveAuth);
        if (!sameAccount(identity(original), current)) {
          throw new AccountError('登入狀態已由其他程式更新，這次保留目前的帳號。');
        }
        await save(original, identity(original), currentUsage);
        if (!await desktopStopped()) throw new AccountError('Codex 桌面版已經重開，這次保留目前的帳號。');
        changed = await commitAuth(original, incoming);
        if (changed) break;
      }
      if (!changed) throw new AccountError('登入資料仍在更新，已保留目前的帳號。請再切換一次。');
      await run('activate');
    } catch (error) {
      const idle = await desktopStopped().catch(() => false);
      const restored = changed && idle && await commitAuth(incoming, original).catch(() => false);
      await replace(status, JSON.stringify(restored ? 'Codex 重開失敗，已還原原本的帳號。'
        : error instanceof AccountError ? error.message : '切換中斷，請確認目前的登入帳號。'));
      if (idle) await run('activate').catch(() => {});
      throw error;
    }

    const opened = await waitFor(async () => {
      const next = await getTarget();
      return Boolean(next && next !== target);
    }, 40000);
    const activeAuth = await read(liveAuth);
    const matches = sameAccount(identity(activeAuth), account);
    if (!opened && matches && await desktopStopped().catch(() => false)) {
      const restored = await commitAuth(activeAuth, original).catch(() => false);
      const message = restored ? 'Codex 沒有重新開啟，已還原原本的帳號。'
        : 'Codex 沒有重新開啟，請從原本的入口開啟並確認帳號。';
      await replace(status, JSON.stringify(message));
      await run('activate').catch(() => {});
      throw new AccountError(message);
    }
    await replace(status, JSON.stringify(opened && matches
      ? '已切換登入資料，Codex 已重新開啟。'
      : '登入資料已更新，請確認 Codex 的登入狀態。'));
  }

  async function handle(action, id, onProgress, signal) {
    if (action === 'list') return model();
    if (action === 'cancel') {
      const pending = login;
      if (pending) {
        pending.canceled = true;
        if (pending.id && pending.client) await pending.client.request('account/login/cancel', { loginId: pending.id }).catch(() => {});
        await pending.client?.close();
      }
      return model();
    }
    if (phase) throw new AccountError('已有帳號操作正在進行。');
    if (!['save', 'add', 'switch', 'quota', 'quota-all'].includes(action)) throw new AccountError('無法辨識這項帳號操作。');
    phase = action;
    if (action === 'add') login = { client: null, id: null, canceled: false };
    let quotaBatch;
    try {
      await mkdir(root, { recursive: true });
      await checkStorage();
      if (action === 'save') {
        const bytes = await read(liveAuth);
        const active = identity(bytes);
        if (!active) throw new AccountError('目前沒有可儲存的 ChatGPT 帳號。');
        await save(bytes, active, await readCurrentUsage(active));
      } else if (action === 'quota-all') {
        nextQuotaRefresh = now() + quotaRefreshIntervalMs;
        quotaBatch = await refreshAllQuotas(onProgress, signal);
      } else if (action === 'quota') {
        await refreshQuota(id);
      } else if (action === 'add') {
        await signIn(id);
      } else {
        await switchTo(id);
      }
    } finally {
      login = null;
      phase = '';
    }
    const view = await interruptible(model(), signal);
    return quotaBatch ? { ...view, quotaBatch } : view;
  }

  return {
    refreshIfDue() {
      if (phase || automaticRefresh || now() < nextQuotaRefresh) return null;
      nextQuotaRefresh = now() + quotaRefreshIntervalMs;
      automaticController = new AbortController();
      automaticRefresh = handle('quota-all', undefined, () => {}, automaticController.signal)
        .catch(() => null)
        .finally(() => { automaticRefresh = null; automaticController = null; });
      return automaticRefresh;
    },
    async request(action, id, onProgress = () => {}) {
      if (automaticRefresh && action !== 'list' && action !== 'cancel') {
        automaticController.abort();
        await automaticRefresh;
      }
      try { return await handle(action, id, onProgress); }
      catch (error) {
        const message = error instanceof AccountError ? error.message : '帳號操作未完成，請稍後再試。';
        if (action === 'quota') return { ...await model().catch(() => null), error: message };
        return { error: message };
      }
    }
  };
}
