import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createAccountSwitcher } from '../packaging/payload/theme/account-switcher.mjs';

const auth = account => JSON.stringify({
  tokens: {
    access_token: 'fake', refresh_token: 'fake', account_id: account.workspace,
    id_token: '.' + Buffer.from(JSON.stringify({ sub: account.user, email: account.email })).toString('base64url') + '.'
  }
});
const quota = accountId => ({
  accountId, rateLimits: { planType: 'plus', primary: { usedPercent: 24, windowDurationMins: 300 } }
});

test('automatic refresh skips rejected credentials, repeats on time and yields to manual actions', { timeout: 3500 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'codex-theme-account-test-'));
  try {
    let time = 1_000;
    let currentReads = 0;
    let block = false;
    let blockInspect = false;
    let startBlocked;
    const blocked = new Promise(resolve => { startBlocked = resolve; });
    let startInspect;
    const inspecting = new Promise(resolve => { startInspect = resolve; });
    let releaseInspect;
    const attempts = [];
    const [active, healthy, expired, transient] = ['active', 'healthy', 'expired', 'transient'].map(id => ({
      id, user: id, workspace: id, email: id + '@example.invalid', plan: 'plus'
    }));
    await writeFile(join(dir, 'auth.json'), auth(active));
    await writeFile(join(dir, 'accounts.json'), JSON.stringify({
      accounts: [healthy, expired, transient].map(account => ({
        ...account, encrypted: Buffer.from(auth(account)).toString('base64'),
        quota: { fiveHour: 63, updatedAt: 500 }
      }))
    }));
    const switcher = createAccountSwitcher({
      root: dir, home: dir, now: () => time,
      getCurrentLimits: async fresh => { if (fresh) currentReads++; return quota(active.workspace); },
      async run(action, input) {
        if (action !== 'inspect') return input;
        if (blockInspect) await new Promise(resolve => { releaseInspect = resolve; startInspect(); });
        return '{"cli":"mock"}';
      },
      openLogin: (_, stage) => {
        let finish;
        return {
          initialized() {},
          async request(method) {
            if (method === 'initialize') return {};
            const id = JSON.parse(await readFile(join(stage, 'auth.json'), 'utf8')).tokens.account_id;
            attempts.push(id);
            if (id === healthy.id && block) {
              return new Promise(resolve => { finish = resolve; startBlocked(); });
            }
            if (id === expired.id) throw Error('HTTP 401 refresh_token_invalidated');
            if (id === transient.id) throw Error('HTTP 503');
            return quota(id);
          },
          async close() { finish?.(null); }
        };
      }
    });
    const first = switcher.refreshIfDue();
    assert.equal(switcher.refreshIfDue(), null);
    const result = await first;
    assert.equal(result.refreshMinutes, 30);
    assert.equal(result.quotaBatch.needsLogin, 1);
    assert.deepEqual(result.quotaBatch.failures.map(failure => failure.id), ['transient']);
    assert.equal(result.accounts.find(account => account.id === expired.id).needsLogin, true);
    assert.equal(result.accounts.find(account => account.id === expired.id).quota.fiveHour, 63);
    assert.equal(result.accounts.find(account => account.id === healthy.id).quota.fiveHour, 76);
    time += 30 * 60 * 1000 - 1;
    assert.equal(switcher.refreshIfDue(), null);
    time++;
    await switcher.refreshIfDue();
    assert.equal(currentReads, 2);
    assert.deepEqual(attempts, ['healthy', 'expired', 'transient', 'healthy', 'transient']);
    time += 30 * 60 * 1000;
    block = true;
    const interrupted = switcher.refreshIfDue();
    await blocked;
    assert.equal((await switcher.request('save')).error, undefined);
    assert.equal(await interrupted, null);
    assert.deepEqual(attempts.slice(-2), ['transient', 'healthy']);
    time += 30 * 60 * 1000;
    blockInspect = true;
    const interruptedInspect = switcher.refreshIfDue();
    await inspecting;
    assert.equal((await switcher.request('save')).error, undefined);
    assert.equal(await interruptedInspect, null);
    releaseInspect();
    assert.equal(await readFile(join(dir, 'auth.json'), 'utf8'), auth(active));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
