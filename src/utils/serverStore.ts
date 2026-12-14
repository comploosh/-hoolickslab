import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getHolikById, SHOP_HOLIKS, STARTER_HOLIKS } from '../data/holikCatalog.ts';
import { aggregateGameBuffs, computeStageKlonkReward } from './holikEconomy.ts';
import type {
  AdminOverviewData,
  AdminUserSummary,
  CustomArticleRecord,
  HolikGameId,
  SiteAnnouncement,
  SiteUser,
  UserSessionLog,
} from '../types/holik.ts';

interface StoredUser {
  id: string;
  username: string;
  usernameLower: string;
  passwordHash: string;
  createdAt: string;
  klonks: number;
  unlockedHolikIds: string[];
  activeHolikId: string;
  totalLogins: number;
  lastLoginAt: string | null;
}

interface StoredDb {
  users: StoredUser[];
  sessions: UserSessionLog[];
  customArticles: CustomArticleRecord[];
  announcement: SiteAnnouncement | null;
}

interface ActiveUserToken {
  userId: string;
  sessionId: string;
  expiresAt: number;
}

const PRIMARY_DATA_DIR = path.resolve(process.cwd(), '.holik-data');
const FALLBACK_DATA_DIR = path.join(os.tmpdir(), '.holik-data');
const ONLINE_IDLE_MS = 90_000;

const STARTER_IDS = STARTER_HOLIKS.map((h) => h.id);
const SHOP_MAP = new Map(SHOP_HOLIKS.map((h) => [h.id, h]));

const activeUserTokens = new Map<string, ActiveUserToken>();
const step1Tokens = new Map<string, number>();
const adminTokens = new Map<string, number>();

let resolvedDataDir: string | null = null;
let memoryDbFallback: StoredDb | null = null;

function getWritableDataDir(): string | null {
  if (resolvedDataDir) return resolvedDataDir;
  for (const candidate of [PRIMARY_DATA_DIR, FALLBACK_DATA_DIR]) {
    try {
      if (!fs.existsSync(candidate)) {
        fs.mkdirSync(candidate, { recursive: true });
      }
      fs.accessSync(candidate, fs.constants.W_OK);
      resolvedDataDir = candidate;
      return candidate;
    } catch {
      // Try fallback dir
    }
  }
  return null;
}

function readDb(): StoredDb {
  const dir = getWritableDataDir();
  if (!dir) {
    if (!memoryDbFallback) {
      memoryDbFallback = { users: [], sessions: [], customArticles: [], announcement: null };
    }
    return memoryDbFallback;
  }
  const dbFile = path.join(dir, 'db.json');
  if (!fs.existsSync(dbFile)) {
    return { users: [], sessions: [], customArticles: [], announcement: null };
  }
  try {
    const raw = fs.readFileSync(dbFile, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredDb>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      customArticles: Array.isArray(parsed.customArticles) ? parsed.customArticles : [],
      announcement: parsed.announcement ?? null,
    };
  } catch {
    return { users: [], sessions: [], customArticles: [], announcement: null };
  }
}

function writeDb(db: StoredDb): void {
  const dir = getWritableDataDir();
  if (!dir) {
    memoryDbFallback = db;
    return;
  }
  const dbFile = path.join(dir, 'db.json');
  const tmpFile = `${dbFile}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, dbFile);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function toPublicUser(u: StoredUser): SiteUser {
  return {
    id: u.id,
    username: u.username,
    createdAt: u.createdAt,
    klonks: u.klonks,
    unlockedHolikIds: [...u.unlockedHolikIds],
    activeHolikId: u.activeHolikId,
    totalLogins: u.totalLogins,
    lastLoginAt: u.lastLoginAt,
  };
}

export function validateUsernameAndPassword(
  rawUsername: unknown,
  rawPassword: unknown
): { ok: true; username: string; password: string } | { ok: false; message: string } {
  const username = typeof rawUsername === 'string' ? rawUsername.trim() : '';
  const password = typeof rawPassword === 'string' ? rawPassword : '';
  if (username.length < 2 || username.length > 24) {
    return { ok: false, message: 'שם המשתמש חייב להכיל בין 2 ל-24 תווים.' };
  }
  if (!/^[\u0590-\u05FFa-zA-Z0-9_\-\s]+$/.test(username)) {
    return { ok: false, message: 'שם המשתמש יכול לכלול אותיות בעברית/אנגלית, מספרים, רווח וקו תחתון.' };
  }
  if (password.length < 4 || password.length > 72) {
    return { ok: false, message: 'הסיסמה חייבת להכיל בין 4 ל-72 תווים.' };
  }
  return { ok: true, username, password };
}

function openUserSession(db: StoredDb, user: StoredUser): { userToken: string; session: UserSessionLog } {
  const nowIso = new Date().toISOString();
  const session: UserSessionLog = {
    id: `sess_${crypto.randomBytes(10).toString('hex')}`,
    userId: user.id,
    username: user.username,
    loginAt: nowIso,
    lastSeenAt: nowIso,
    logoutAt: null,
    durationSeconds: 0,
    isActive: true,
  };
  user.totalLogins = (user.totalLogins || 0) + 1;
  user.lastLoginAt = nowIso;
  db.sessions.unshift(session);
  if (db.sessions.length > 500) {
    db.sessions = db.sessions.slice(0, 500);
  }

  const userToken = crypto.randomBytes(32).toString('hex');
  activeUserTokens.set(userToken, {
    userId: user.id,
    sessionId: session.id,
    expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });

  return { userToken, session };
}

export function registerSiteUser(rawUsername: unknown, rawPassword: unknown) {
  const check = validateUsernameAndPassword(rawUsername, rawPassword);
  if (!check.ok) {
    return { ok: false as const, status: 400, message: check.message };
  }
  const db = readDb();
  const lower = check.username.toLowerCase();
  if (db.users.some((u) => u.usernameLower === lower)) {
    return { ok: false as const, status: 409, message: 'שם המשתמש הזה כבר תפוס במעבדה.' };
  }
  const user: StoredUser = {
    id: `usr_${crypto.randomBytes(8).toString('hex')}`,
    username: check.username,
    usernameLower: lower,
    passwordHash: hashPassword(check.password),
    createdAt: new Date().toISOString(),
    klonks: 0,
    unlockedHolikIds: [...STARTER_IDS],
    activeHolikId: STARTER_IDS[0],
    totalLogins: 0,
    lastLoginAt: null,
  };
  db.users.push(user);
  const { userToken, session } = openUserSession(db, user);
  writeDb(db);
  return {
    ok: true as const,
    userToken,
    sessionId: session.id,
    user: toPublicUser(user),
  };
}

export function loginSiteUser(rawUsername: unknown, rawPassword: unknown) {
  const check = validateUsernameAndPassword(rawUsername, rawPassword);
  if (!check.ok) {
    return { ok: false as const, status: 401, message: 'שם משתמש או סיסמה שגויים.' };
  }
  const db = readDb();
  const lower = check.username.toLowerCase();
  const user = db.users.find((u) => u.usernameLower === lower);
  if (!user || !verifyPasswordHash(check.password, user.passwordHash)) {
    return { ok: false as const, status: 401, message: 'שם משתמש או סיסמה שגויים.' };
  }
  const { userToken, session } = openUserSession(db, user);
  writeDb(db);
  return {
    ok: true as const,
    userToken,
    sessionId: session.id,
    user: toPublicUser(user),
  };
}

export function resolveUserToken(token: string | undefined): ActiveUserToken | null {
  if (!token) return null;
  const info = activeUserTokens.get(token);
  if (!info) return null;
  if (Date.now() > info.expiresAt) {
    activeUserTokens.delete(token);
    return null;
  }
  return info;
}

export function heartbeatUserSession(token: string): { ok: boolean; user?: SiteUser; durationSeconds?: number } {
  const info = resolveUserToken(token);
  if (!info) return { ok: false };
  const db = readDb();
  const user = db.users.find((u) => u.id === info.userId);
  if (!user) return { ok: false };

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  let durationSeconds = 0;
  const session = db.sessions.find((s) => s.id === info.sessionId);
  if (session) {
    session.lastSeenAt = nowIso;
    session.isActive = true;
    const loginMs = new Date(session.loginAt).getTime();
    durationSeconds = Math.max(0, Math.round((nowMs - loginMs) / 1000));
    session.durationSeconds = durationSeconds;
    writeDb(db);
  }
  return { ok: true, user: toPublicUser(user), durationSeconds };
}

export function logoutUserSession(token: string): void {
  const info = activeUserTokens.get(token);
  if (!info) return;
  activeUserTokens.delete(token);
  const db = readDb();
  const session = db.sessions.find((s) => s.id === info.sessionId);
  if (session) {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    session.lastSeenAt = nowIso;
    session.logoutAt = nowIso;
    session.isActive = false;
    const loginMs = new Date(session.loginAt).getTime();
    session.durationSeconds = Math.max(0, Math.round((nowMs - loginMs) / 1000));
    writeDb(db);
  }
}

export function awardStageRewardToUser(token: string, gameId: HolikGameId, clearedLevel: number) {
  const info = resolveUserToken(token);
  if (!info) return { ok: false as const, status: 401, message: 'נדרשת התחברות.' };
  const db = readDb();
  const user = db.users.find((u) => u.id === info.userId);
  if (!user) return { ok: false as const, status: 401, message: 'המשתמש לא נמצא.' };

  const activeHolik = getHolikById(user.activeHolikId);
  const buffs = aggregateGameBuffs(activeHolik, gameId);
  const earned = computeStageKlonkReward(clearedLevel, buffs.klonkBonusPct);

  user.klonks = (user.klonks || 0) + earned;
  writeDb(db);
  return { ok: true as const, earned, user: toPublicUser(user) };
}

export function buyHolikForUser(token: string, holikId: string) {
  const info = resolveUserToken(token);
  if (!info) return { ok: false as const, status: 401, message: 'נדרשת התחברות.' };
  const target = SHOP_MAP.get(holikId);
  if (!target) {
    return { ok: false as const, status: 404, message: 'החוליק המבוקש לא נמצא בחנות.' };
  }
  const db = readDb();
  const user = db.users.find((u) => u.id === info.userId);
  if (!user) return { ok: false as const, status: 401, message: 'המשתמש לא נמצא.' };

  if (user.unlockedHolikIds.includes(holikId)) {
    return { ok: false as const, status: 400, message: 'החוליק הזה כבר נמצא בתיבה שלך.' };
  }
  if ((user.klonks || 0) < target.price) {
    return { ok: false as const, status: 400, message: 'אין מספיק קלונקים לרכישת חוליק זה.' };
  }

  user.klonks -= target.price;
  user.unlockedHolikIds.push(holikId);
  user.activeHolikId = holikId;
  writeDb(db);
  return { ok: true as const, user: toPublicUser(user) };
}

export function equipHolikForUser(token: string, holikId: string) {
  const info = resolveUserToken(token);
  if (!info) return { ok: false as const, status: 401, message: 'נדרשת התחברות.' };
  const db = readDb();
  const user = db.users.find((u) => u.id === info.userId);
  if (!user) return { ok: false as const, status: 401, message: 'המשתמש לא נמצא.' };

  if (!user.unlockedHolikIds.includes(holikId)) {
    return { ok: false as const, status: 403, message: 'חוליק זה עדיין לא נפתח בתיבה שלך.' };
  }
  user.activeHolikId = holikId;
  writeDb(db);
  return { ok: true as const, user: toPublicUser(user) };
}

export function issueStep1Token(): string {
  const now = Date.now();
  for (const [k, exp] of step1Tokens) {
    if (exp < now) step1Tokens.delete(k);
  }
  const token = crypto.randomBytes(24).toString('hex');
  step1Tokens.set(token, now + 3 * 60 * 1000);
  return token;
}

export function consumeStep1Token(token: string): boolean {
  if (!token) return false;
  const exp = step1Tokens.get(token);
  if (!exp) return false;
  step1Tokens.delete(token);
  return Date.now() <= exp;
}

export function issueAdminToken(): string {
  const now = Date.now();
  for (const [k, exp] of adminTokens) {
    if (exp < now) adminTokens.delete(k);
  }
  const token = crypto.randomBytes(32).toString('hex');
  adminTokens.set(token, now + 60 * 60 * 1000);
  return token;
}

export function verifyAdminBearerToken(token: string | undefined): boolean {
  if (!token) return false;
  const exp = adminTokens.get(token);
  if (!exp) return false;
  if (Date.now() > exp) {
    adminTokens.delete(token);
    return false;
  }
  return true;
}

export function getPublicLabContent(): {
  customArticles: CustomArticleRecord[];
  announcement: SiteAnnouncement | null;
} {
  const db = readDb();
  return {
    customArticles: db.customArticles,
    announcement: db.announcement,
  };
}

export function buildAdminOverview(): AdminOverviewData {
  const db = readDb();
  const nowMs = Date.now();

  const normalizedSessions = db.sessions.map((s) => {
    const lastSeenMs = new Date(s.lastSeenAt).getTime();
    const loginMs = new Date(s.loginAt).getTime();
    const stillOnline = s.isActive && nowMs - lastSeenMs < ONLINE_IDLE_MS;
    const computedDuration = stillOnline
      ? Math.max(s.durationSeconds, Math.round((nowMs - loginMs) / 1000))
      : s.durationSeconds;
    return {
      ...s,
      isActive: stillOnline,
      durationSeconds: Math.max(0, computedDuration),
    };
  });

  const users: AdminUserSummary[] = db.users.map((u) => {
    const userSessions = normalizedSessions.filter((s) => s.userId === u.id);
    const activeSession = userSessions.find((s) => s.isActive);
    const totalTimeSeconds = userSessions.reduce((acc, s) => acc + s.durationSeconds, 0);
    return {
      id: u.id,
      username: u.username,
      createdAt: u.createdAt,
      klonks: u.klonks,
      unlockedCount: u.unlockedHolikIds.length,
      activeHolikId: u.activeHolikId,
      totalLogins: u.totalLogins,
      totalTimeSeconds,
      lastLoginAt: u.lastLoginAt,
      isOnline: Boolean(activeSession),
      currentSessionSeconds: activeSession ? activeSession.durationSeconds : 0,
      sessions: userSessions.slice(0, 25),
    };
  });

  const onlineUsers = users.filter((u) => u.isOnline).length;
  const totalKlonksInEconomy = users.reduce((acc, u) => acc + u.klonks, 0);

  return {
    stats: {
      totalUsers: users.length,
      onlineUsers,
      totalKlonksInEconomy,
      totalSessions: normalizedSessions.length,
      customArticlesCount: db.customArticles.length,
    },
    users,
    recentSessions: normalizedSessions.slice(0, 60),
    customArticles: db.customArticles,
    announcement: db.announcement,
  };
}

export function adminAdjustUser(
  userId: string,
  payload: { deltaKlonks?: unknown; grantHolikId?: unknown; newPassword?: unknown }
) {
  const db = readDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    return { ok: false as const, status: 404, message: 'המשתמש לא נמצא.' };
  }
  if (typeof payload.deltaKlonks === 'number' && Number.isFinite(payload.deltaKlonks)) {
    user.klonks = Math.max(0, user.klonks + Math.round(payload.deltaKlonks));
  }
  if (typeof payload.grantHolikId === 'string' && SHOP_MAP.has(payload.grantHolikId)) {
    if (!user.unlockedHolikIds.includes(payload.grantHolikId)) {
      user.unlockedHolikIds.push(payload.grantHolikId);
    }
  }
  if (typeof payload.newPassword === 'string' && payload.newPassword.length >= 4) {
    user.passwordHash = hashPassword(payload.newPassword.slice(0, 72));
  }
  writeDb(db);
  return { ok: true as const, overview: buildAdminOverview() };
}

export function adminDeleteUser(userId: string) {
  const db = readDb();
  const before = db.users.length;
  db.users = db.users.filter((u) => u.id !== userId);
  db.sessions = db.sessions.filter((s) => s.userId !== userId);
  for (const [t, info] of activeUserTokens) {
    if (info.userId === userId) activeUserTokens.delete(t);
  }
  if (db.users.length === before) {
    return { ok: false as const, status: 404, message: 'המשתמש לא נמצא.' };
  }
  writeDb(db);
  return { ok: true as const, overview: buildAdminOverview() };
}

export function adminCreateArticle(input: {
  title?: unknown;
  author?: unknown;
  institution?: unknown;
  year?: unknown;
  abstract?: unknown;
  methodology?: unknown;
  findings?: unknown;
  conclusions?: unknown;
}) {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const abstract = typeof input.abstract === 'string' ? input.abstract.trim() : '';
  if (!title || !abstract) {
    return { ok: false as const, status: 400, message: 'יש להזין כותרת ותקציר למאמר.' };
  }
  const db = readDb();
  const article: CustomArticleRecord = {
    id: `admin-art-${crypto.randomBytes(6).toString('hex')}`,
    title: title.slice(0, 180),
    author:
      typeof input.author === 'string' && input.author.trim()
        ? input.author.trim().slice(0, 80)
        : 'הנהלת מעבדת החוליקים',
    institution:
      typeof input.institution === 'string' && input.institution.trim()
        ? input.institution.trim().slice(0, 120)
        : 'המכון הממלכתי לחוליקולוגיה',
    year:
      typeof input.year === 'string' && input.year.trim()
        ? input.year.trim().slice(0, 24)
        : String(new Date().getFullYear()),
    journal: 'פרסום רשמי — מועצת החוליקים העליונה',
    doi: `10.9901/holik.${Date.now().toString().slice(-6)}`,
    abstract: abstract.slice(0, 3000),
    methodology:
      typeof input.methodology === 'string' && input.methodology.trim()
        ? input.methodology.trim().slice(0, 3000)
        : 'תצפית ישירה במעבדת החוליקים תחת פיקוח הנהלה.',
    findings:
      typeof input.findings === 'string' && input.findings.trim()
        ? input.findings.trim().slice(0, 3000)
        : 'נצפתה עלייה מובהקת בסקרנות החוליקים ובתפוקת הקלונקים.',
    conclusions:
      typeof input.conclusions === 'string' && input.conclusions.trim()
        ? input.conclusions.trim().slice(0, 3000)
        : 'המחקר אושר לפרסום פתוח לכל חוקרי האתר.',
    createdAt: new Date().toISOString(),
    createdBy: 'מנהל רשמי',
  };
  db.customArticles.unshift(article);
  writeDb(db);
  return { ok: true as const, article, overview: buildAdminOverview() };
}

export function adminDeleteArticle(articleId: string) {
  const db = readDb();
  db.customArticles = db.customArticles.filter((a) => a.id !== articleId);
  writeDb(db);
  return { ok: true as const, overview: buildAdminOverview() };
}

export function adminSetAnnouncement(rawMessage: unknown) {
  const msg = typeof rawMessage === 'string' ? rawMessage.trim().slice(0, 280) : '';
  const db = readDb();
  db.announcement = msg ? { message: msg, updatedAt: new Date().toISOString() } : null;
  writeDb(db);
  return { ok: true as const, overview: buildAdminOverview() };
}
