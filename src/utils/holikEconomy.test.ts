import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_HOLIKS,
  getHolikById,
  SHOP_HOLIKS,
  SHOP_HOLIK_COUNT,
  STARTER_HOLIKS,
  STARTER_HOLIK_COUNT,
  TOTAL_HOLIK_COUNT,
} from '../data/holikCatalog';
import {
  aggregateGameBuffs,
  computeStageKlonkReward,
  formatKlonks,
  formatSessionDurationHe,
  getHolikAbilitiesForGame,
} from './holikEconomy';

test('Catalog contains exactly 50 free starter Holiks without abilities and 200 purchasable Holiks', () => {
  assert.equal(STARTER_HOLIK_COUNT, 50);
  assert.equal(SHOP_HOLIK_COUNT, 200);
  assert.equal(TOTAL_HOLIK_COUNT, 250);
  assert.equal(STARTER_HOLIKS.length, 50);
  assert.equal(SHOP_HOLIKS.length, 200);
  assert.equal(ALL_HOLIKS.length, 250);

  for (const starter of STARTER_HOLIKS) {
    assert.equal(starter.isStarter, true);
    assert.equal(starter.price, 0);
    assert.equal(starter.abilities.length, 0);
  }

  for (const paid of SHOP_HOLIKS) {
    assert.equal(paid.isStarter, false);
    assert.ok(paid.price >= 15);
    assert.ok(paid.abilities.length >= 1);
  }

  const pirate = getHolikById('holik_51');
  assert.equal(pirate.accessory, 'pirate_eyepatch');
  const chameleon = getHolikById('holik_52');
  assert.equal(chameleon.effect, 'color_shift');
});

test('Shop Holiks gradually increase game coverage and potency without strict monotonic increase every step', () => {
  const first10Avg =
    SHOP_HOLIKS.slice(0, 10).reduce((acc, h) => acc + h.abilities.length, 0) / 10;
  const last10Avg =
    SHOP_HOLIKS.slice(-10).reduce((acc, h) => acc + h.abilities.length, 0) / 10;
  assert.ok(last10Avg > first10Avg + 4);

  // Explicitly ensure not every consecutive Holik increases in covered games
  let nonIncreasingDropsOrTies = 0;
  for (let i = 1; i < SHOP_HOLIKS.length; i++) {
    if (SHOP_HOLIKS[i].abilities.length <= SHOP_HOLIKS[i - 1].abilities.length) {
      nonIncreasingDropsOrTies++;
    }
  }
  assert.ok(nonIncreasingDropsOrTies > 40);
});

test('computeStageKlonkReward starts at 5 Klonks and rises every few levels rather than every single level', () => {
  assert.equal(computeStageKlonkReward(1), 5);
  assert.equal(computeStageKlonkReward(2), 5);
  assert.equal(computeStageKlonkReward(3), 5);
  assert.equal(computeStageKlonkReward(4), 8);
  assert.equal(computeStageKlonkReward(6), 8);
  assert.equal(computeStageKlonkReward(7), 11);
  assert.equal(computeStageKlonkReward(10), 14);
  // With 20% Klonk bonus from a paid Holik:
  assert.equal(computeStageKlonkReward(1, 20), 6);
});

test('formatKlonks uses singular קלונק for 1 and plural קלונקים otherwise', () => {
  assert.equal(formatKlonks(1), '1 קלונק');
  assert.equal(formatKlonks(5), '5 קלונקים');
  assert.equal(formatKlonks(0), '0 קלונקים');
});

test('Starter Holiks grant no buffs while Shop Holiks aggregate buffs cleanly per game', () => {
  const starterBuffs = aggregateGameBuffs(STARTER_HOLIKS[0], 'minecraft');
  assert.equal(starterBuffs.scoreMult, 1);
  assert.equal(starterBuffs.activeLabels.length, 0);

  const mcHero = SHOP_HOLIKS.find((h) => getHolikAbilitiesForGame(h, 'minecraft').length > 0);
  assert.ok(mcHero);
  const heroBuffs = aggregateGameBuffs(mcHero, 'minecraft');
  assert.ok(heroBuffs.activeLabels.length >= 1);
});

test('formatSessionDurationHe formats seconds, minutes, and hours cleanly in Hebrew', () => {
  assert.equal(formatSessionDurationHe(42), '42 שנ׳');
  assert.equal(formatSessionDurationHe(125), '2 דק׳ 05 שנ׳');
  assert.equal(formatSessionDurationHe(3665), '1 שע׳ 01 דק׳ 05 שנ׳');
});

test('serverStore signed tokens and userSeal preserve sessions without false logouts and reject forged tokens', async () => {
  const {
    adminDeleteUser,
    awardStageRewardToUser,
    heartbeatUserSession,
    registerSiteUser,
    resolveUserToken,
  } = await import('./serverStore.ts');
  const uname = `test_sess_${Date.now()}`;
  const reg = registerSiteUser(uname, 'TestPass123');
  assert.equal(reg.ok, true);
  if (!reg.ok) return;

  assert.ok(reg.userToken.includes('.'));
  assert.ok(reg.userSeal.includes('.'));
  assert.ok(resolveUserToken(reg.userToken));

  const hb = heartbeatUserSession(reg.userToken, reg.userSeal);
  assert.equal(hb.ok, true);
  assert.equal(hb.user?.username, uname);

  // Forged token must be rejected cleanly
  assert.equal(resolveUserToken('forged.token'), null);
  const forgedHb = heartbeatUserSession('forged.token', reg.userSeal);
  assert.equal(forgedHb.ok, false);

  // Reward increments Klonks & issues updated userSeal
  const reward = awardStageRewardToUser(reg.userToken, 'portal', 1, reg.userSeal);
  assert.equal(reward.ok, true);
  if (reward.ok) {
    assert.equal(reward.user.klonks, 5);
  }

  // Cleanup test user from disk store
  adminDeleteUser(reg.user.id);
});

