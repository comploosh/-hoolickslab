export type HolikGameId = 'portal' | 'catcher' | 'slingshot';

export interface GameRunRecord {
  score: number;
  level: number;
  date: string;
}

export interface GameLeaderboardEntry {
  bestScore: number;
  gamesPlayed: number;
  topRuns: GameRunRecord[];
}

export type HolikGamesLeaderboard = Record<HolikGameId, GameLeaderboardEntry>;

export interface GameCatalogItem {
  id: HolikGameId;
  title: string;
  subtitle: string;
  badgeText: string;
  instructions: string;
  controlsHint: string;
}

export const HOLIK_GAMES_STORAGE_KEY = 'holik_games_leaderboard_v1';
export const DEFAULT_SITE_URL = 'https://workers.dev';

export const GAME_CATALOG: GameCatalogItem[] = [
  {
    id: 'portal',
    title: 'שער החוליקים',
    subtitle: 'נתב נחיל חוליקים זוהרים דרך מכשולים אל מערבולת הזהב',
    badgeText: 'אסטרטגיה ופיזיקה',
    instructions:
      'גררו על הבמה כדי למתוח מגני אנרגיה מחזירי חלקיקים. כוונו את זרם החוליקים אל שער הזהב והימנעו ממערבולות אדומות.',
    controlsHint: 'גרירת עכבר/מגע מותחת מחזיר אנרגיה (עד 4 פעילים בו־זמנית)',
  },
  {
    id: 'catcher',
    title: 'לוכד החוליקים',
    subtitle: 'תפוס חוליקים נדירים בסל המגנטי ובנה רצפי ניקוד מהירים',
    badgeText: 'רפלקסים וזריזות',
    instructions:
      'הזיזו את הסל המגנטי בתחתית הבמה כדי ללכוד חוליקי זהב, סייבר וקשת מיוחדים — והתחמקו מפצצות הרשת הכהות.',
    controlsHint: 'הזזת עכבר/אצבע על הבמה או מקשי חצים / A-D במקלדת',
  },
  {
    id: 'slingshot',
    title: 'קלע החוליק',
    subtitle: 'מתח, כוון מסלול בליסטי ופוצץ מטרות קריסטל בפיזיקה אמיתית',
    badgeText: 'דיוק וקליעה למטרה',
    instructions:
      'משכו את החוליק אחורה מהקלע, בדקו את קו המסלול המנוקד ושחררו לפגיעה בקריסטלים ובקופסאות בונוס. פגיעה רצופה מעניקה כדורים נוספים.',
    controlsHint: 'לחיצה ומשיכה אחורה באזור הקלע ושחרור לשיגור',
  },
];

export function createEmptyLeaderboard(): HolikGamesLeaderboard {
  return {
    portal: { bestScore: 0, gamesPlayed: 0, topRuns: [] },
    catcher: { bestScore: 0, gamesPlayed: 0, topRuns: [] },
    slingshot: { bestScore: 0, gamesPlayed: 0, topRuns: [] },
  };
}

export function sanitizeLeaderboard(raw: unknown): HolikGamesLeaderboard {
  const base = createEmptyLeaderboard();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  for (const id of ['portal', 'catcher', 'slingshot'] as const) {
    const entry = obj[id];
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const topRuns: GameRunRecord[] = [];

    if (Array.isArray(rec.topRuns)) {
      for (const item of rec.topRuns) {
        if (!item || typeof item !== 'object') continue;
        const r = item as Record<string, unknown>;
        const score = typeof r.score === 'number' && Number.isFinite(r.score) && r.score >= 0
          ? Math.floor(r.score)
          : null;
        const level = typeof r.level === 'number' && Number.isFinite(r.level) && r.level >= 1
          ? Math.floor(r.level)
          : 1;
        const date = typeof r.date === 'string' && r.date.trim() ? r.date.trim().slice(0, 32) : '';
        if (score !== null && score > 0) {
          topRuns.push({ score, level, date });
        }
      }
    }

    topRuns.sort((a, b) => b.score - a.score);
    const trimmedRuns = topRuns.slice(0, 5);
    const maxRunScore = trimmedRuns[0]?.score ?? 0;
    const rawBest =
      typeof rec.bestScore === 'number' && Number.isFinite(rec.bestScore) && rec.bestScore >= 0
        ? Math.floor(rec.bestScore)
        : 0;
    const rawPlayed =
      typeof rec.gamesPlayed === 'number' && Number.isFinite(rec.gamesPlayed) && rec.gamesPlayed >= 0
        ? Math.floor(rec.gamesPlayed)
        : 0;

    base[id] = {
      bestScore: Math.max(rawBest, maxRunScore),
      gamesPlayed: Math.max(rawPlayed, trimmedRuns.length),
      topRuns: trimmedRuns,
    };
  }

  return base;
}

export function loadLeaderboard(storage?: Pick<Storage, 'getItem'> | null): HolikGamesLeaderboard {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) return createEmptyLeaderboard();
  try {
    const raw = target.getItem(HOLIK_GAMES_STORAGE_KEY);
    if (!raw) return createEmptyLeaderboard();
    return sanitizeLeaderboard(JSON.parse(raw));
  } catch {
    return createEmptyLeaderboard();
  }
}

export function recordLeaderboardRun(
  current: HolikGamesLeaderboard,
  gameId: HolikGameId,
  score: number,
  level: number,
  dateLabel?: string
): { next: HolikGamesLeaderboard; isNewRecord: boolean } {
  const cleanScore = Math.max(0, Math.floor(Number.isFinite(score) ? score : 0));
  const cleanLevel = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  const prevEntry = current[gameId] ?? { bestScore: 0, gamesPlayed: 0, topRuns: [] };
  const isNewRecord = cleanScore > 0 && cleanScore > prevEntry.bestScore;

  const stamp =
    dateLabel ??
    new Date().toLocaleDateString('he-IL', {
      day: '2-digit',
      month: '2-digit',
    });

  const nextRuns =
    cleanScore > 0
      ? [...prevEntry.topRuns, { score: cleanScore, level: cleanLevel, date: stamp }]
          .sort((a, b) => b.score - a.score)
          .slice(0, 5)
      : prevEntry.topRuns.slice(0, 5);

  const next: HolikGamesLeaderboard = {
    ...current,
    [gameId]: {
      bestScore: Math.max(prevEntry.bestScore, cleanScore),
      gamesPlayed: prevEntry.gamesPlayed + 1,
      topRuns: nextRuns,
    },
  };

  return { next, isNewRecord };
}

export function saveLeaderboard(
  board: HolikGamesLeaderboard,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) return;
  try {
    target.setItem(HOLIK_GAMES_STORAGE_KEY, JSON.stringify(board));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function getGameMeta(gameId: HolikGameId): GameCatalogItem {
  return GAME_CATALOG.find((g) => g.id === gameId) ?? GAME_CATALOG[0];
}

export function formatShareScoreText(
  gameId: HolikGameId,
  score: number,
  siteUrl: string = DEFAULT_SITE_URL
): string {
  const meta = getGameMeta(gameId);
  const cleanScore = Math.max(0, Math.floor(Number.isFinite(score) ? score : 0));
  const cleanUrl = siteUrl.trim() || DEFAULT_SITE_URL;
  return `🏆 שיא חדש במעבדת החוליקים!\n🎮 משחק: ${meta.title}\n⭐ שיא: ${cleanScore.toLocaleString('he-IL')} נקודות\nבואו לשחק ולנסות לשבור את השיא: ${cleanUrl}`;
}

/**
 * Pure line-segment reflection helper for the Portal game deflectors.
 * Checks intersection/proximity of particle circle (x, y, r) against segment (x1,y1)-(x2,y2).
 */
export function bounceParticleOffSegment(
  x: number,
  y: number,
  vx: number,
  vy: number,
  r: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  restitution = 0.96
): { hit: boolean; x: number; y: number; vx: number; vy: number } {
  const segX = x2 - x1;
  const segY = y2 - y1;
  const segLenSq = segX * segX + segY * segY;
  if (segLenSq < 1) {
    return { hit: false, x, y, vx, vy };
  }

  const t = Math.max(0, Math.min(1, ((x - x1) * segX + (y - y1) * segY) / segLenSq));
  const closestX = x1 + t * segX;
  const closestY = y1 + t * segY;
  const dx = x - closestX;
  const dy = y - closestY;
  const distSq = dx * dx + dy * dy;
  const minDist = r + 3.5;

  if (distSq > minDist * minDist || distSq < 0.0001) {
    return { hit: false, x, y, vx, vy };
  }

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  const dot = vx * nx + vy * ny;

  // Push outside capsule radius
  const pushedX = closestX + nx * minDist;
  const pushedY = closestY + ny * minDist;

  if (dot >= 0) {
    return { hit: false, x: pushedX, y: pushedY, vx, vy };
  }

  const rvx = (vx - 2 * dot * nx) * restitution;
  const rvy = (vy - 2 * dot * ny) * restitution;
  return { hit: true, x: pushedX, y: pushedY, vx: rvx, vy: rvy };
}

/**
 * Computes slingshot launch velocity from pull vector, clamped cleanly to maxPull.
 */
export function computeSlingshotVelocity(
  anchorX: number,
  anchorY: number,
  pullX: number,
  pullY: number,
  maxPull = 95,
  powerScale = 0.165
): { vx: number; vy: number; clampedX: number; clampedY: number; powerRatio: number } {
  const dx = anchorX - pullX;
  const dy = anchorY - pullY;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) {
    return { vx: 0, vy: 0, clampedX: anchorX, clampedY: anchorY, powerRatio: 0 };
  }
  const clampedDist = Math.min(maxPull, dist);
  const ratio = clampedDist / dist;
  const clampedX = anchorX - dx * ratio;
  const clampedY = anchorY - dy * ratio;
  return {
    vx: dx * ratio * powerScale,
    vy: dy * ratio * powerScale,
    clampedX,
    clampedY,
    powerRatio: clampedDist / maxPull,
  };
}
