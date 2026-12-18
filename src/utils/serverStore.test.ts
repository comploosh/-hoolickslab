import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  adminAdjustUser,
  awardStageRewardToUser,
  buyHolikForUser,
  equipHolikForUser,
  flushStoreToDiskSync,
  getStoreHealthSnapshot,
  heartbeatUserSession,
  loginSiteUser,
  registerSiteUser,
  resetInMemoryStoreCacheForTests,
} from './serverStore.ts';
import worker from '../worker.js';

test('serverStore handles rapid indexed registration, login, reward clamping, shop purchase, and disk backup recovery', () => {
  const dataDir = path.resolve(process.cwd(), '.holik-data');
  const dbPath = path.join(dataDir, 'db.json');
  const bakPath = path.join(dataDir, 'db.bak.json');
  const hadDb = fs.existsSync(dbPath);
  const prevDb = hadDb ? fs.readFileSync(dbPath, 'utf8') : null;
  const hadBak = fs.existsSync(bakPath);
  const prevBak = hadBak ? fs.readFileSync(bakPath, 'utf8') : null;

  try {
    resetInMemoryStoreCacheForTests();
    const uname = `FastPlayer_${Date.now().toString(36)}`;
    const reg = registerSiteUser(uname, 'secret1234');
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    // Duplicate registration uses O(1) index and fails cleanly
    const dup = registerSiteUser(uname.toUpperCase(), 'secret1234');
    assert.equal(dup.ok, false);
    if (!dup.ok) assert.equal(dup.status, 409);

    // Award level 1 klonks cleanly
    const reward = awardStageRewardToUser(reg.userToken, 'minecraft', 1, reg.userSeal);
    assert.equal(reward.ok, true);
    if (!reward.ok) return;
    assert.equal(reward.earned, 5);

    // Seed heartbeats and flush synchronously to generate db.json + db.bak.json
    const hb = heartbeatUserSession(reg.userToken, reward.userSeal);
    assert.equal(hb.ok, true);
    flushStoreToDiskSync();

    // Perform one more mutation + sync flush so db.bak.json contains latest prior snapshot
    const equip = equipHolikForUser(reg.userToken, 'starter_2', hb.ok && 'userSeal' in hb ? hb.userSeal : undefined);
    assert.equal(equip.ok, true);
    heartbeatUserSession(reg.userToken);
    flushStoreToDiskSync();

    assert.equal(fs.existsSync(dbPath), true);
    assert.equal(fs.existsSync(bakPath), true);

    // Corrupt primary db.json and clear warm cache -> should recover seamlessly from db.bak.json
    fs.writeFileSync(dbPath, '{broken_json_on_crash', 'utf8');
    resetInMemoryStoreCacheForTests();

    const relogin = loginSiteUser(uname, 'secret1234');
    assert.equal(relogin.ok, true);
    if (!relogin.ok) return;
    assert.equal(relogin.user.username, uname);
    assert.ok(relogin.user.klonks >= reward.earned);

    const health = getStoreHealthSnapshot();
    assert.ok(health.usersCount >= 1);

    // Insufficient funds purchase fails cleanly
    const badBuy = buyHolikForUser(relogin.userToken, 'holik_250');
    assert.equal(badBuy.ok, false);

    // Extremely huge clearedLevel is clamped safely on the server
    const clamped = awardStageRewardToUser(relogin.userToken, 'minecraft', 9999999);
    assert.equal(clamped.ok, true);
    if (clamped.ok) {
      assert.ok(clamped.earned > 0 && clamped.earned < 50000);
    }

    // adminAdjustUser supports both addKlonks and deltaKlonks and password resets cleanly
    const adj = adminAdjustUser(relogin.user.id, { addKlonks: 150, newPassword: 'resetPass99' });
    assert.equal(adj.ok, true);
    const afterResetLogin = loginSiteUser(uname, 'resetPass99');
    assert.equal(afterResetLogin.ok, true);
    if (afterResetLogin.ok) {
      assert.ok(afterResetLogin.user.klonks >= (clamped.ok ? clamped.user.klonks : 0) + 150);
    }
  } finally {
    resetInMemoryStoreCacheForTests();
    if (hadDb && prevDb !== null) {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(dbPath, prevDb, 'utf8');
    } else if (fs.existsSync(dbPath)) {
      fs.unlinkSync(dbPath);
    }
    if (hadBak && prevBak !== null) {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(bakPath, prevBak, 'utf8');
    } else if (fs.existsSync(bakPath)) {
      fs.unlinkSync(bakPath);
    }
  }
});

test('Cloudflare Worker persists backups, recovers corrupted KV from holik_db_v1_bak and per-user shards, exposes /api/health, and enforces rate limits', async () => {
  const kvStore = new Map<string, string>();
  let putCalls = 0;
  let getCalls = 0;
  const mockKv = {
    async get(key: string, type?: string) {
      getCalls += 1;
      const val = kvStore.get(key);
      if (!val) return null;
      return type === 'json' ? JSON.parse(val) : val;
    },
    async put(key: string, value: string) {
      putCalls += 1;
      kvStore.set(key, value);
    },
    async delete(key: string) {
      kvStore.delete(key);
    },
  };

  const mockEnv = {
    HOLIK_KV: mockKv,
    SESSION_SECRET: 'worker-edge-test-secret-2026-strong',
    ADMIN_PASSWORD: 'admin-one-secret',
    ADMIN_PASSWORD_2: 'admin-two-secret',
    ASSETS: {
      async fetch() {
        return new Response('ok', { status: 200 });
      },
    },
  };

  const bgTasks: Promise<unknown>[] = [];
  const mockCtx = {
    waitUntil(p: Promise<unknown>) {
      bgTasks.push(Promise.resolve(p));
    },
  };

  // 1. Register user on Edge Worker -> writes primary DB, backup DB, and per-user shard
  const regRes = await worker.fetch(
    new Request('https://hoolickslab.comploo-sh.workers.dev/api/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '203.0.113.10',
      },
      body: JSON.stringify({ username: 'EdgeHero', password: 'edgePassword99' }),
    }),
    mockEnv,
    mockCtx
  );
  assert.equal(regRes.status, 201);
  const regJson = await regRes.json();
  assert.equal(regJson.ok, true);
  assert.ok(regJson.userToken);
  await Promise.all(bgTasks);

  // Confirm triple-redundancy KV entries exist
  assert.ok(kvStore.has('holik_db_v1'));
  assert.ok(kvStore.has('holik_db_v1_bak'));
  assert.ok(kvStore.has(`holik_user_v1:${regJson.user.id}`));

  // 2. Earn reward & verify persistence
  const rewardRes = await worker.fetch(
    new Request('https://hoolickslab.comploo-sh.workers.dev/api/user/reward', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regJson.userToken}`,
        'CF-Connecting-IP': '203.0.113.10',
      },
      body: JSON.stringify({ gameId: 'minecraft', clearedLevel: 4, klonkBonusPct: 20 }),
    }),
    mockEnv,
    mockCtx
  );
  assert.equal(rewardRes.status, 200);
  const rewardJson = await rewardRes.json();
  assert.equal(rewardJson.ok, true);
  assert.ok(rewardJson.user.klonks >= 8);
  await Promise.all(bgTasks);

  // 3. Simulate corrupt holik_db_v1 while keeping backup & per-user shard -> login with forceFresh should recover from holik_db_v1_bak
  kvStore.set('holik_db_v1', '{corrupt-primary-kv');
  const loginRes = await worker.fetch(
    new Request('https://hoolickslab.comploo-sh.workers.dev/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '203.0.113.11',
      },
      body: JSON.stringify({ username: 'EdgeHero', password: 'edgePassword99' }),
    }),
    mockEnv,
    mockCtx
  );
  assert.equal(loginRes.status, 200);
  const loginJson = await loginRes.json();
  assert.equal(loginJson.ok, true);
  assert.equal(loginJson.user.id, regJson.user.id);
  await Promise.all(bgTasks);

  // 4. Simulate wiped DB with per-user shard still intact -> heartbeat recovers from holik_user_v1:<id> even without userSeal!
  kvStore.delete('holik_db_v1');
  kvStore.delete('holik_db_v1_bak');
  const envFreshKv = { ...mockEnv, HOLIK_KV: { ...mockKv } };
  const hbRes = await worker.fetch(
    new Request('https://hoolickslab.comploo-sh.workers.dev/api/auth/heartbeat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginJson.userToken}`,
      },
      body: JSON.stringify({}),
    }),
    envFreshKv,
    mockCtx
  );
  assert.equal(hbRes.status, 200);
  const hbJson = await hbRes.json();
  assert.equal(hbJson.ok, true);
  assert.equal(hbJson.user.username, 'EdgeHero');
  assert.ok(hbJson.user.klonks >= rewardJson.earned);
  await Promise.all(bgTasks);

  // 5. /api/health returns fast healthy snapshot and security headers
  const healthRes = await worker.fetch(
    new Request('https://hoolickslab.comploo-sh.workers.dev/api/health'),
    envFreshKv,
    mockCtx
  );
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(healthRes.headers.get('Cache-Control'), 'no-store');
  const healthJson = await healthRes.json();
  assert.equal(healthJson.ok, true);
  assert.equal(healthJson.engine, 'worker-edge-v2');
  assert.equal(healthJson.kvBound, true);
  assert.ok(getCalls > 0 && putCalls > 0);

  // 6. Rate limiting triggers 429 on rapid burst login attempts from same IP
  let saw429 = false;
  for (let i = 0; i < 24; i++) {
    const burst = await worker.fetch(
      new Request('https://hoolickslab.comploo-sh.workers.dev/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.77',
        },
        body: JSON.stringify({ username: 'EdgeHero', password: 'wrong' }),
      }),
      envFreshKv,
      mockCtx
    );
    if (burst.status === 429) {
      saw429 = true;
      break;
    }
  }
  assert.equal(saw429, true);

  // 7. Admin verify -> adjust user (addKlonks + newPassword) -> login with new password -> delete user & revoke token
  const adminVerifyRes = await worker.fetch(
    new Request('https://hoolickslab.comploo-sh.workers.dev/api/admin-verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '203.0.113.55',
      },
      body: JSON.stringify({ password1: 'admin-one-secret', password2: 'admin-two-secret' }),
    }),
    envFreshKv,
    mockCtx
  );
  assert.equal(adminVerifyRes.status, 200);
  const { adminToken } = await adminVerifyRes.json();
  assert.ok(adminToken);

  const adjustRes = await worker.fetch(
    new Request(`https://hoolickslab.comploo-sh.workers.dev/api/admin/users/${regJson.user.id}/adjust`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ addKlonks: 75, newPassword: 'edgeNewPass77' }),
    }),
    envFreshKv,
    mockCtx
  );
  assert.equal(adjustRes.status, 200);
  await Promise.all(bgTasks);

  const reloginRes = await worker.fetch(
    new Request('https://hoolickslab.comploo-sh.workers.dev/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '203.0.113.56',
      },
      body: JSON.stringify({ username: 'EdgeHero', password: 'edgeNewPass77' }),
    }),
    envFreshKv,
    mockCtx
  );
  assert.equal(reloginRes.status, 200);
  const reloginJson = await reloginRes.json();
  assert.ok(reloginJson.user.klonks >= hbJson.user.klonks + 75);

  const delRes = await worker.fetch(
    new Request(`https://hoolickslab.comploo-sh.workers.dev/api/admin/users/${regJson.user.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    }),
    envFreshKv,
    mockCtx
  );
  assert.equal(delRes.status, 200);
  await Promise.all(bgTasks);

  const postDeleteHb = await worker.fetch(
    new Request('https://hoolickslab.comploo-sh.workers.dev/api/auth/heartbeat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${reloginJson.userToken}`,
      },
      body: JSON.stringify({}),
    }),
    envFreshKv,
    mockCtx
  );
  assert.equal(postDeleteHb.status, 401);
});

test('urgent sync flush preserves activeTokens immediately for buyHolikForUser after simulated restart and Worker resolves token shards', async () => {
  const dataDir = path.resolve(process.cwd(), '.holik-data');
  const dbPath = path.join(dataDir, 'db.json');
  const bakPath = path.join(dataDir, 'db.bak.json');
  const hadDb = fs.existsSync(dbPath);
  const prevDb = hadDb ? fs.readFileSync(dbPath, 'utf8') : null;
  const hadBak = fs.existsSync(bakPath);
  const prevBak = hadBak ? fs.readFileSync(bakPath, 'utf8') : null;

  try {
    resetInMemoryStoreCacheForTests();
    const reg = registerSiteUser(`ShopTester_${Date.now().toString(36)}`, 'shopPass123');
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    // Earn enough klonks (holik_51 costs 15 klonks)
    for (let i = 0; i < 3; i++) {
      const rw = awardStageRewardToUser(reg.userToken, 'snake', i + 1, reg.userSeal);
      assert.equal(rw.ok, true);
    }

    // Clear in-memory cache WITHOUT explicit flushStoreToDiskSync -> disk must already have user & token!
    resetInMemoryStoreCacheForTests();
    const buy = buyHolikForUser(reg.userToken, 'holik_51', reg.userSeal);
    assert.equal(buy.ok, true);
    if (buy.ok) {
      assert.equal(buy.user.activeHolikId, 'holik_51');
      assert.ok(buy.user.unlockedHolikIds.includes('holik_51'));
    }
  } finally {
    resetInMemoryStoreCacheForTests();
    if (hadDb && prevDb !== null) {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(dbPath, prevDb, 'utf8');
    } else if (fs.existsSync(dbPath)) {
      fs.unlinkSync(dbPath);
    }
    if (hadBak && prevBak !== null) {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(bakPath, prevBak, 'utf8');
    } else if (fs.existsSync(bakPath)) {
      fs.unlinkSync(bakPath);
    }
  }

  // Also test Cloudflare Worker buy-holik succeeding via KV token shard even without SESSION_SECRET env
  const kvStore = new Map<string, string>();
  const mockKv = {
    async get(key: string, type?: string) {
      const val = kvStore.get(key);
      if (!val) return null;
      return type === 'json' ? JSON.parse(val) : val;
    },
    async put(key: string, value: string) {
      kvStore.set(key, value);
    },
    async delete(key: string) {
      kvStore.delete(key);
    },
  };
  const mockEnv = {
    HOLIK_KV: mockKv,
    ASSETS: { async fetch() { return new Response('ok', { status: 200 }); } },
  };

  const regRes = await worker.fetch(
    new Request('https://hoolickslab.comploo-sh.workers.dev/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.40' },
      body: JSON.stringify({ username: 'WorkerShopBuyer', password: 'buyerPassword99' }),
    }),
    mockEnv
  );
  assert.equal(regRes.status, 201);
  const regJson = await regRes.json();

  // Confirm per-token KV shard was written
  const tokenKeys = Array.from(kvStore.keys()).filter((k) => k.startsWith('holik_tok_v1:'));
  assert.equal(tokenKeys.length, 1);

  for (let lv = 1; lv <= 3; lv++) {
    const rw = await worker.fetch(
      new Request('https://hoolickslab.comploo-sh.workers.dev/api/user/reward', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${regJson.userToken}`,
          'CF-Connecting-IP': '198.51.100.40',
        },
        body: JSON.stringify({ gameId: 'snake', clearedLevel: lv }),
      }),
      mockEnv
    );
    assert.equal(rw.status, 200);
  }

  const buyRes = await worker.fetch(
    new Request('https://hoolickslab.comploo-sh.workers.dev/api/user/buy-holik', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regJson.userToken}`,
      },
      body: JSON.stringify({ holikId: 'holik_51', userSeal: regJson.userSeal }),
    }),
    mockEnv
  );
  assert.equal(buyRes.status, 200);
  const buyJson = await buyRes.json();
  assert.equal(buyJson.ok, true);
  assert.equal(buyJson.user.activeHolikId, 'holik_51');
});

