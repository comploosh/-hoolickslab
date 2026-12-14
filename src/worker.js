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
};
const memTokens = new Map();
const memStep1 = new Map();
const memAdminTokens = new Map();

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
        };
      }
    } catch {
      // Fallback to memory
    }
  }
  return memDb;
}

async function saveWorkerDb(env, db) {
  memDb.users = db.users;
  memDb.sessions = db.sessions;
  memDb.customArticles = db.customArticles;
  memDb.announcement = db.announcement;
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

const SITEMAP_XML = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://hoolickslab.comploo-sh.workers.dev/</loc>
    <lastmod>2026-12-11</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`;

const ROBOTS_TXT = `User-agent: *
Allow: /

Sitemap: https://hoolickslab.comploo-sh.workers.dev/sitemap.xml
`;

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
      return new Response(request.method === 'HEAD' ? null : SITEMAP_XML, {
        status: 200,
        headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
      });
    }
    if (p === '/robots.txt' && (request.method === 'GET' || request.method === 'HEAD')) {
      return new Response(request.method === 'HEAD' ? null : ROBOTS_TXT, {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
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
      await saveWorkerDb(env, db);
      const userToken = randomHex(24);
      memTokens.set(userToken, { userId: user.id, sessionId: session.id, expiresAt: Date.now() + 7 * 86400_000 });
      return jsonResponse({ ok: true, userToken, sessionId: session.id, user: toPublicUser(user) }, 201);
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
      await saveWorkerDb(env, db);
      const userToken = randomHex(24);
      memTokens.set(userToken, { userId: user.id, sessionId: session.id, expiresAt: Date.now() + 7 * 86400_000 });
      return jsonResponse({ ok: true, userToken, sessionId: session.id, user: toPublicUser(user) });
    }

    if (p === '/api/auth/heartbeat' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const token = extractBearerHeader(request) || (typeof body.token === 'string' ? body.token : '');
      const info = memTokens.get(token);
      if (!info) return jsonResponse({ ok: false }, 401);
      const db = await loadWorkerDb(env);
      const user = db.users.find((u) => u.id === info.userId);
      const session = db.sessions.find((s) => s.id === info.sessionId);
      if (!user) return jsonResponse({ ok: false }, 401);
      if (session) {
        const nowMs = Date.now();
        session.lastSeenAt = new Date(nowMs).toISOString();
        session.isActive = true;
        session.durationSeconds = Math.max(0, Math.round((nowMs - new Date(session.loginAt).getTime()) / 1000));
        await saveWorkerDb(env, db);
      }
      return jsonResponse({ ok: true, user: toPublicUser(user) });
    }

    if (p === '/api/auth/logout' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const token = extractBearerHeader(request) || (typeof body.token === 'string' ? body.token : '');
      const info = memTokens.get(token);
      if (info) {
        memTokens.delete(token);
        const db = await loadWorkerDb(env);
        const session = db.sessions.find((s) => s.id === info.sessionId);
        if (session) {
          const nowMs = Date.now();
          session.lastSeenAt = new Date(nowMs).toISOString();
          session.logoutAt = session.lastSeenAt;
          session.isActive = false;
          session.durationSeconds = Math.max(0, Math.round((nowMs - new Date(session.loginAt).getTime()) / 1000));
          await saveWorkerDb(env, db);
        }
      }
      return jsonResponse({ ok: true });
    }

    if (p === '/api/user/reward' && request.method === 'POST') {
      const token = extractBearerHeader(request);
      const info = memTokens.get(token);
      if (!info) return jsonResponse({ ok: false, message: 'נדרשת התחברות.' }, 401);
      const body = await request.json().catch(() => ({}));
      const level = Math.max(1, Math.floor(Number(body.clearedLevel || 1)));
      const earned = 5 + Math.floor((level - 1) / 3) * 3;
      const db = await loadWorkerDb(env);
      const user = db.users.find((u) => u.id === info.userId);
      if (!user) return jsonResponse({ ok: false }, 401);
      user.klonks = (user.klonks || 0) + earned;
      await saveWorkerDb(env, db);
      return jsonResponse({ ok: true, earned, user: toPublicUser(user) });
    }

    if (p === '/api/user/buy-holik' && request.method === 'POST') {
      const token = extractBearerHeader(request);
      const info = memTokens.get(token);
      if (!info) return jsonResponse({ ok: false, message: 'נדרשת התחברות.' }, 401);
      const body = await request.json().catch(() => ({}));
      const holikId = String(body.holikId || '');
      const price = getShopHolikPrice(holikId);
      if (price === null) return jsonResponse({ ok: false, message: 'חוליק לא נמצא בחנות.' }, 404);
      const db = await loadWorkerDb(env);
      const user = db.users.find((u) => u.id === info.userId);
      if (!user) return jsonResponse({ ok: false }, 401);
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
      return jsonResponse({ ok: true, user: toPublicUser(user) });
    }

    if (p === '/api/user/equip-holik' && request.method === 'POST') {
      const token = extractBearerHeader(request);
      const info = memTokens.get(token);
      if (!info) return jsonResponse({ ok: false, message: 'נדרשת התחברות.' }, 401);
      const body = await request.json().catch(() => ({}));
      const holikId = String(body.holikId || '');
      const db = await loadWorkerDb(env);
      const user = db.users.find((u) => u.id === info.userId);
      if (!user || !user.unlockedHolikIds.includes(holikId)) {
        return jsonResponse({ ok: false, message: 'אין הרשאה.' }, 403);
      }
      user.activeHolikId = holikId;
      await saveWorkerDb(env, db);
      return jsonResponse({ ok: true, user: toPublicUser(user) });
    }

    if (p === '/api/admin-check-step1' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const submitted1 = typeof body.password1 === 'string' ? body.password1 : '';
      const expected1 = typeof env?.ADMIN_PASSWORD === 'string' ? env.ADMIN_PASSWORD : '';
      if (verifyAdminPassword(submitted1, expected1)) {
        const step1Token = randomHex(20);
        memStep1.set(step1Token, Date.now() + 180_000);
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
        step1Valid = Boolean(exp && Date.now() <= exp);
      } else {
        step1Valid = verifyAdminPassword(submitted1, expected1);
      }
      if (!step1Valid || !verifyAdminPassword(submitted2, expected2)) {
        return jsonResponse({ ok: false, error: 'UNAUTHORIZED' }, 401);
      }
      const adminToken = randomHex(24);
      memAdminTokens.set(adminToken, Date.now() + 3600_000);
      return jsonResponse({ ok: true, adminToken }, 200);
    }

    if (p.startsWith('/api/admin/')) {
      const token = extractBearerHeader(request);
      const exp = memAdminTokens.get(token);
      if (!exp || Date.now() > exp) {
        return jsonResponse({ ok: false, message: 'נדרשת גישת מנהל.' }, 401);
      }
      const db = await loadWorkerDb(env);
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
    return env.ASSETS.fetch(request);
  },
};
