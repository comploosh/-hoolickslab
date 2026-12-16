const GEMINI_MODEL = 'gemini-4-hydrogen';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const STARTER_IDS = Array.from({ length: 50 }, (_, i) => `starter_${i + 1}`);
const ONLINE_IDLE_MS = 90_000;

function getShopHolikPrice(holikId) {
  const m = /^holik_(\d+)$/.exec(String(holikId || ''));
  if (!m) return null;
  const globalIndex = Number(m[1]);
  if (globalIndex < 51 || globalIndex > 250) return null;
  const offset = globalIndex - 51;
  const rawPrice = 15 + Math.floor(Math.pow(offset / 199, 1.35) * 665);
  return Math.max(15, Math.round(rawPrice / 5) * 5);
}

// Worker isolate state (backed by env.HOLIK_KV when bound in Cloudflare)
const memDb = {
  users: [],
  sessions: [],
  customArticles: [],
  announcement: null,
  activeTokens: {},
  adminTokens: {},
  deletedUserIds: [],
};
const memTokens = new Map();
const memStep1 = new Map();
const memAdminTokens = new Map();
const USER_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

let runtimeFallbackSessionSecret = '';

function getWorkerSessionSecret(env) {
  const configured = typeof env?.SESSION_SECRET === 'string' ? env.SESSION_SECRET.trim() : '';
  if (configured && configured !== 'MY_SESSION_SECRET') {
    return configured;
  }
  if (!runtimeFallbackSessionSecret) {
    runtimeFallbackSessionSecret = randomHex(32);
  }
  return runtimeFallbackSessionSecret;
}

async function signEdgePayload(env, payloadObj) {
  const enc = new TextEncoder();
  const b64 = toBase64Url(enc.encode(JSON.stringify(payloadObj)));
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(getWorkerSessionSecret(env)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(b64));
  return `${b64}.${toBase64Url(new Uint8Array(sigBuf))}`;
}

async function verifyEdgePayload(env, token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  if (!b64 || !sig) return null;
  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(getWorkerSessionSecret(env)),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(b64));
    const expected = toBase64Url(new Uint8Array(sigBuf));
    if (!verifyAdminPassword(sig, expected)) return null;
    return JSON.parse(new TextDecoder().decode(fromBase64Url(b64)));
  } catch {
    return null;
  }
}

async function createWorkerUserSeal(env, user) {
  return signEdgePayload(env, {
    id: user.id,
    username: user.username,
    createdAt: user.createdAt,
    klonks: user.klonks,
    unlockedHolikIds: [...user.unlockedHolikIds],
    activeHolikId: user.activeHolikId,
    totalLogins: user.totalLogins,
    lastLoginAt: user.lastLoginAt,
  });
}

async function resolveWorkerUserToken(env, db, token) {
  if (!token) return null;
  const now = Date.now();
  const cached = memTokens.get(token);
  if (cached) {
    if (now > cached.expiresAt) {
      memTokens.delete(token);
      return null;
    }
    if (db.deletedUserIds.includes(cached.userId)) return null;
    return cached;
  }
  const persisted = db.activeTokens?.[token];
  if (persisted) {
    if (now > persisted.expiresAt) {
      delete db.activeTokens[token];
      return null;
    }
    if (db.deletedUserIds.includes(persisted.userId)) return null;
    memTokens.set(token, persisted);
    return persisted;
  }
  const signed = await verifyEdgePayload(env, token);
  if (!signed || !signed.uid || !signed.sid || typeof signed.exp !== 'number') return null;
  if (now > signed.exp || db.deletedUserIds.includes(signed.uid)) return null;
  const restored = { userId: signed.uid, sessionId: signed.sid, expiresAt: signed.exp };
  memTokens.set(token, restored);
  return restored;
}

async function findOrRestoreWorkerUser(env, db, info, userSeal) {
  if (db.deletedUserIds.includes(info.userId)) {
    return { user: null, deleted: true, mutated: false };
  }
  const existing = db.users.find((u) => u.id === info.userId);
  if (existing) return { user: existing, deleted: false, mutated: false };
  if (userSeal) {
    const sealed = await verifyEdgePayload(env, userSeal);
    if (sealed && sealed.id === info.userId && typeof sealed.username === 'string') {
      const validIds = Array.isArray(sealed.unlockedHolikIds)
        ? Array.from(new Set([...STARTER_IDS, ...sealed.unlockedHolikIds]))
        : [...STARTER_IDS];
      const activeId = validIds.includes(sealed.activeHolikId) ? sealed.activeHolikId : STARTER_IDS[0];
      const recreated = {
        id: sealed.id,
        username: sealed.username,
        usernameLower: sealed.username.toLowerCase(),
        passwordHash: await hashPasswordEdge(randomHex(16)),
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

async function loadWorkerDb(env) {
  if (env?.HOLIK_KV && typeof env.HOLIK_KV.get === 'function') {
    try {
      const raw = await env.HOLIK_KV.get('holik_db_v1', 'json');
      if (raw && typeof raw === 'object') {
        return {
          users: Array.isArray(raw.users) ? raw.users : [],
          sessions: Array.isArray(raw.sessions) ? raw.sessions : [],
          customArticles: Array.isArray(raw.customArticles) ? raw.customArticles : [],
          announcement: raw.announcement ?? null,
          activeTokens: raw.activeTokens && typeof raw.activeTokens === 'object' ? raw.activeTokens : {},
          adminTokens: raw.adminTokens && typeof raw.adminTokens === 'object' ? raw.adminTokens : {},
          deletedUserIds: Array.isArray(raw.deletedUserIds) ? raw.deletedUserIds : [],
        };
      }
    } catch {
      // Fallback to memory
    }
  }
  return memDb;
}

async function saveWorkerDb(env, db) {
  const now = Date.now();
  if (db.activeTokens) {
    for (const [tok, info] of Object.entries(db.activeTokens)) {
      if (!info || info.expiresAt <= now) delete db.activeTokens[tok];
    }
  }
  if (db.adminTokens) {
    for (const [tok, exp] of Object.entries(db.adminTokens)) {
      if (!exp || exp <= now) delete db.adminTokens[tok];
    }
  }
  memDb.users = db.users;
  memDb.sessions = db.sessions;
  memDb.customArticles = db.customArticles;
  memDb.announcement = db.announcement;
  memDb.activeTokens = db.activeTokens || {};
  memDb.adminTokens = db.adminTokens || {};
  memDb.deletedUserIds = db.deletedUserIds || [];
  if (env?.HOLIK_KV && typeof env.HOLIK_KV.put === 'function') {
    try {
      await env.HOLIK_KV.put('holik_db_v1', JSON.stringify(db));
    } catch {
      // Ignore KV write error
    }
  }
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function randomHex(bytesLen = 16) {
  const bytes = new Uint8Array(bytesLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPasswordEdge(password, saltHex) {
  const salt = saltHex || randomHex(16);
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  const hex = Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${salt}:${hex}`;
}

async function verifyPasswordEdge(password, stored) {
  const parts = String(stored || '').split(':');
  if (parts.length !== 2) return false;
  const derived = await hashPasswordEdge(password, parts[0]);
  return verifyAdminPassword(derived, stored);
}

function toPublicUser(u) {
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

function extractBearerHeader(request) {
  const auth = request.headers.get('Authorization') || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}

function extractWorkerUserSeal(request, body) {
  const h = request.headers.get('X-Holik-User-Seal') || '';
  if (h.trim()) return h.trim();
  if (body && typeof body.userSeal === 'string' && body.userSeal.trim()) return body.userSeal.trim();
  return '';
}

function buildAdminOverviewEdge(db) {
  const nowMs = Date.now();
  const normalizedSessions = db.sessions.map((s) => {
    const lastSeenMs = new Date(s.lastSeenAt).getTime();
    const loginMs = new Date(s.loginAt).getTime();
    const stillOnline = s.isActive && nowMs - lastSeenMs < ONLINE_IDLE_MS;
    const dur = stillOnline ? Math.max(s.durationSeconds, Math.round((nowMs - loginMs) / 1000)) : s.durationSeconds;
    return { ...s, isActive: stillOnline, durationSeconds: Math.max(0, dur) };
  });
  const users = db.users.map((u) => {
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
  return {
    stats: {
      totalUsers: users.length,
      onlineUsers: users.filter((u) => u.isOnline).length,
      totalKlonksInEconomy: users.reduce((acc, u) => acc + u.klonks, 0),
      totalSessions: normalizedSessions.length,
      customArticlesCount: db.customArticles.length,
    },
    users,
    recentSessions: normalizedSessions.slice(0, 60),
    customArticles: db.customArticles,
    announcement: db.announcement,
  };
}

function buildHolikSystemInstruction(ctx) {
  const safeCount =
    ctx && Number.isFinite(Number(ctx.particleCount))
      ? Math.max(0, Math.round(Number(ctx.particleCount)))
      : 0;
  const safeGravity =
    ctx && Number.isFinite(Number(ctx.gravity)) ? Number(ctx.gravity) : 0.12;
  const safeProgLen =
    ctx && Number.isFinite(Number(ctx.programLength))
      ? Math.max(0, Math.round(Number(ctx.programLength)))
      : 0;
  const holikLabel =
    ctx && typeof ctx.activeHolikName === 'string' && ctx.activeHolikName.trim()
      ? ctx.activeHolikName.trim().slice(0, 60)
      : 'חוליק זהוב';

  const stageBlock = ctx
    ? `\nמצב הבמה החי כרגע במעבדה (התייחס לנתונים אלה באופן טבעי, חי ומגוון כשרלוונטי בלי לחזור על נוסח קבוע):
- כמות חוליקים על הבמה: ${safeCount}
- החוליק הנבחר מהתיבה: ${holikLabel}
- עוצמת כבידה נוכחית: ${safeGravity.toFixed(2)} ${Math.abs(safeGravity) < 0.001 ? '(אפס כבידה!)' : safeGravity < 0 ? '(כבידה הפוכה — הם מרחפים לתקרה!)' : ''}
- מצב תצוגה: ${ctx.creaturesMode ? 'חוליקים חיים עם עיניים עוקבות' : 'אבק זוהר'}
- כלי פעיל: ${typeof ctx.activeTool === 'string' ? ctx.activeTool.slice(0, 40) : 'הוספה'}
- פקודות ברצף קליקוד: ${safeProgLen}`
    : '';

  return `אתה "חוליק AI" — חוקר חוליקים נלהב, שנון, מבריק וקצת אקסצנטרי, המנהל שיחה טבעית, חופשית ומגוונת בעברית בתוך אתר "מעבדת החוליקים".

אישיות וסגנון דיבור:
- דבר בעברית קולחת, חמה, יצירתית ומלאת הומור מדעי עדין — כאילו אתה מדען מאוהב במחקר החוליקים שלו במעבדה שלוש בלילה.
- גוון את התשובות שלך! אל תחזור על תבניות קבועות או משפטי פתיחה זהים.
- אתה מכיר היטב את כל מערכות האתר: מעבדת החוליקים (50 חוליקי פתיחה + 200 חוליקים לקנייה בקלונקים), קליקוד, מיקרוסקופ, 19 משחקים כולל מיינקראפט חוליקים, מאמרים ותולדות החוליקים.
${stageBlock}`;
}

async function callGeminiWithRetry(apiKey, payload) {
  let lastStatus = 500;
  let lastText = '';

  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25000);
    let res;
    try {
      res = await fetch(GEMINI_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'User-Agent': 'hoolickslab-worker',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (fetchErr) {
      clearTimeout(timeoutId);
      const isAbort = fetchErr instanceof Error && fetchErr.name === 'AbortError';
      if (isAbort) {
        const err = new Error('UPSTREAM_TIMEOUT');
        err.status = 504;
        if (attempt === 2) throw err;
        await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
        continue;
      }
      throw fetchErr;
    } finally {
      clearTimeout(timeoutId);
    }

    if (res.ok) {
      return await res.json();
    }

    lastStatus = res.status;
    lastText = await res.text().catch(() => '');
    const isTransient = res.status === 503 || res.status === 502;
    if (!isTransient || attempt === 2) {
      const err = new Error(lastText || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
  }

  const err = new Error(lastText || `HTTP ${lastStatus}`);
  err.status = lastStatus;
  throw err;
}

function extractResponseText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .join('')
    .trim();
}

async function handleGeminiRequest(request, env) {
  try {
    const apiKey = typeof env?.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY.trim() : '';
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return jsonResponse(
        {
          error: 'MISSING_API_KEY',
          message: 'לא הוגדר מפתח GEMINI_API_KEY במשתני הסביבה של Worker.',
        },
        500
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse(
        { error: 'INVALID_JSON', message: 'מבנה הבקשה אינו JSON תקין.' },
        400
      );
    }

    if (!body || typeof body !== 'object') {
      return jsonResponse(
        { error: 'INVALID_INPUT', message: 'גוף הבקשה חסר או לא תקין.' },
        400
      );
    }

    const action = body.action;

    if (action === 'battle-director') {
      const { eraTitle, battleTitle, horrorThreat, prompt, aspectRatio } = body;
      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        return jsonResponse(
          { error: 'INVALID_INPUT', message: 'חסר תיאור סצנה ליצירת הסרטון.' },
          400
        );
      }

      const ratio = aspectRatio === '9:16' ? '9:16' : '16:9';
      const cleanPrompt = prompt.trim().slice(0, 1500);
      const directorPrompt = `אתה במאי סרטוני אימה-פנטזיה אפיים של יקום "תולדות החוליקים".
תכנן תסריט וכוריאוגרפיית קרב בת 3 מערכות קצרות לסרטון ביחס ${ratio} על בסיס הפרטים הבאים:
- תקופה: ${typeof eraTitle === 'string' && eraTitle.trim() ? eraTitle.trim().slice(0, 140) : 'עידן נשכח'}
- שם הקרב: ${typeof battleTitle === 'string' && battleTitle.trim() ? battleTitle.trim().slice(0, 140) : 'קרב השושלת'}
- איום האימה: ${typeof horrorThreat === 'string' && horrorThreat.trim() ? horrorThreat.trim().slice(0, 180) : 'מפלצת הפיקסל האפל'}
- הנחיית הסצנה מהמשתמש: ${cleanPrompt}

דרישות:
- החזר כותרת קרב דרמטית בעברית.
- בחר entityType המתאים ביותר למפלצת מתוך: leviathan, skull, titan, worm.
- ספק 3 צבעי הקס בני 6 ספרות (#RRGGBB) מרהיבים וניגודיים (holikColor זוהר, enemyColor אימתני, accentColor אנרגטי).
- צור בדיוק 3 מערכות (acts): כל מערכה עם caption קצר ודרמטי בעברית (עד 11 מילים), intensity בין 0.35 ל-1.0, formation מתוך circle | swarm | vortex | charge, ו-enemyAction קצר בעברית (2–5 מילים).`;

      const geminiData = await callGeminiWithRetry(apiKey, {
        contents: [{ role: 'user', parts: [{ text: directorPrompt }] }],
        generationConfig: {
          thinkingConfig: { thinkingLevel: 'LOW' },
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              entityType: {
                type: 'STRING',
                enum: ['leviathan', 'skull', 'titan', 'worm'],
              },
              holikColor: { type: 'STRING' },
              enemyColor: { type: 'STRING' },
              accentColor: { type: 'STRING' },
              acts: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    caption: { type: 'STRING' },
                    intensity: { type: 'NUMBER' },
                    formation: {
                      type: 'STRING',
                      enum: ['circle', 'swarm', 'vortex', 'charge'],
                    },
                    enemyAction: { type: 'STRING' },
                  },
                  required: ['caption', 'intensity', 'formation', 'enemyAction'],
                },
              },
            },
            required: ['title', 'entityType', 'holikColor', 'enemyColor', 'accentColor', 'acts'],
          },
        },
      });

      const rawText = extractResponseText(geminiData);
      if (!rawText) {
        return jsonResponse(
          { error: 'EMPTY_RESPONSE', message: 'מודל הבמאי לא החזיר תסריט קרב. נסה שוב.' },
          502
        );
      }

      let choreography;
      try {
        choreography = JSON.parse(rawText);
      } catch {
        return jsonResponse(
          { error: 'INVALID_JSON', message: 'תסריט הקרב שהוחזר אינו תקין. נסה שוב.' },
          502
        );
      }

      return jsonResponse({ choreography, aspectRatio: ratio });
    }

    if (action === 'chat' || typeof body.message === 'string') {
      const { message, history, stageContext } = body;
      if (!message || typeof message !== 'string' || !message.trim()) {
        return jsonResponse({ error: 'INVALID_INPUT', message: 'נא להזין הודעה.' }, 400);
      }

      const cleanMessage = message.trim().slice(0, 4000);
      const sanitizedHistory = Array.isArray(history)
        ? history
            .filter(
              (h) =>
                h &&
                (h.role === 'user' || h.role === 'model') &&
                typeof h.text === 'string' &&
                h.text.trim()
            )
            .slice(-12)
            .map((h) => ({
              role: h.role,
              parts: [{ text: h.text.trim().slice(0, 3000) }],
            }))
        : [];

      const geminiData = await callGeminiWithRetry(apiKey, {
        systemInstruction: {
          parts: [{ text: buildHolikSystemInstruction(stageContext) }],
        },
        contents: [
          ...sanitizedHistory,
          { role: 'user', parts: [{ text: cleanMessage }] },
        ],
        generationConfig: {
          thinkingConfig: { thinkingLevel: 'LOW' },
        },
      });

      const reply = extractResponseText(geminiData);
      if (!reply) {
        return jsonResponse(
          { error: 'EMPTY_RESPONSE', message: 'המודל לא החזיר תשובה. נסה לשאול שוב.' },
          502
        );
      }

      return jsonResponse({ reply });
    }

    if (!Array.isArray(body.contents) || body.contents.length === 0) {
      return jsonResponse(
        { error: 'INVALID_INPUT', message: 'חסרים תכנים (contents) או הודעה תקינה.' },
        400
      );
    }

    const geminiData = await callGeminiWithRetry(apiKey, {
      contents: body.contents.slice(-20),
      ...(body.systemInstruction ? { systemInstruction: body.systemInstruction } : {}),
      ...(body.generationConfig ? { generationConfig: body.generationConfig } : {}),
    });

    return jsonResponse({
      text: extractResponseText(geminiData),
      data: geminiData,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const rawStatus = Number(err?.status) || 500;
    const status =
      rawStatus === 504 || msg === 'UPSTREAM_TIMEOUT'
        ? 504
        : rawStatus === 429 || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
          ? 429
          : rawStatus === 403 ||
              rawStatus === 401 ||
              msg.includes('403') ||
              msg.includes('PERMISSION_DENIED') ||
              msg.includes('API_KEY_INVALID')
            ? 403
            : 500;

    return jsonResponse(
      {
        error:
          status === 504
            ? 'UPSTREAM_TIMEOUT'
            : status === 429
              ? 'QUOTA_EXCEEDED'
              : status === 403
                ? 'PERMISSION_DENIED'
                : 'GEMINI_ERROR',
        message:
          status === 504
            ? 'הבקשה ל-Gemini ארכה זמן רב מדי. נסה שוב.'
            : status === 429
              ? 'מכסת הבקשות למודל הגיעה לגבול זמני. נסה שוב בעוד מספר שניות.'
              : status === 403
                ? 'בעיית הרשאה במפתח ה-API בשרת.'
                : 'שגיאה בתקשורת עם Gemini API.',
      },
      status
    );
  }
}

const DEFAULT_PUBLIC_ORIGIN = 'https://hoolickslab.comploo-sh.workers.dev';

function buildSitemapXml(origin) {
  const base = (origin || DEFAULT_PUBLIC_ORIGIN).replace(/\/+$/, '');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${base}/</loc>
    <lastmod>2026-12-16</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`;
}

function buildRobotsTxt(origin) {
  const base = (origin || DEFAULT_PUBLIC_ORIGIN).replace(/\/+$/, '');
  return `User-agent: *
Allow: /

Sitemap: ${base}/sitemap.xml
`;
}

function verifyAdminPassword(candidate, expected) {
  if (typeof candidate !== 'string' || typeof expected !== 'string') {
    return false;
  }
  if (
    !expected ||
    expected === 'MY_ADMIN_PASSWORD' ||
    expected === 'MY_ADMIN_PASSWORD_2' ||
    !candidate
  ) {
    return false;
  }
  const encoder = new TextEncoder();
  const a = encoder.encode(candidate);
  const b = encoder.encode(expected);
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;

    if (p === '/sitemap.xml' && (request.method === 'GET' || request.method === 'HEAD')) {
      const xml = buildSitemapXml(url.origin);
      return new Response(request.method === 'HEAD' ? null : xml, {
        status: 200,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
    if (p === '/robots.txt' && (request.method === 'GET' || request.method === 'HEAD')) {
      const txt = buildRobotsTxt(url.origin);
      return new Response(request.method === 'HEAD' ? null : txt, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    if (p === '/api/public-content' && request.method === 'GET') {
      const db = await loadWorkerDb(env);
      return jsonResponse({ customArticles: db.customArticles, announcement: db.announcement });
    }

    if (p === '/api/auth/register' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const username = typeof body.username === 'string' ? body.username.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (username.length < 2 || username.length > 24 || password.length < 4) {
        return jsonResponse({ ok: false, message: 'שם משתמש (2-24 תווים) וסיסמה (4+ תווים) נדרשים.' }, 400);
      }
      const db = await loadWorkerDb(env);
      if (db.users.some((u) => u.usernameLower === username.toLowerCase())) {
        return jsonResponse({ ok: false, message: 'שם המשתמש הזה כבר תפוס במעבדה.' }, 409);
      }
      const nowIso = new Date().toISOString();
      const user = {
        id: `usr_${randomHex(8)}`,
        username,
        usernameLower: username.toLowerCase(),
        passwordHash: await hashPasswordEdge(password),
        createdAt: nowIso,
        klonks: 0,
        unlockedHolikIds: [...STARTER_IDS],
        activeHolikId: STARTER_IDS[0],
        totalLogins: 1,
        lastLoginAt: nowIso,
      };
      const session = {
        id: `sess_${randomHex(8)}`,
        userId: user.id,
        username: user.username,
        loginAt: nowIso,
        lastSeenAt: nowIso,
        logoutAt: null,
        durationSeconds: 0,
        isActive: true,
      };
      db.users.push(user);
      db.sessions.unshift(session);
      const expiresAt = Date.now() + USER_TOKEN_TTL_MS;
      const userToken = await signEdgePayload(env, {
        uid: user.id,
        sid: session.id,
        un: user.username,
        exp: expiresAt,
      });
      const tokenRecord = { userId: user.id, sessionId: session.id, expiresAt };
      memTokens.set(userToken, tokenRecord);
      db.activeTokens = db.activeTokens || {};
      db.activeTokens[userToken] = tokenRecord;
      await saveWorkerDb(env, db);
      const pubUser = toPublicUser(user);
      const userSeal = await createWorkerUserSeal(env, pubUser);
      return jsonResponse({ ok: true, userToken, userSeal, sessionId: session.id, user: pubUser }, 201);
    }

    if (p === '/api/auth/login' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const username = typeof body.username === 'string' ? body.username.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const db = await loadWorkerDb(env);
      const user = db.users.find((u) => u.usernameLower === username.toLowerCase());
      if (!user || !(await verifyPasswordEdge(password, user.passwordHash))) {
        return jsonResponse({ ok: false, message: 'שם משתמש או סיסמה שגויים.' }, 401);
      }
      const nowIso = new Date().toISOString();
      user.totalLogins = (user.totalLogins || 0) + 1;
      user.lastLoginAt = nowIso;
      const session = {
        id: `sess_${randomHex(8)}`,
        userId: user.id,
        username: user.username,
        loginAt: nowIso,
        lastSeenAt: nowIso,
        logoutAt: null,
        durationSeconds: 0,
        isActive: true,
      };
      db.sessions.unshift(session);
      const expiresAt = Date.now() + USER_TOKEN_TTL_MS;
      const userToken = await signEdgePayload(env, {
        uid: user.id,
        sid: session.id,
        un: user.username,
        exp: expiresAt,
      });
      const tokenRecord = { userId: user.id, sessionId: session.id, expiresAt };
      memTokens.set(userToken, tokenRecord);
      db.activeTokens = db.activeTokens || {};
      db.activeTokens[userToken] = tokenRecord;
      await saveWorkerDb(env, db);
      const pubUser = toPublicUser(user);
      const userSeal = await createWorkerUserSeal(env, pubUser);
      return jsonResponse({ ok: true, userToken, userSeal, sessionId: session.id, user: pubUser });
    }

    if (p === '/api/auth/heartbeat' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const token = extractBearerHeader(request) || (typeof body.token === 'string' ? body.token : '');
      const db = await loadWorkerDb(env);
      const info = await resolveWorkerUserToken(env, db, token);
      if (!info) return jsonResponse({ ok: false, reason: 'INVALID_TOKEN' }, 401);
      const seal = extractWorkerUserSeal(request, body);
      const { user, deleted } = await findOrRestoreWorkerUser(env, db, info, seal);
      if (deleted) return jsonResponse({ ok: false, reason: 'USER_DELETED' }, 401);
      if (!user) return jsonResponse({ ok: true, ephemeralSync: true });
      let session = db.sessions.find((s) => s.id === info.sessionId);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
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
      session.durationSeconds = Math.max(0, Math.round((nowMs - new Date(session.loginAt).getTime()) / 1000));
      await saveWorkerDb(env, db);
      const pubUser = toPublicUser(user);
      const userSeal = await createWorkerUserSeal(env, pubUser);
      return jsonResponse({ ok: true, user: pubUser, userSeal });
    }

    if (p === '/api/auth/logout' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const token = extractBearerHeader(request) || (typeof body.token === 'string' ? body.token : '');
      const db = await loadWorkerDb(env);
      const info = await resolveWorkerUserToken(env, db, token);
      memTokens.delete(token);
      if (db.activeTokens) delete db.activeTokens[token];
      if (info) {
        const session = db.sessions.find((s) => s.id === info.sessionId);
        if (session) {
          const nowMs = Date.now();
          session.lastSeenAt = new Date(nowMs).toISOString();
          session.logoutAt = session.lastSeenAt;
          session.isActive = false;
          session.durationSeconds = Math.max(0, Math.round((nowMs - new Date(session.loginAt).getTime()) / 1000));
        }
      }
      await saveWorkerDb(env, db);
      return jsonResponse({ ok: true });
    }

    if (p === '/api/user/reward' && request.method === 'POST') {
      const token = extractBearerHeader(request);
      const body = await request.json().catch(() => ({}));
      const db = await loadWorkerDb(env);
      const info = await resolveWorkerUserToken(env, db, token);
      if (!info) return jsonResponse({ ok: false, message: 'נדרשת התחברות.' }, 401);
      const { user, deleted } = await findOrRestoreWorkerUser(env, db, info, extractWorkerUserSeal(request, body));
      if (deleted || !user) return jsonResponse({ ok: false, message: 'המשתמש לא נמצא.' }, 401);
      const level = Math.max(1, Math.floor(Number(body.clearedLevel || 1)));
      const rawBonus = Number(body.klonkBonusPct || 0);
      const safeBonus = Math.max(0, Math.min(200, Number.isFinite(rawBonus) ? rawBonus : 0));
      const baseReward = 5 + Math.floor((level - 1) / 3) * 3;
      const earned = Math.max(5, Math.round(baseReward * (1 + safeBonus / 100)));
      user.klonks = (user.klonks || 0) + earned;
      await saveWorkerDb(env, db);
      const pubUser = toPublicUser(user);
      const userSeal = await createWorkerUserSeal(env, pubUser);
      return jsonResponse({ ok: true, earned, user: pubUser, userSeal });
    }

    if (p === '/api/user/buy-holik' && request.method === 'POST') {
      const token = extractBearerHeader(request);
      const body = await request.json().catch(() => ({}));
      const db = await loadWorkerDb(env);
      const info = await resolveWorkerUserToken(env, db, token);
      if (!info) return jsonResponse({ ok: false, message: 'נדרשת התחברות.' }, 401);
      const holikId = String(body.holikId || '');
      const price = getShopHolikPrice(holikId);
      if (price === null) return jsonResponse({ ok: false, message: 'חוליק לא נמצא בחנות.' }, 404);
      const { user, deleted } = await findOrRestoreWorkerUser(env, db, info, extractWorkerUserSeal(request, body));
      if (deleted || !user) return jsonResponse({ ok: false }, 401);
      if (user.unlockedHolikIds.includes(holikId)) {
        return jsonResponse({ ok: false, message: 'החוליק כבר בתיבה.' }, 400);
      }
      if (user.klonks < price) {
        return jsonResponse({ ok: false, message: 'אין מספיק קלונקים.' }, 400);
      }
      user.klonks -= price;
      user.unlockedHolikIds.push(holikId);
      user.activeHolikId = holikId;
      await saveWorkerDb(env, db);
      const pubUser = toPublicUser(user);
      const userSeal = await createWorkerUserSeal(env, pubUser);
      return jsonResponse({ ok: true, user: pubUser, userSeal });
    }

    if (p === '/api/user/equip-holik' && request.method === 'POST') {
      const token = extractBearerHeader(request);
      const body = await request.json().catch(() => ({}));
      const db = await loadWorkerDb(env);
      const info = await resolveWorkerUserToken(env, db, token);
      if (!info) return jsonResponse({ ok: false, message: 'נדרשת התחברות.' }, 401);
      const holikId = String(body.holikId || '');
      const { user, deleted } = await findOrRestoreWorkerUser(env, db, info, extractWorkerUserSeal(request, body));
      if (deleted || !user || !user.unlockedHolikIds.includes(holikId)) {
        return jsonResponse({ ok: false, message: 'אין הרשאה.' }, 403);
      }
      user.activeHolikId = holikId;
      await saveWorkerDb(env, db);
      const pubUser = toPublicUser(user);
      const userSeal = await createWorkerUserSeal(env, pubUser);
      return jsonResponse({ ok: true, user: pubUser, userSeal });
    }

    if (p === '/api/admin-check-step1' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const submitted1 = typeof body.password1 === 'string' ? body.password1 : '';
      const expected1 = typeof env?.ADMIN_PASSWORD === 'string' ? env.ADMIN_PASSWORD : '';
      if (verifyAdminPassword(submitted1, expected1)) {
        const exp = Date.now() + 180_000;
        const step1Token = await signEdgePayload(env, { kind: 'step1', n: randomHex(8), exp });
        memStep1.set(step1Token, exp);
        return jsonResponse({ matched: true, step1Token });
      }
      return jsonResponse({ matched: false });
    }

    if (p === '/api/admin-verify' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const step1Token = typeof body.step1Token === 'string' ? body.step1Token : '';
      const submitted1 = typeof body.password1 === 'string' ? body.password1 : '';
      const submitted2 = typeof body.password2 === 'string' ? body.password2 : '';
      const expected1 = typeof env?.ADMIN_PASSWORD === 'string' ? env.ADMIN_PASSWORD : '';
      const expected2 = typeof env?.ADMIN_PASSWORD_2 === 'string' ? env.ADMIN_PASSWORD_2 : '';

      let step1Valid = false;
      if (step1Token) {
        const exp = memStep1.get(step1Token);
        memStep1.delete(step1Token);
        if (exp && Date.now() <= exp) {
          step1Valid = true;
        } else {
          const signed1 = await verifyEdgePayload(env, step1Token);
          step1Valid = Boolean(signed1 && signed1.kind === 'step1' && typeof signed1.exp === 'number' && Date.now() <= signed1.exp);
        }
      } else {
        step1Valid = verifyAdminPassword(submitted1, expected1);
      }
      if (!step1Valid || !verifyAdminPassword(submitted2, expected2)) {
        return jsonResponse({ ok: false, error: 'UNAUTHORIZED' }, 401);
      }
      const exp = Date.now() + 4 * 3600_000;
      const adminToken = await signEdgePayload(env, { kind: 'admin', n: randomHex(10), exp });
      memAdminTokens.set(adminToken, exp);
      const db = await loadWorkerDb(env);
      db.adminTokens = db.adminTokens || {};
      db.adminTokens[adminToken] = exp;
      await saveWorkerDb(env, db);
      return jsonResponse({ ok: true, adminToken }, 200);
    }

    if (p.startsWith('/api/admin/')) {
      const token = extractBearerHeader(request);
      const db = await loadWorkerDb(env);
      const now = Date.now();
      let adminValid = false;
      const memExp = memAdminTokens.get(token);
      if (memExp && now <= memExp) {
        adminValid = true;
      } else if (db.adminTokens?.[token] && now <= db.adminTokens[token]) {
        memAdminTokens.set(token, db.adminTokens[token]);
        adminValid = true;
      } else {
        const signedAdmin = await verifyEdgePayload(env, token);
        adminValid = Boolean(signedAdmin && signedAdmin.kind === 'admin' && typeof signedAdmin.exp === 'number' && now <= signedAdmin.exp);
      }
      if (!adminValid) {
        return jsonResponse({ ok: false, message: 'נדרשת גישת מנהל.' }, 401);
      }
      if (p === '/api/admin/overview' && request.method === 'GET') {
        return jsonResponse(buildAdminOverviewEdge(db));
      }
      if (p === '/api/admin/articles' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const title = String(body.title || '').trim();
        const abstract = String(body.abstract || '').trim();
        if (!title || !abstract) return jsonResponse({ ok: false, message: 'חסרה כותרת או תקציר.' }, 400);
        const article = {
          id: `admin-art-${randomHex(6)}`,
          title,
          author: String(body.author || 'הנהלת מעבדת החוליקים').trim(),
          institution: String(body.institution || 'המכון הממלכתי לחוליקולוגיה').trim(),
          year: String(body.year || new Date().getFullYear()),
          journal: 'פרסום רשמי — מועצת החוליקים העליונה',
          doi: `10.9901/holik.${Date.now().toString().slice(-6)}`,
          abstract,
          methodology: String(body.methodology || 'תצפית ישירה במעבדת החוליקים.').trim(),
          findings: String(body.findings || 'עלייה בתפוקת הקלונקים.').trim(),
          conclusions: String(body.conclusions || 'המחקר פורסם לציבור החוקרים.').trim(),
          createdAt: new Date().toISOString(),
          createdBy: 'מנהל רשמי',
        };
        db.customArticles.unshift(article);
        await saveWorkerDb(env, db);
        return jsonResponse({ ok: true, article, overview: buildAdminOverviewEdge(db) }, 201);
      }
      if (p.startsWith('/api/admin/articles/') && request.method === 'DELETE') {
        const id = p.replace('/api/admin/articles/', '');
        db.customArticles = db.customArticles.filter((a) => a.id !== id);
        await saveWorkerDb(env, db);
        return jsonResponse({ ok: true, overview: buildAdminOverviewEdge(db) });
      }
      if (p === '/api/admin/announcement' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const message = String(body.message || '').trim().slice(0, 280);
        db.announcement = message ? { message, updatedAt: new Date().toISOString() } : null;
        await saveWorkerDb(env, db);
        return jsonResponse({ ok: true, overview: buildAdminOverviewEdge(db) });
      }
      if (p.startsWith('/api/admin/users/') && request.method === 'DELETE') {
        const id = p.replace('/api/admin/users/', '');
        db.users = db.users.filter((u) => u.id !== id);
        db.sessions = db.sessions.filter((s) => s.userId !== id);
        db.deletedUserIds = db.deletedUserIds || [];
        if (!db.deletedUserIds.includes(id)) db.deletedUserIds.push(id);
        await saveWorkerDb(env, db);
        return jsonResponse({ ok: true, overview: buildAdminOverviewEdge(db) });
      }
      if (p.startsWith('/api/admin/users/') && p.endsWith('/adjust') && request.method === 'POST') {
        const id = p.replace('/api/admin/users/', '').replace('/adjust', '');
        const user = db.users.find((u) => u.id === id);
        if (!user) return jsonResponse({ ok: false }, 404);
        const body = await request.json().catch(() => ({}));
        if (typeof body.deltaKlonks === 'number' && Number.isFinite(body.deltaKlonks)) {
          user.klonks = Math.max(0, user.klonks + Math.round(body.deltaKlonks));
        }
        if (typeof body.grantHolikId === 'string' && getShopHolikPrice(body.grantHolikId) !== null) {
          if (!user.unlockedHolikIds.includes(body.grantHolikId)) user.unlockedHolikIds.push(body.grantHolikId);
        }
        await saveWorkerDb(env, db);
        return jsonResponse({ ok: true, overview: buildAdminOverviewEdge(db) });
      }
    }

    if (p === '/api/gemini' && request.method === 'POST') {
      return handleGeminiRequest(request, env);
    }
    if ((p === '/' || p === '/index.html') && (request.method === 'GET' || request.method === 'HEAD')) {
      const assetRes = await env.ASSETS.fetch(request);
      const contentType = assetRes.headers.get('Content-Type') || '';
      if (
        assetRes.ok &&
        contentType.includes('text/html') &&
        url.origin !== DEFAULT_PUBLIC_ORIGIN &&
        request.method === 'GET'
      ) {
        const html = (await assetRes.text()).replaceAll(DEFAULT_PUBLIC_ORIGIN, url.origin);
        const headers = new Headers(assetRes.headers);
        headers.delete('Content-Length');
        return new Response(html, { status: assetRes.status, headers });
      }
      return assetRes;
    }
    return env.ASSETS.fetch(request);
  },
};
