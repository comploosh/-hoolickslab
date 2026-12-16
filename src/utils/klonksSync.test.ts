import test from 'node:test';
import assert from 'node:assert/strict';
import { applyOptimisticKlonkReward, reconcileUserFromServer } from './klonksSync';
import type { SiteUser } from '../types/holik';

function makeUser(overrides: Partial<SiteUser> = {}): SiteUser {
  return {
    id: 'usr_1',
    username: 'tester',
    createdAt: '2026-01-01T00:00:00.000Z',
    klonks: 10,
    unlockedHolikIds: ['holik_free_1'],
    activeHolikId: 'holik_free_1',
    totalLogins: 1,
    lastLoginAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('applyOptimisticKlonkReward adds earned klonks safely without mutating input', () => {
  const user = makeUser({ klonks: 12 });
  const updated = applyOptimisticKlonkReward(user, 5);
  assert.equal(updated.klonks, 17);
  assert.equal(user.klonks, 12);

  const nonNeg = applyOptimisticKlonkReward(user, -99);
  assert.equal(nonNeg.klonks, 12);
});

test('reconcileUserFromServer ignores stale in-flight heartbeat responses when seq advanced', () => {
  const localUser = makeUser({ klonks: 25 });
  const staleServer = makeUser({ klonks: 10 });

  const result = reconcileUserFromServer(localUser, staleServer, {
    seqAtStart: 2,
    currentSeq: 3,
    allowLowerKlonks: false,
  });

  assert.equal(result, localUser);
  assert.equal(result?.klonks, 25);
});

test('reconcileUserFromServer never reduces klonks or drops unlocked holiks when allowLowerKlonks is false', () => {
  const localUser = makeUser({
    klonks: 30,
    unlockedHolikIds: ['holik_free_1', 'holik_shop_55'],
  });
  const serverBehind = makeUser({
    klonks: 15,
    unlockedHolikIds: ['holik_free_1'],
  });

  const merged = reconcileUserFromServer(localUser, serverBehind, {
    seqAtStart: 4,
    currentSeq: 4,
    allowLowerKlonks: false,
  });

  assert.ok(merged);
  assert.equal(merged.klonks, 30);
  assert.deepEqual(merged.unlockedHolikIds, ['holik_free_1', 'holik_shop_55']);
});

test('reconcileUserFromServer accepts higher server klonks or explicit purchase reduction when allowLowerKlonks is true', () => {
  const localUser = makeUser({ klonks: 100 });
  const afterPurchase = makeUser({
    klonks: 40,
    unlockedHolikIds: ['holik_free_1', 'holik_shop_60'],
    activeHolikId: 'holik_shop_60',
  });

  const merged = reconcileUserFromServer(localUser, afterPurchase, {
    seqAtStart: 5,
    currentSeq: 5,
    allowLowerKlonks: true,
  });

  assert.ok(merged);
  assert.equal(merged.klonks, 40);
  assert.equal(merged.activeHolikId, 'holik_shop_60');
});
