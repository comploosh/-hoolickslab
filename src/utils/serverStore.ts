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
  activeTokens: Record<string, ActiveUserToken>;
  adminTokens: Record<string, number>;
  deletedUserIds: string[];
}

interface ActiveUserToken {
  userId: string;
  sessionId: string;
  expiresAt: number;
}

interface SignedUserTokenPayload {
  uid: string;
  sid: string;
  un: string;
  exp: number;
}

interface SignedUserSealPayload {
  id: string;
  username: string;
  createdAt: string;
  klonks: number;
  unlockedHolikIds: string[];
  activeHolikId: string;
  totalLogins: number;
  lastLoginAt: string | null;
}

const PRIMARY_DATA_DIR = path.resolve(process.cwd(), '.holik-data');
const FALLBACK_DATA_DIR = path.join(os.tmpdir(), '.holik-data');
const ONLINE_IDLE_MS = 90_000;
const USER_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const STARTER_IDS = STARTER_HOLIKS.map((h) => h.id);
const SHOP_MAP = new Map(SHOP_HOLIKS.map((h) => [h.id, h]));

const activeUserTokens = new Map<string, ActiveUserToken>();
const step1Tokens = new Map<string, number>();
const adminTokens = new Map<string, number>();

let resolvedDataDir: string | null = null;
let memoryDbFallback: StoredDb | null = null;

const RUNTIME_FALLBACK_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

export function getSessionSecret(): string {
  const configured =
    typeof process.env.SESSION_SECRET === 'string' ? process.env.SESSION_SECRET.trim() : '';
  if (configured && configured !== 'MY_SESSION_SECRET') {
    return configured;
  }
  return RUNTIME_FALLBACK_SESSION_SECRET;
}

function signPayload(payloadObj: unknown): string {
  const b64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(b64).digest('base64url');
  return `${b64}.${sig}`;
}

function verifySignedPayload<T>(token: unknown): T | null {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  if (!b64 || !sig) return null;
  try {
    const expected = crypto.createHmac('sha256', getSessionSecret()).update(b64).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

export function createUserSeal(user: SiteUser): string {
  const payload: SignedUserSealPayload = {
    id: user.id,
    username: user.username,
    createdAt: user.createdAt,
    klonks: user.klonks,
    unlockedHolikIds: [...user.unlockedHolikIds],
    activeHolikId: user.activeHolikId,
    totalLogins: user.totalLogins,
    lastLoginAt: user.lastLoginAt,
  };
  return signPayload(payload);
}

function getWritableDataDir(): string | null {
  if (resolvedDataDir) {
    try {
      if (!fs.existsSync(resolvedDataDir)) {
        fs.mkdirSync(resolvedDataDir, { recursive: true });
      }
      return resolvedDataDir;
    } catch {
      resolvedDataDir = null;
    }
  }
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

function emptyDb(): StoredDb {
  return {
    users: [],
    sessions: [],
    customArticles: [],
    announcement: null,
    activeTokens: {},
    adminTokens: {},
    deletedUserIds: [],
  };
}

function readDb(): StoredDb {
  const dir = getWritableDataDir();
  if (!dir) {
    if (!memoryDbFallback) {
      memoryDbFallback = emptyDb();
    }
    return memoryDbFallback;
  }
  const dbFile = path.join(dir, 'db.json');
  if (!fs.existsSync(dbFile)) {
    return emptyDb();
  }
  try {
    const raw = fs.readFileSync(dbFile, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredDb>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      customArticles: Array.isArray(parsed.customArticles) ? parsed.customArticles : [],
      announcement: parsed.announcement ?? null,
      activeTokens:
        parsed.activeTokens && typeof parsed.activeTokens === 'object' ? parsed.activeTokens : {},
      adminTokens:
        parsed.adminTokens && typeof parsed.adminTokens === 'object' ? parsed.adminTokens : {},
      deletedUserIds: Array.isArray(parsed.deletedUserIds) ? parsed.deletedUserIds : [],
    };
  } catch {
    return emptyDb();
  }
}

function writeDb(db: StoredDb): void {
  const now = Date.now();
  for (const [tok, info] of Object.entries(db.activeTokens)) {
    if (!info || info.expiresAt <= now) delete db.activeTokens[tok];
  }
  for (const [tok, exp] of Object.entries(db.adminTokens)) {
    if (!exp || exp <= now) delete db.adminTokens[tok];
  }
  const dir = getWritableDataDir();
  if (!dir) {
    memoryDbFallback = db;
    return;
  }
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const dbFile = path.join(dir, 'db.json');
    const tmpFile = `${dbFile}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpFile, dbFile);
  } catch {
    resolvedDataDir = null;
    memoryDbFallback = db;
  }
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
  const sessionId = `sess_${crypto.randomBytes(10).toString('hex')}`;
  const session: UserSessionLog = {
    id: sessionId,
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

  const expiresAt = Date.now() + USER_TOKEN_TTL_MS;
  const userToken = signPayload({
    uid: user.id,
    sid: session.id,
    un: user.username,
    exp: expiresAt,
  } satisfies SignedUserTokenPayload);

  const tokenRecord: ActiveUserToken = {
    userId: user.id,
    sessionId: session.id,
    expiresAt,
  };
  activeUserTokens.set(userToken, tokenRecord);
  db.activeTokens[userToken] = tokenRecord;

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
  const publicUser = toPublicUser(user);
  return {
    ok: true as const,
    userToken,
    userSeal: createUserSeal(publicUser),
    sessionId: session.id,
    user: publicUser,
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
  const publicUser = toPublicUser(user);
  return {
    ok: true as const,
    userToken,
    userSeal: createUserSeal(publicUser),
    sessionId: session.id,
    user: publicUser,
  };
}

export function resolveUserToken(token: string | undefined): ActiveUserToken | null {
  if (!token) return null;
  const now = Date.now();
  const cached = activeUserTokens.get(token);
  if (cached) {
    if (now > cached.expiresAt) {
      activeUserTokens.delete(token);
      return null;
    }
    return cached;
  }

  const db = readDb();
  const persisted = db.activeTokens[token];
  if (persisted) {
    if (now > persisted.expiresAt) {
      delete db.activeTokens[token];
      writeDb(db);
      return null;
    }
    if (db.deletedUserIds.includes(persisted.userId)) {
      return null;
    }
    activeUserTokens.set(token, persisted);
    return persisted;
  }

  // Stateless HMAC token fallback (survives server restarts & multi-instance Cloud Run routing)
  const signed = verifySignedPayload<SignedUserTokenPayload>(token);
  if (!signed || !signed.uid || !signed.sid || typeof signed.exp !== 'number') {
    return null;
  }
  if (now > signed.exp || db.deletedUserIds.includes(signed.uid)) {
    return null;
  }
  const restored: ActiveUserToken = {
    userId: signed.uid,
    sessionId: signed.sid,
    expiresAt: signed.exp,
  };
  activeUserTokens.set(token, restored);
  return restored;
}

function findOrRestoreUser(
  db: StoredDb,
  info: ActiveUserToken,
  userSeal?: string
): { user: StoredUser | null; deleted: boolean; mutated: boolean } {
  if (db.deletedUserIds.includes(info.userId)) {
    return { user: null, deleted: true, mutated: false };
  }
  const existing = db.users.find((u) => u.id === info.userId);
  if (existing) {
    return { user: existing, deleted: false, mutated: false };
  }
  if (userSeal) {
    const sealed = verifySignedPayload<SignedUserSealPayload>(userSeal);
    if (sealed && sealed.id === info.userId && typeof sealed.username === 'string') {
      const validIds = Array.isArray(sealed.unlockedHolikIds)
        ? Array.from(new Set([...STARTER_IDS, ...sealed.unlockedHolikIds]))
        : [...STARTER_IDS];
      const activeId = validIds.includes(sealed.activeHolikId)
        ? sealed.activeHolikId
        : STARTER_IDS[0];
      const recreated: StoredUser = {
        id: sealed.id,
        username: sealed.username,
        usernameLower: sealed.username.toLowerCase(),
        passwordHash: hashPassword(crypto.randomBytes(16).toString('hex')),
        createdAt: sealed.createdAt || new Date().toISOString(),
        klonks: Math.max(0, Number(sealed.klonks) || 0),
        unlockedHolikIds: validIds,
        activeHolikId: activeId,
        totalLogins: Math.max(1, Number(sealed.totalLogins) || 1),
        lastLoginAt: sealed.lastLoginAt || new Date().toISOString(),
      };
      db.users.push(recreated);
      const nowIso = new Date().toISOString();
      if (!db.sessions.some((s) => s.id === info.sessionId)) {
        db.sessions.unshift({
          id: info.sessionId,
          userId: recreated.id,
          username: recreated.username,
          loginAt: nowIso,
          lastSeenAt: nowIso,
          logoutAt: null,
          durationSeconds: 0,
          isActive: true,
        });
      }
      return { user: recreated, deleted: false, mutated: true };
    }
  }
  return { user: null, deleted: false, mutated: false };
}

export function heartbeatUserSession(
  token: string,
  userSeal?: string
): { ok: boolean; reason?: 'USER_DELETED' | 'INVALID_TOKEN'; user?: SiteUser; userSeal?: string; durationSeconds?: number; ephemeralSync?: boolean } {
  const info = resolveUserToken(token);
  if (!info) return { ok: false, reason: 'INVALID_TOKEN' };
  const db = readDb();
  const { user, deleted, mutated } = findOrRestoreUser(db, info, userSeal);
  if (deleted) return { ok: false, reason: 'USER_DELETED' };
  if (!user) {
    // Valid HMAC token on an ephemeral cold-started instance without userSeal yet — never kick user out!
    return { ok: true, ephemeralSync: true, durationSeconds: 0 };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  let durationSeconds = 0;
  let session = db.sessions.find((s) => s.id === info.sessionId);
  if (!session) {
    session = {
      id: info.sessionId,
      userId: user.id,
      username: user.username,
      loginAt: nowIso,
      lastSeenAt: nowIso,
      logoutAt: null,
      durationSeconds: 0,
      isActive: true,
    };
    db.sessions.unshift(session);
  }
  session.lastSeenAt = nowIso;
  session.isActive = true;
  const loginMs = new Date(session.loginAt).getTime();
  durationSeconds = Math.max(0, Math.round((nowMs - loginMs) / 1000));
  session.durationSeconds = durationSeconds;
  if (mutated || session) {
    writeDb(db);
  }
  const publicUser = toPublicUser(user);
  return {
    ok: true,
    user: publicUser,
    userSeal: createUserSeal(publicUser),
    durationSeconds,
  };
}

export function logoutUserSession(token: string): void {
  const info = resolveUserToken(token);
  activeUserTokens.delete(token);
  const db = readDb();
  delete db.activeTokens[token];
  if (info) {
    const session = db.sessions.find((s) => s.id === info.sessionId);
    if (session) {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      session.lastSeenAt = nowIso;
      session.logoutAt = nowIso;
      session.isActive = false;
      const loginMs = new Date(session.loginAt).getTime();
      session.durationSeconds = Math.max(0, Math.round((nowMs - loginMs) / 1000));
    }
  }
  writeDb(db);
}

export function awardStageRewardToUser(
  token: string,
  gameId: HolikGameId,
  clearedLevel: number,
  userSeal?: string
) {
  const info = resolveUserToken(token);
  if (!info) return { ok: false as const, status: 401, message: 'נדרשת התחברות.' };
  const db = readDb();
  const { user, deleted } = findOrRestoreUser(db, info, userSeal);
  if (deleted || !user) return { ok: false as const, status: 401, message: 'המשתמש לא נמצא.' };

  const activeHolik = getHolikById(user.activeHolikId);
  const buffs = aggregateGameBuffs(activeHolik, gameId);
  const earned = computeStageKlonkReward(clearedLevel, buffs.klonkBonusPct);

  user.klonks = (user.klonks || 0) + earned;
  writeDb(db);
  const publicUser = toPublicUser(user);
  return { ok: true as const, earned, user: publicUser, userSeal: createUserSeal(publicUser) };
}

export function buyHolikForUser(token: string, holikId: string, userSeal?: string) {
  const info = resolveUserToken(token);
  if (!info) return { ok: false as const, status: 401, message: 'נדרשת התחברות.' };
  const target = SHOP_MAP.get(holikId);
  if (!target) {
    return { ok: false as const, status: 404, message: 'החוליק המבוקש לא נמצא בחנות.' };
  }
  const db = readDb();
  const { user, deleted } = findOrRestoreUser(db, info, userSeal);
  if (deleted || !user) return { ok: false as const, status: 401, message: 'המשתמש לא נמצא.' };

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
  const publicUser = toPublicUser(user);
  return { ok: true as const, user: publicUser, userSeal: createUserSeal(publicUser) };
}

export function equipHolikForUser(token: string, holikId: string, userSeal?: string) {
  const info = resolveUserToken(token);
  if (!info) return { ok: false as const, status: 401, message: 'נדרשת התחברות.' };
  const db = readDb();
  const { user, deleted } = findOrRestoreUser(db, info, userSeal);
  if (deleted || !user) return { ok: false as const, status: 401, message: 'המשתמש לא נמצא.' };

  if (!user.unlockedHolikIds.includes(holikId)) {
    return { ok: false as const, status: 403, message: 'חוליק זה עדיין לא נפתח בתיבה שלך.' };
  }
  user.activeHolikId = holikId;
  writeDb(db);
  const publicUser = toPublicUser(user);
  return { ok: true as const, user: publicUser, userSeal: createUserSeal(publicUser) };
}

export function issueStep1Token(): string {
  const now = Date.now();
  for (const [k, exp] of step1Tokens) {
    if (exp < now) step1Tokens.delete(k);
  }
  const exp = now + 3 * 60 * 1000;
  const token = signPayload({ kind: 'step1', n: crypto.randomBytes(12).toString('hex'), exp });
  step1Tokens.set(token, exp);
  return token;
}

export function consumeStep1Token(token: string): boolean {
  if (!token) return false;
  const exp = step1Tokens.get(token);
  if (exp) {
    step1Tokens.delete(token);
    return Date.now() <= exp;
  }
  const signed = verifySignedPayload<{ kind?: string; exp?: number }>(token);
  return Boolean(signed && signed.kind === 'step1' && typeof signed.exp === 'number' && Date.now() <= signed.exp);
}

export function issueAdminToken(): string {
  const now = Date.now();
  for (const [k, exp] of adminTokens) {
    if (exp < now) adminTokens.delete(k);
  }
  const exp = now + 4 * 60 * 60 * 1000;
  const token = signPayload({ kind: 'admin', n: crypto.randomBytes(12).toString('hex'), exp });
  adminTokens.set(token, exp);
  const db = readDb();
  db.adminTokens[token] = exp;
  writeDb(db);
  return token;
}

export function verifyAdminBearerToken(token: string | undefined): boolean {
  if (!token) return false;
  const now = Date.now();
  const exp = adminTokens.get(token);
  if (exp) {
    if (now > exp) {
      adminTokens.delete(token);
      return false;
    }
    return true;
  }
  const db = readDb();
  const dbExp = db.adminTokens[token];
  if (dbExp && now <= dbExp) {
    adminTokens.set(token, dbExp);
    return true;
  }
  const signed = verifySignedPayload<{ kind?: string; exp?: number }>(token);
  return Boolean(signed && signed.kind === 'admin' && typeof signed.exp === 'number' && now <= signed.exp);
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
  if (!db.deletedUserIds.includes(userId)) {
    db.deletedUserIds.push(userId);
    if (db.deletedUserIds.length > 500) {
      db.deletedUserIds = db.deletedUserIds.slice(-500);
    }
  }
  for (const [t, info] of activeUserTokens) {
    if (info.userId === userId) activeUserTokens.delete(t);
  }
  for (const [t, info] of Object.entries(db.activeTokens)) {
    if (info.userId === userId) delete db.activeTokens[t];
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
