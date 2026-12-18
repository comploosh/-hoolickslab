import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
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
  version?: number;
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

interface IndexedStore {
  db: StoredDb;
  usersById: Map<string, StoredUser>;
  usersByLower: Map<string, StoredUser>;
  sessionsById: Map<string, UserSessionLog>;
  sessionsByUserId: Map<string, UserSessionLog[]>;
  deletedSet: Set<string>;
}

const PRIMARY_DATA_DIR = path.resolve(process.cwd(), '.holik-data');
const FALLBACK_DATA_DIR = path.join(os.tmpdir(), '.holik-data');
const ONLINE_IDLE_MS = 90_000;
const USER_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_STORED_SESSIONS = 600;
const MAX_DELETED_IDS = 500;
const BACKGROUND_FLUSH_MS = 1200;

const STARTER_IDS = STARTER_HOLIKS.map((h) => h.id);
const SHOP_MAP = new Map(SHOP_HOLIKS.map((h) => [h.id, h]));

const activeUserTokens = new Map<string, ActiveUserToken>();
const step1Tokens = new Map<string, number>();
const adminTokens = new Map<string, number>();

let resolvedDataDir: string | null = null;
let warmStore: IndexedStore | null = null;
let dirtyFlag = false;
let pendingAsyncWritesCount = 0;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushChain: Promise<void> = Promise.resolve();
let totalWritesCount = 0;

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
    version: 2,
    users: [],
    sessions: [],
    customArticles: [],
    announcement: null,
    activeTokens: {},
    adminTokens: {},
    deletedUserIds: [],
  };
}

function sanitizeParsedDb(parsed: Partial<StoredDb>): StoredDb {
  return {
    version: 2,
    users: Array.isArray(parsed.users) ? parsed.users : [],
    sessions: Array.isArray(parsed.sessions) ? parsed.sessions.slice(0, MAX_STORED_SESSIONS) : [],
    customArticles: Array.isArray(parsed.customArticles) ? parsed.customArticles : [],
    announcement: parsed.announcement ?? null,
    activeTokens:
      parsed.activeTokens && typeof parsed.activeTokens === 'object' ? parsed.activeTokens : {},
    adminTokens:
      parsed.adminTokens && typeof parsed.adminTokens === 'object' ? parsed.adminTokens : {},
    deletedUserIds: Array.isArray(parsed.deletedUserIds)
      ? parsed.deletedUserIds.slice(-MAX_DELETED_IDS)
      : [],
  };
}

function buildIndexes(db: StoredDb): IndexedStore {
  const usersById = new Map<string, StoredUser>();
  const usersByLower = new Map<string, StoredUser>();
  const sessionsById = new Map<string, UserSessionLog>();
  const sessionsByUserId = new Map<string, UserSessionLog[]>();
  const deletedSet = new Set<string>(db.deletedUserIds);

  for (const u of db.users) {
    if (!u || typeof u.id !== 'string') continue;
    u.klonks = Math.max(0, Math.round(Number(u.klonks) || 0));
    if (!Array.isArray(u.unlockedHolikIds) || u.unlockedHolikIds.length === 0) {
      u.unlockedHolikIds = [...STARTER_IDS];
    }
    if (!u.unlockedHolikIds.includes(u.activeHolikId)) {
      u.activeHolikId = u.unlockedHolikIds[0] || STARTER_IDS[0];
    }
    const lower = (u.usernameLower || u.username || '').toLowerCase();
    u.usernameLower = lower;
    usersById.set(u.id, u);
    if (lower) usersByLower.set(lower, u);
  }

  for (const s of db.sessions) {
    if (!s || typeof s.id !== 'string' || deletedSet.has(s.userId)) continue;
    sessionsById.set(s.id, s);
    let list = sessionsByUserId.get(s.userId);
    if (!list) {
      list = [];
      sessionsByUserId.set(s.userId, list);
    }
    list.push(s);
  }

  // Hydrate in-memory token cache once on boot
  const now = Date.now();
  for (const [tok, info] of Object.entries(db.activeTokens)) {
    if (info && info.expiresAt > now && !deletedSet.has(info.userId)) {
      activeUserTokens.set(tok, info);
    } else {
      delete db.activeTokens[tok];
    }
  }
  for (const [tok, exp] of Object.entries(db.adminTokens)) {
    if (typeof exp === 'number' && exp > now) {
      adminTokens.set(tok, exp);
    } else {
      delete db.adminTokens[tok];
    }
  }

  return {
    db,
    usersById,
    usersByLower,
    sessionsById,
    sessionsByUserId,
    deletedSet,
  };
}

function tryReadJsonFile(filePath: string): StoredDb | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw || !raw.trim()) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDb>;
    if (!parsed || typeof parsed !== 'object') return null;
    return sanitizeParsedDb(parsed);
  } catch {
    return null;
  }
}

function loadStore(): IndexedStore {
  if (warmStore) return warmStore;

  const dir = getWritableDataDir();
  if (!dir) {
    warmStore = buildIndexes(emptyDb());
    return warmStore;
  }

  const dbFile = path.join(dir, 'db.json');
  const bakFile = path.join(dir, 'db.bak.json');
  // Recover automatically from rolling backup if primary was corrupted on an abrupt crash
  const loaded = tryReadJsonFile(dbFile) ?? tryReadJsonFile(bakFile) ?? emptyDb();
  warmStore = buildIndexes(loaded);
  return warmStore;
}

function pruneExpiredDbTokens(db: StoredDb): void {
  const now = Date.now();
  for (const [tok, info] of Object.entries(db.activeTokens)) {
    if (!info || info.expiresAt <= now) delete db.activeTokens[tok];
  }
  for (const [tok, exp] of Object.entries(db.adminTokens)) {
    if (!exp || exp <= now) delete db.adminTokens[tok];
  }
  if (db.sessions.length > MAX_STORED_SESSIONS) {
    db.sessions = db.sessions.slice(0, MAX_STORED_SESSIONS);
  }
}

function serializeCompactDb(store: IndexedStore): string {
  pruneExpiredDbTokens(store.db);
  return JSON.stringify(store.db);
}

async function performAsyncAtomicWrite(payload: string): Promise<void> {
  const dir = getWritableDataDir();
  if (!dir) return;
  const dbFile = path.join(dir, 'db.json');
  const bakFile = path.join(dir, 'db.bak.json');
  const tmpFile = `${dbFile}.${process.pid}.tmp`;
  try {
    await fsp.mkdir(dir, { recursive: true });
    // Keep a rolling backup of the previous valid DB every few writes
    if (totalWritesCount % 5 === 0 && fs.existsSync(dbFile)) {
      await fsp.copyFile(dbFile, bakFile).catch(() => {});
    }
    await fsp.writeFile(tmpFile, payload, 'utf8');
    await fsp.rename(tmpFile, dbFile);
    totalWritesCount += 1;
  } catch {
    await fsp.unlink(tmpFile).catch(() => {});
    resolvedDataDir = null;
  }
}

function writeDbSyncImmediate(store: IndexedStore): void {
  const dir = getWritableDataDir();
  if (!dir) return;
  const dbFile = path.join(dir, 'db.json');
  const bakFile = path.join(dir, 'db.bak.json');
  const tmpFile = `${dbFile}.${process.pid}.sync.tmp`;
  try {
    if (totalWritesCount % 5 === 0 && fs.existsSync(dbFile)) {
      fs.copyFileSync(dbFile, bakFile);
    }
    fs.writeFileSync(tmpFile, serializeCompactDb(store), 'utf8');
    fs.renameSync(tmpFile, dbFile);
    totalWritesCount += 1;
    dirtyFlag = false;
  } catch {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // Ignore cleanup error
    }
    resolvedDataDir = null;
  }
}

function commitStore(store: IndexedStore, urgent: boolean): void {
  dirtyFlag = true;
  if (urgent) {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    writeDbSyncImmediate(store);
    return;
  }

  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      if (!dirtyFlag || !warmStore) return;
      dirtyFlag = false;
      const payload = serializeCompactDb(warmStore);
      pendingAsyncWritesCount += 1;
      flushChain = flushChain
        .then(() => performAsyncAtomicWrite(payload))
        .catch(() => {})
        .finally(() => {
          pendingAsyncWritesCount = Math.max(0, pendingAsyncWritesCount - 1);
        });
    }, BACKGROUND_FLUSH_MS);
    if (typeof flushTimer.unref === 'function') {
      flushTimer.unref();
    }
  }
}

export function flushStoreToDiskSync(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (!warmStore || (!dirtyFlag && pendingAsyncWritesCount === 0)) return;
  dirtyFlag = false;
  const dir = getWritableDataDir();
  if (!dir) return;
  try {
    const dbFile = path.join(dir, 'db.json');
    const bakFile = path.join(dir, 'db.bak.json');
    const tmpFile = `${dbFile}.sync.tmp`;
    if (fs.existsSync(dbFile)) {
      fs.copyFileSync(dbFile, bakFile);
    }
    fs.writeFileSync(tmpFile, serializeCompactDb(warmStore), 'utf8');
    fs.renameSync(tmpFile, dbFile);
    totalWritesCount += 1;
  } catch {
    // Ignore shutdown write error
  }
}

export function resetInMemoryStoreCacheForTests(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  warmStore = null;
  dirtyFlag = false;
  activeUserTokens.clear();
  adminTokens.clear();
  step1Tokens.clear();
}

export function getStoreHealthSnapshot() {
  const store = loadStore();
  return {
    usersCount: store.db.users.length,
    sessionsCount: store.db.sessions.length,
    cachedTokensCount: activeUserTokens.size,
    pendingFlush: dirtyFlag || pendingAsyncWritesCount > 0,
    writesCompleted: totalWritesCount,
  };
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

function pushSessionToIndexes(store: IndexedStore, session: UserSessionLog): void {
  store.db.sessions.unshift(session);
  store.sessionsById.set(session.id, session);
  let list = store.sessionsByUserId.get(session.userId);
  if (!list) {
    list = [];
    store.sessionsByUserId.set(session.userId, list);
  }
  list.unshift(session);
  if (list.length > 35) {
    list.length = 35;
  }
  if (store.db.sessions.length > MAX_STORED_SESSIONS) {
    const removed = store.db.sessions.splice(MAX_STORED_SESSIONS);
    for (const r of removed) {
      store.sessionsById.delete(r.id);
    }
  }
}

function openUserSession(store: IndexedStore, user: StoredUser): { userToken: string; session: UserSessionLog } {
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
  pushSessionToIndexes(store, session);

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
  store.db.activeTokens[userToken] = tokenRecord;

  return { userToken, session };
}

export function registerSiteUser(rawUsername: unknown, rawPassword: unknown) {
  const check = validateUsernameAndPassword(rawUsername, rawPassword);
  if (!check.ok) {
    return { ok: false as const, status: 400, message: check.message };
  }
  const store = loadStore();
  const lower = check.username.toLowerCase();
  if (store.usersByLower.has(lower)) {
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
  store.db.users.push(user);
  store.usersById.set(user.id, user);
  store.usersByLower.set(lower, user);

  const { userToken, session } = openUserSession(store, user);
  commitStore(store, true);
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
  const store = loadStore();
  const lower = check.username.toLowerCase();
  const user = store.usersByLower.get(lower);
  if (!user || !verifyPasswordHash(check.password, user.passwordHash)) {
    return { ok: false as const, status: 401, message: 'שם משתמש או סיסמה שגויים.' };
  }
  const { userToken, session } = openUserSession(store, user);
  commitStore(store, true);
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
  const store = loadStore();

  const cached = activeUserTokens.get(token);
  if (cached) {
    if (now > cached.expiresAt || store.deletedSet.has(cached.userId)) {
      activeUserTokens.delete(token);
      return null;
    }
    return cached;
  }

  const persisted = store.db.activeTokens[token];
  if (persisted) {
    if (now > persisted.expiresAt || store.deletedSet.has(persisted.userId)) {
      delete store.db.activeTokens[token];
      commitStore(store, false);
      return null;
    }
    activeUserTokens.set(token, persisted);
    return persisted;
  }

  // Stateless HMAC token fallback (survives server restarts & multi-instance routing)
  const signed = verifySignedPayload<SignedUserTokenPayload>(token);
  if (!signed || !signed.uid || !signed.sid || typeof signed.exp !== 'number') {
    return null;
  }
  if (now > signed.exp || store.deletedSet.has(signed.uid)) {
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
  store: IndexedStore,
  info: ActiveUserToken,
  userSeal?: string
): { user: StoredUser | null; deleted: boolean; mutated: boolean } {
  if (store.deletedSet.has(info.userId)) {
    return { user: null, deleted: true, mutated: false };
  }
  const existing = store.usersById.get(info.userId);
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
      const lower = sealed.username.toLowerCase();
      const recreated: StoredUser = {
        id: sealed.id,
        username: sealed.username,
        usernameLower: lower,
        passwordHash: hashPassword(crypto.randomBytes(16).toString('hex')),
        createdAt: sealed.createdAt || new Date().toISOString(),
        klonks: Math.max(0, Math.round(Number(sealed.klonks) || 0)),
        unlockedHolikIds: validIds,
        activeHolikId: activeId,
        totalLogins: Math.max(1, Number(sealed.totalLogins) || 1),
        lastLoginAt: sealed.lastLoginAt || new Date().toISOString(),
      };
      store.db.users.push(recreated);
      store.usersById.set(recreated.id, recreated);
      store.usersByLower.set(lower, recreated);

      const nowIso = new Date().toISOString();
      if (!store.sessionsById.has(info.sessionId)) {
        pushSessionToIndexes(store, {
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
): {
  ok: boolean;
  reason?: 'USER_DELETED' | 'INVALID_TOKEN';
  user?: SiteUser;
  userSeal?: string;
  durationSeconds?: number;
  ephemeralSync?: boolean;
} {
  const info = resolveUserToken(token);
  if (!info) return { ok: false, reason: 'INVALID_TOKEN' };
  const store = loadStore();
  const { user, deleted, mutated } = findOrRestoreUser(store, info, userSeal);
  if (deleted) return { ok: false, reason: 'USER_DELETED' };
  if (!user) {
    return { ok: true, ephemeralSync: true, durationSeconds: 0 };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  let session = store.sessionsById.get(info.sessionId);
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
    pushSessionToIndexes(store, session);
  }
  session.lastSeenAt = nowIso;
  session.isActive = true;
  const loginMs = new Date(session.loginAt).getTime();
  const durationSeconds = Math.max(0, Math.round((nowMs - loginMs) / 1000));
  session.durationSeconds = durationSeconds;

  // Coalesce regular heartbeat writes in background; flush urgently only if user was restored
  commitStore(store, mutated);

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
  const store = loadStore();
  delete store.db.activeTokens[token];
  if (info) {
    const session = store.sessionsById.get(info.sessionId);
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
  commitStore(store, true);
}

export function awardStageRewardToUser(
  token: string,
  gameId: HolikGameId,
  clearedLevel: number,
  userSeal?: string
) {
  const info = resolveUserToken(token);
  if (!info) return { ok: false as const, status: 401, message: 'נדרשת התחברות.' };
  const store = loadStore();
  const { user, deleted } = findOrRestoreUser(store, info, userSeal);
  if (deleted || !user) return { ok: false as const, status: 401, message: 'המשתמש לא נמצא.' };

  const safeLevel = Math.max(1, Math.min(5000, Math.floor(Number(clearedLevel) || 1)));
  const activeHolik = getHolikById(user.activeHolikId);
  const buffs = aggregateGameBuffs(activeHolik, gameId);
  const earned = computeStageKlonkReward(safeLevel, buffs.klonkBonusPct);

  user.klonks = Math.max(0, (user.klonks || 0) + earned);
  commitStore(store, true);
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
  const store = loadStore();
  const { user, deleted } = findOrRestoreUser(store, info, userSeal);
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
  commitStore(store, true);
  const publicUser = toPublicUser(user);
  return { ok: true as const, user: publicUser, userSeal: createUserSeal(publicUser) };
}

export function equipHolikForUser(token: string, holikId: string, userSeal?: string) {
  const info = resolveUserToken(token);
  if (!info) return { ok: false as const, status: 401, message: 'נדרשת התחברות.' };
  const store = loadStore();
  const { user, deleted } = findOrRestoreUser(store, info, userSeal);
  if (deleted || !user) return { ok: false as const, status: 401, message: 'המשתמש לא נמצא.' };

  if (!user.unlockedHolikIds.includes(holikId)) {
    return { ok: false as const, status: 403, message: 'חוליק זה עדיין לא נפתח בתיבה שלך.' };
  }
  user.activeHolikId = holikId;
  commitStore(store, true);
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
  const store = loadStore();
  store.db.adminTokens[token] = exp;
  commitStore(store, true);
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
  const store = loadStore();
  const dbExp = store.db.adminTokens[token];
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
  const store = loadStore();
  return {
    customArticles: store.db.customArticles,
    announcement: store.db.announcement,
  };
}

export function buildAdminOverview(): AdminOverviewData {
  const store = loadStore();
  const nowMs = Date.now();

  const normalizedBySessionId = new Map<string, UserSessionLog>();
  const normalizedSessions = store.db.sessions.map((s) => {
    const lastSeenMs = new Date(s.lastSeenAt).getTime();
    const loginMs = new Date(s.loginAt).getTime();
    const stillOnline = s.isActive && nowMs - lastSeenMs < ONLINE_IDLE_MS;
    const computedDuration = stillOnline
      ? Math.max(s.durationSeconds, Math.round((nowMs - loginMs) / 1000))
      : s.durationSeconds;
    const norm: UserSessionLog = {
      ...s,
      isActive: stillOnline,
      durationSeconds: Math.max(0, computedDuration),
    };
    normalizedBySessionId.set(s.id, norm);
    return norm;
  });

  const users: AdminUserSummary[] = store.db.users.map((u) => {
    const rawUserSessions = store.sessionsByUserId.get(u.id) ?? [];
    const userSessions = rawUserSessions.map((s) => normalizedBySessionId.get(s.id) ?? s);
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
      customArticlesCount: store.db.customArticles.length,
    },
    users,
    recentSessions: normalizedSessions.slice(0, 60),
    customArticles: store.db.customArticles,
    announcement: store.db.announcement,
  };
}

export function adminAdjustUser(
  userId: string,
  payload: { deltaKlonks?: unknown; addKlonks?: unknown; grantHolikId?: unknown; newPassword?: unknown }
) {
  const store = loadStore();
  const user = store.usersById.get(userId);
  if (!user) {
    return { ok: false as const, status: 404, message: 'המשתמש לא נמצא.' };
  }
  const rawDelta =
    typeof payload.deltaKlonks === 'number' && Number.isFinite(payload.deltaKlonks)
      ? payload.deltaKlonks
      : typeof payload.addKlonks === 'number' && Number.isFinite(payload.addKlonks)
        ? payload.addKlonks
        : null;
  if (rawDelta !== null) {
    user.klonks = Math.max(0, Math.min(1_000_000_000, user.klonks + Math.round(rawDelta)));
  }
  if (typeof payload.grantHolikId === 'string' && SHOP_MAP.has(payload.grantHolikId)) {
    if (!user.unlockedHolikIds.includes(payload.grantHolikId)) {
      user.unlockedHolikIds.push(payload.grantHolikId);
    }
  }
  if (typeof payload.newPassword === 'string' && payload.newPassword.length >= 4 && payload.newPassword.length <= 72) {
    user.passwordHash = hashPassword(payload.newPassword);
  }
  commitStore(store, true);
  return { ok: true as const, overview: buildAdminOverview() };
}

export function adminDeleteUser(userId: string) {
  const store = loadStore();
  const user = store.usersById.get(userId);
  if (!user) {
    return { ok: false as const, status: 404, message: 'המשתמש לא נמצא.' };
  }

  store.usersById.delete(userId);
  store.usersByLower.delete(user.usernameLower);
  store.db.users = store.db.users.filter((u) => u.id !== userId);

  const userSessions = store.sessionsByUserId.get(userId) ?? [];
  for (const s of userSessions) {
    store.sessionsById.delete(s.id);
  }
  store.sessionsByUserId.delete(userId);
  store.db.sessions = store.db.sessions.filter((s) => s.userId !== userId);

  if (!store.deletedSet.has(userId)) {
    store.deletedSet.add(userId);
    store.db.deletedUserIds.push(userId);
    if (store.db.deletedUserIds.length > MAX_DELETED_IDS) {
      const removed = store.db.deletedUserIds.splice(0, store.db.deletedUserIds.length - MAX_DELETED_IDS);
      for (const r of removed) store.deletedSet.delete(r);
    }
  }

  for (const [t, info] of activeUserTokens) {
    if (info.userId === userId) activeUserTokens.delete(t);
  }
  for (const [t, info] of Object.entries(store.db.activeTokens)) {
    if (info.userId === userId) delete store.db.activeTokens[t];
  }

  commitStore(store, true);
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
  const store = loadStore();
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
  store.db.customArticles.unshift(article);
  commitStore(store, true);
  return { ok: true as const, article, overview: buildAdminOverview() };
}

export function adminDeleteArticle(articleId: string) {
  const store = loadStore();
  store.db.customArticles = store.db.customArticles.filter((a) => a.id !== articleId);
  commitStore(store, true);
  return { ok: true as const, overview: buildAdminOverview() };
}

export function adminSetAnnouncement(rawMessage: unknown) {
  const msg = typeof rawMessage === 'string' ? rawMessage.trim().slice(0, 280) : '';
  const store = loadStore();
  store.db.announcement = msg ? { message: msg, updatedAt: new Date().toISOString() } : null;
  commitStore(store, true);
  return { ok: true as const, overview: buildAdminOverview() };
}
