import type { HolikDef, HolikGameAbility, HolikGameId } from '../types/holik.ts';

export function formatKlonks(amount: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(amount) ? amount : 0));
  if (safe === 1) return '1 קלונק';
  return `${safe.toLocaleString('he-IL')} קלונקים`;
}

/**
 * Base reward on stage 1 is 5 Klonks.
 * Increases every few stages (every 3 cleared stages, NOT every single stage):
 * Stages 1-3 => 5, Stages 4-6 => 8, Stages 7-9 => 11, Stages 10-12 => 14, etc.
 */
export function computeStageKlonkReward(clearedLevel: number, klonkBonusPct = 0): number {
  const level = Math.max(1, Math.floor(Number.isFinite(clearedLevel) ? clearedLevel : 1));
  const stepIncreases = Math.floor((level - 1) / 3);
  const baseReward = 5 + stepIncreases * 3;
  const safeBonus = Math.max(0, Math.min(200, Number.isFinite(klonkBonusPct) ? klonkBonusPct : 0));
  return Math.max(5, Math.round(baseReward * (1 + safeBonus / 100)));
}

export function getHolikAbilitiesForGame(holik: HolikDef, gameId: HolikGameId): HolikGameAbility[] {
  if (holik.isStarter || !holik.abilities.length) return [];
  return holik.abilities.filter((a) => a.gameId === gameId);
}

export interface AggregatedGameBuffs {
  scoreMult: number;
  speedMult: number;
  magnetBonusPx: number;
  bonusTimeSec: number;
  extraLives: number;
  powerMult: number;
  miningYieldBonus: number;
  klonkBonusPct: number;
  shieldCharges: number;
  activeLabels: string[];
}

export function aggregateGameBuffs(holik: HolikDef, gameId: HolikGameId): AggregatedGameBuffs {
  const matched = getHolikAbilitiesForGame(holik, gameId);
  const buffs: AggregatedGameBuffs = {
    scoreMult: 1,
    speedMult: 1,
    magnetBonusPx: 0,
    bonusTimeSec: 0,
    extraLives: 0,
    powerMult: 1,
    miningYieldBonus: 0,
    klonkBonusPct: 0,
    shieldCharges: 0,
    activeLabels: [],
  };

  for (const ab of matched) {
    buffs.activeLabels.push(ab.label);
    switch (ab.abilityType) {
      case 'score_boost':
        buffs.scoreMult += ab.value / 100;
        break;
      case 'speed_boost':
        buffs.speedMult += ab.value / 100;
        break;
      case 'magnet_range':
        buffs.magnetBonusPx += Math.round(ab.value * 1.1);
        break;
      case 'bonus_time':
        buffs.bonusTimeSec += ab.value;
        break;
      case 'extra_life':
        buffs.extraLives += ab.value;
        break;
      case 'power_shot':
        buffs.powerMult += ab.value / 100;
        break;
      case 'mining_yield':
        buffs.miningYieldBonus += ab.value / 100;
        break;
      case 'klonk_bonus':
        buffs.klonkBonusPct += ab.value;
        break;
      case 'shield_charge':
        buffs.shieldCharges += ab.value;
        break;
    }
  }

  return buffs;
}

export function formatSessionDurationHe(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs} שע׳ ${String(mins).padStart(2, '0')} דק׳ ${String(secs).padStart(2, '0')} שנ׳`;
  }
  if (mins > 0) {
    return `${mins} דק׳ ${String(secs).padStart(2, '0')} שנ׳`;
  }
  return `${secs} שנ׳`;
}
