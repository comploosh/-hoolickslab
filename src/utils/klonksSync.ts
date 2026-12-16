import type { SiteUser } from '../types/holik.ts';

export function applyOptimisticKlonkReward(user: SiteUser, earned: number): SiteUser {
  const delta = Math.max(0, Math.round(Number.isFinite(earned) ? earned : 0));
  return {
    ...user,
    klonks: Math.max(0, (Number(user.klonks) || 0) + delta),
  };
}

export interface ReconcileUserOptions {
  seqAtStart: number;
  currentSeq: number;
  allowLowerKlonks?: boolean;
}

/**
 * Reconciles a server user payload with local state without letting stale heartbeats
 * or out-of-order responses overwrite newly earned Klonks or unlocked Holiks.
 */
export function reconcileUserFromServer(
  localUser: SiteUser | null,
  serverUser: SiteUser,
  options: ReconcileUserOptions
): SiteUser | null {
  if (options.seqAtStart !== options.currentSeq) {
    return localUser;
  }
  if (!localUser) {
    return serverUser;
  }
  const mergedKlonks = options.allowLowerKlonks
    ? Math.max(0, Number(serverUser.klonks) || 0)
    : Math.max(Number(localUser.klonks) || 0, Number(serverUser.klonks) || 0);

  const mergedUnlocked = options.allowLowerKlonks
    ? [...serverUser.unlockedHolikIds]
    : Array.from(new Set([...localUser.unlockedHolikIds, ...serverUser.unlockedHolikIds]));

  return {
    ...serverUser,
    klonks: mergedKlonks,
    unlockedHolikIds: mergedUnlocked,
  };
}
