export type HolikGameId = 'portal' | 'catcher' | 'slingshot';
export type HolikGameMode = 'classic' | 'daily';

export interface GameRunRecord {
  score: number;
  level: number;
  date: string;
  playerName?: string;
}

export interface GameLeaderboardEntry {
  bestScore: number;
  gamesPlayed: number;
  topRuns: GameRunRecord[];
}

export type HolikGamesLeaderboard = Record<HolikGameId, GameLeaderboardEntry>;

export interface DailyLeaderboardState {
  dateKey: string;
  entries: HolikGamesLeaderboard;
}

export interface GameCatalogItem {
  id: HolikGameId;
  title: string;
  subtitle: string;
  badgeText: string;
  instructions: string;
  controlsHint: string;
}

export const HOLIK_GAMES_STORAGE_KEY = 'holik_games_leaderboard_v1';
export const HOLIK_DAILY_STORAGE_KEY = 'holik_games_daily_v1';
export const HOLIK_PLAYER_NAME_KEY = 'holik_player_name_v1';
export const DEFAULT_SITE_URL = 'https://hoolickslab.comploo-sh.workers.dev/';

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

export function getDailyChallengeDateKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Deterministic Mulberry32 PRNG seeded from FNV-1a hash of the input string.
 * Guarantees identical obstacle layouts for all players on the same calendar date.
 */
export function createSeededRng(seedStr: string): () => number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  let state = h >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface DailyPortalObstacleLayout {
  portalX: number;
  portalY: number;
  portalR: number;
  portalQuota: number;
  voids: { x: number; y: number; r: number; phase: number }[];
  staticWalls: { x1: number; y1: number; x2: number; y2: number }[];
}

export function generatePortalLayout(
  level: number,
  width: number,
  height: number,
  dailyDateKey?: string | null
): DailyPortalObstacleLayout {
  const rng = dailyDateKey
    ? createSeededRng(`${dailyDateKey}:portal:level:${level}`)
    : Math.random;

  const portalX = dailyDateKey
    ? Math.max(width * 0.68, Math.min(width - 72, width * (0.7 + rng() * 0.18)))
    : Math.max(width * 0.72, width - 110);

  const portalY = dailyDateKey
    ? Math.max(92, Math.min(height - 84, height * (0.24 + rng() * 0.56)))
    : Math.max(100, Math.min(height - 90, height * (0.35 + (level % 3) * 0.2)));

  const portalR = Math.max(24, 32 - level);
  const portalQuota = 8 + level * 3;
  const voidCount = dailyDateKey ? Math.min(6, level + 1) : Math.min(5, level);

  const voids: { x: number; y: number; r: number; phase: number }[] = [];
  for (let i = 0; i < voidCount; i++) {
    const x = dailyDateKey
      ? width * (0.28 + ((i + 0.35) / Math.max(1, voidCount)) * 0.42) + (rng() - 0.5) * 28
      : width * (0.34 + (i / Math.max(1, voidCount)) * 0.34);
    const y = dailyDateKey
      ? Math.max(108, Math.min(height - 88, height * (0.2 + rng() * 0.6)))
      : Math.max(115, Math.min(height - 95, height * (0.28 + ((i * 0.27) % 0.52))));

    voids.push({
      x: Math.max(80, Math.min(width - 90, x)),
      y,
      r: 19 + Math.min(9, level * 1.5),
      phase: dailyDateKey ? rng() * Math.PI * 2 : i * 1.6,
    });
  }

  const staticWalls: { x1: number; y1: number; x2: number; y2: number }[] = [];
  if (dailyDateKey) {
    const wallCount = Math.min(3, Math.ceil(level / 2));
    for (let w = 0; w < wallCount; w++) {
      const cx = width * (0.32 + w * 0.19) + (rng() - 0.5) * 24;
      const cy = height * (0.28 + rng() * 0.44);
      const angle = (rng() - 0.5) * 1.2;
      const halfLen = 42 + rng() * 22;
      staticWalls.push({
        x1: cx - Math.cos(angle) * halfLen,
        y1: cy - Math.sin(angle) * halfLen,
        x2: cx + Math.cos(angle) * halfLen,
        y2: cy + Math.sin(angle) * halfLen,
      });
    }
  }

  return { portalX, portalY, portalR, portalQuota, voids, staticWalls };
}

export interface DailySlingshotTargetSpec {
  x: number;
  y: number;
  baseY: number;
  r: number;
  hp: number;
  maxHp: number;
  kind: 'amber' | 'cyan' | 'bonus';
  moveAmp: number;
  moveSpeed: number;
  phase: number;
}

export interface DailySlingshotLayout {
  targets: DailySlingshotTargetSpec[];
  bumper: { x1: number; y1: number; x2: number; y2: number };
}

export function generateSlingshotLayout(
  level: number,
  width: number,
  height: number,
  dailyDateKey?: string | null
): DailySlingshotLayout {
  const rng = dailyDateKey
    ? createSeededRng(`${dailyDateKey}:slingshot:level:${level}`)
    : Math.random;

  const targetCount = Math.min(10, 4 + level);
  const targets: DailySlingshotTargetSpec[] = [];
  const minX = Math.max(width * 0.48, 280);
  const maxX = Math.max(minX + 80, width - 56);
  const minY = 72;
  const maxY = Math.max(minY + 120, height - 88);

  for (let i = 0; i < targetCount; i++) {
    const colRatio = targetCount > 1 ? i / (targetCount - 1) : 0.5;
    const x = minX + colRatio * (maxX - minX) + (rng() - 0.5) * 28;
    const baseY = dailyDateKey
      ? minY + rng() * Math.max(60, maxY - minY)
      : minY + ((i * 73) % Math.max(60, maxY - minY));
    const isBonus = i === targetCount - 1 && level >= 1;
    const isCyan = !isBonus && level >= 2 && i % 2 === 1;

    targets.push({
      x: Math.max(minX, Math.min(maxX, x)),
      y: baseY,
      baseY,
      r: isBonus ? 17 : isCyan ? 20 : 18,
      hp: isCyan ? 2 : 1,
      maxHp: isCyan ? 2 : 1,
      kind: isBonus ? 'bonus' : isCyan ? 'cyan' : 'amber',
      moveAmp: level >= 2 || dailyDateKey ? Math.min(48, 12 + level * 6) : 0,
      moveSpeed: 0.025 + (i % 3) * 0.008,
      phase: dailyDateKey ? rng() * Math.PI * 2 : i * 1.1,
    });
  }

  const bx = dailyDateKey ? width * (0.37 + rng() * 0.09) : width * 0.42;
  const topY = dailyDateKey
    ? Math.max(85, height * (0.24 + rng() * 0.25))
    : Math.max(95, height * 0.34);
  const botY = Math.min(height - 70, topY + 90 + Math.min(60, level * 12));

  return {
    targets,
    bumper: { x1: bx, y1: topY, x2: bx, y2: botY },
  };
}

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
        const score =
          typeof r.score === 'number' && Number.isFinite(r.score) && r.score >= 0
            ? Math.floor(r.score)
            : null;
        const level =
          typeof r.level === 'number' && Number.isFinite(r.level) && r.level >= 1
            ? Math.floor(r.level)
            : 1;
        const date = typeof r.date === 'string' && r.date.trim() ? r.date.trim().slice(0, 32) : '';
        const playerName =
          typeof r.playerName === 'string' && r.playerName.trim()
            ? r.playerName.trim().slice(0, 24)
            : undefined;
        if (score !== null && score > 0) {
          topRuns.push(playerName ? { score, level, date, playerName } : { score, level, date });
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

export function loadDailyLeaderboard(
  dateKey: string,
  storage?: Pick<Storage, 'getItem'> | null
): DailyLeaderboardState {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  const empty: DailyLeaderboardState = { dateKey, entries: createEmptyLeaderboard() };
  if (!target) return empty;
  try {
    const raw = target.getItem(HOLIK_DAILY_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as { dateKey?: unknown; entries?: unknown };
    if (parsed?.dateKey !== dateKey) {
      return empty;
    }
    return {
      dateKey,
      entries: sanitizeLeaderboard(parsed.entries),
    };
  } catch {
    return empty;
  }
}

export function saveDailyLeaderboard(
  state: DailyLeaderboardState,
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
    target.setItem(HOLIK_DAILY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordLeaderboardRun(
  current: HolikGamesLeaderboard,
  gameId: HolikGameId,
  score: number,
  level: number,
  dateLabel?: string,
  playerName?: string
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

  const cleanName = playerName?.trim().slice(0, 24);
  const runEntry: GameRunRecord = cleanName
    ? { score: cleanScore, level: cleanLevel, date: stamp, playerName: cleanName }
    : { score: cleanScore, level: cleanLevel, date: stamp };

  const nextRuns =
    cleanScore > 0
      ? [...prevEntry.topRuns, runEntry].sort((a, b) => b.score - a.score).slice(0, 5)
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
  siteUrl: string = DEFAULT_SITE_URL,
  mode: HolikGameMode = 'classic',
  dailyDateKey?: string
): string {
  const meta = getGameMeta(gameId);
  const cleanScore = Math.max(0, Math.floor(Number.isFinite(score) ? score : 0));
  const cleanUrl = siteUrl.trim() || DEFAULT_SITE_URL;
  const modeLabel = mode === 'daily' && dailyDateKey ? ` (אתגר יומי ${dailyDateKey})` : '';
  return `🏆 שיא חדש במעבדת החוליקים!\n🎮 משחק: ${meta.title}${modeLabel}\n⭐ שיא: ${cleanScore.toLocaleString('he-IL')} נקודות\nבואו לשחק ולנסות לשבור את השיא: ${cleanUrl}`;
}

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

  if (distSq > minDist * minDist) {
    return { hit: false, x, y, vx, vy };
  }

  let nx: number;
  let ny: number;
  if (distSq < 0.0001) {
    const segLen = Math.sqrt(segLenSq);
    nx = -segY / segLen;
    ny = segX / segLen;
    if (vx * nx + vy * ny > 0) {
      nx = -nx;
      ny = -ny;
    }
  } else {
    const dist = Math.sqrt(distSq);
    nx = dx / dist;
    ny = dy / dist;
  }

  const dot = vx * nx + vy * ny;
  const pushedX = closestX + nx * minDist;
  const pushedY = closestY + ny * minDist;

  if (dot >= 0) {
    return { hit: false, x: pushedX, y: pushedY, vx, vy };
  }

  const rvx = (vx - 2 * dot * nx) * restitution;
  const rvy = (vy - 2 * dot * ny) * restitution;
  return { hit: true, x: pushedX, y: pushedY, vx: rvx, vy: rvy };
}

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
