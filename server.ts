import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { verifyAdminPassword } from './src/utils/adminVerify.ts';
import {
  adminAdjustUser,
  adminCreateArticle,
  adminDeleteArticle,
  adminDeleteUser,
  adminSetAnnouncement,
  awardStageRewardToUser,
  buildAdminOverview,
  buyHolikForUser,
  consumeStep1Token,
  equipHolikForUser,
  flushStoreToDiskSync,
  getPublicLabContent,
  getStoreHealthSnapshot,
  heartbeatUserSession,
  issueAdminToken,
  issueStep1Token,
  loginSiteUser,
  logoutUserSession,
  registerSiteUser,
  verifyAdminBearerToken,
} from './src/utils/serverStore.ts';
import type { HolikGameId } from './src/types/holik.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const IS_TSX_DEV =
  process.env.npm_lifecycle_event === 'dev' ||
  process.execArgv.some((arg) => arg.includes('tsx')) ||
  (typeof process.env._ === 'string' && process.env._.includes('tsx'));
const HAS_PROD_BUILD = fs.existsSync(path.resolve(__dirname, 'dist', 'index.html'));
const IS_PROD =
  process.env.NODE_ENV === 'production' ||
  process.env.npm_lifecycle_event === 'start' ||
  (!IS_TSX_DEV && HAS_PROD_BUILD);
const PORT = IS_PROD ? Number(process.env.PORT) || 3000 : 3000;
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Global security headers & strict no-store for authenticated API routes
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (
    req.path.startsWith('/api/auth/') ||
    req.path.startsWith('/api/user/') ||
    req.path.startsWith('/api/admin')
  ) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});

function createRateLimiter(maxRequests: number, windowMs: number, message: string) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  let lastPrune = Date.now();
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    if (now - lastPrune > windowMs) {
      lastPrune = now;
      for (const [k, v] of buckets) {
        if (now >= v.resetAt) buckets.delete(k);
      }
    }
    const clientKey = `${req.ip || 'unknown'}:${req.path}`;
    let entry = buckets.get(clientKey);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 1, resetAt: now + windowMs };
      buckets.set(clientKey, entry);
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      res.status(429).json({ ok: false, error: 'RATE_LIMITED', message });
      return;
    }
    next();
  };
}

const authRateLimit = createRateLimiter(35, 60_000, 'יותר מדי ניסיונות התחברות. המתינו כדקה ונסו שוב.');
const rewardRateLimit = createRateLimiter(60, 60_000, 'קצב עדכון הפרסים מהיר מדי — המתינו רגע.');
const adminRateLimit = createRateLimiter(25, 60_000, 'יותר מדי ניסיונות אימות מנהל.');

function extractBearer(req: express.Request): string | undefined {
  const auth = req.headers.authorization;
  if (typeof auth !== 'string') return undefined;
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : undefined;
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface StageContext {
  particleCount: number;
  activeHolikName?: string;
  gravity: number;
  size: number;
  bounce: number;
  creaturesMode: boolean;
  activeTool: string;
  programLength: number;
}

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

function buildHolikSystemInstruction(ctx?: StageContext): string {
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
- אתה מכיר היטב את כל מערכות האתר:
  1. מעבדת החוליקים: הבמה המרכזית עם החוליקים האישיים מתיבת החוליקים (50 חוליקים חינמיים ועוד 200 חוליקים נדירים לקנייה בקלונקים בחנות החוליקים!).
  2. קליקוד (תכנות בקליקים): עורך בלוקים חזותי.
  3. סריקת חוליקים (מעבדת מיקרוסקופ): סריקה עד 200x.
  4. משחקי חוליק: 19 משחקים (15 משחקים מרכזיים + 4 בעוד משחקים), כולל "מיינקראפט חוליקים", שמעניקים קלונקים על כל מעבר שלב!
  5. מאמרים והרצאות ותולדות החוליקים.
${stageBlock}`;
}

async function handleAiChat(req: express.Request, res: express.Response) {
  try {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error: 'MISSING_API_KEY',
        message: 'לא הוגדר מפתח GEMINI_API_KEY בשרת. יש להגדיר אותו בחלונית Settings > Secrets.',
      });
      return;
    }

    const { message, history, stageContext } = (req.body ?? {}) as {
      message?: string;
      history?: ChatTurn[];
      stageContext?: StageContext;
    };

    if (!message || typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ error: 'INVALID_INPUT', message: 'נא להזין הודעה.' });
      return;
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

    const contents = [
      ...sanitizedHistory,
      { role: 'user' as const, parts: [{ text: cleanMessage }] },
    ];

    let response = null;
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            systemInstruction: buildHolikSystemInstruction(stageContext),
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        break;
      } catch (err: unknown) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE');
        if (!isTransient || attempt === 2) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      }
    }
    if (!response && lastErr) {
      throw lastErr;
    }

    const reply = response?.text?.trim();
    if (!reply) {
      res.status(502).json({
        error: 'EMPTY_RESPONSE',
        message: 'המודל לא החזיר תשובה. נסה לשאול שוב.',
      });
      return;
    }

    res.json({ reply });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const status =
      msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
        ? 429
        : msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')
          ? 403
          : 500;

    res.status(status).json({
      error: status === 429 ? 'QUOTA_EXCEEDED' : status === 403 ? 'PERMISSION_DENIED' : 'GEMINI_ERROR',
      message:
        status === 429
          ? 'מכסת הבקשות למודל הגיעה לגבול זמני. נסה שוב בעוד מספר שניות.'
          : status === 403
            ? 'בעיית הרשאה במפתח ה-API. בדוק את GEMINI_API_KEY ב-Settings > Secrets.'
            : `שגיאה בתקשורת עם Gemini: ${msg}`,
    });
  }
}

async function handleBattleDirector(req: express.Request, res: express.Response) {
  try {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error: 'MISSING_API_KEY',
        message: 'לא הוגדר מפתח GEMINI_API_KEY בשרת. יש להגדיר אותו בחלונית Settings > Secrets.',
      });
      return;
    }

    const { eraTitle, battleTitle, horrorThreat, prompt, aspectRatio } = (req.body ?? {}) as {
      eraTitle?: string;
      battleTitle?: string;
      horrorThreat?: string;
      prompt?: string;
      aspectRatio?: '16:9' | '9:16';
    };

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'INVALID_INPUT', message: 'חסר תיאור סצנה ליצירת הסרטון.' });
      return;
    }

    const ratio: '16:9' | '9:16' = aspectRatio === '9:16' ? '9:16' : '16:9';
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

    let response = null;
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: directorPrompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                entityType: {
                  type: Type.STRING,
                  enum: ['leviathan', 'skull', 'titan', 'worm'],
                },
                holikColor: { type: Type.STRING },
                enemyColor: { type: Type.STRING },
                accentColor: { type: Type.STRING },
                acts: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      caption: { type: Type.STRING },
                      intensity: { type: Type.NUMBER },
                      formation: {
                        type: Type.STRING,
                        enum: ['circle', 'swarm', 'vortex', 'charge'],
                      },
                      enemyAction: { type: Type.STRING },
                    },
                    required: ['caption', 'intensity', 'formation', 'enemyAction'],
                  },
                },
              },
              required: ['title', 'entityType', 'holikColor', 'enemyColor', 'accentColor', 'acts'],
            },
          },
        });
        break;
      } catch (err: unknown) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE');
        if (!isTransient || attempt === 2) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      }
    }
    if (!response && lastErr) {
      throw lastErr;
    }

    const rawText = response?.text?.trim();
    if (!rawText) {
      res.status(502).json({
        error: 'EMPTY_RESPONSE',
        message: 'מודל הבמאי לא החזיר תסריט קרב. נסה שוב.',
      });
      return;
    }

    let choreography: unknown;
    try {
      choreography = JSON.parse(rawText);
    } catch {
      res.status(502).json({
        error: 'INVALID_JSON',
        message: 'תסריט הקרב שהוחזר אינו תקין. נסה שוב.',
      });
      return;
    }

    res.json({ choreography, aspectRatio: ratio });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const status =
      msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
        ? 429
        : msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')
          ? 403
          : 500;

    res.status(status).json({
      error: status === 429 ? 'QUOTA_EXCEEDED' : status === 403 ? 'PERMISSION_DENIED' : 'DIRECTOR_ERROR',
      message:
        status === 429
          ? 'מכסת הבקשות החינמית הגיעה לגבול זמני. נסה שוב בעוד מספר שניות.'
          : status === 403
            ? 'בעיית הרשאה במפתח ה-API. בדוק את GEMINI_API_KEY ב-Settings > Secrets.'
            : `שגיאה בתכנון סרטון הקרב: ${msg}`,
    });
  }
}

const DEFAULT_PUBLIC_ORIGIN = 'https://hoolickslab.comploo-sh.workers.dev';

function resolveRequestOrigin(req: express.Request): string {
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto =
    (typeof protoHeader === 'string' ? protoHeader.split(',')[0].trim() : '') ||
    req.protocol ||
    'https';
  const hostHeader = req.headers['x-forwarded-host'];
  const host =
    (typeof hostHeader === 'string' ? hostHeader.split(',')[0].trim() : '') ||
    req.get('host');
  if (host) {
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  const appUrl = typeof process.env.APP_URL === 'string' ? process.env.APP_URL.trim() : '';
  if (appUrl && appUrl !== 'MY_APP_URL') {
    return appUrl.replace(/\/+$/, '');
  }
  return DEFAULT_PUBLIC_ORIGIN;
}

function buildServerSitemapXml(origin: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${origin}/</loc>
    <lastmod>2026-12-16</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`;
}

function buildServerRobotsTxt(origin: string): string {
  return `User-agent: *
Allow: /

Sitemap: ${origin}/sitemap.xml
`;
}

app.get('/sitemap.xml', (req, res) => {
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(buildServerSitemapXml(resolveRequestOrigin(req)));
});

app.get('/robots.txt', (req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(buildServerRobotsTxt(resolveRequestOrigin(req)));
});

function extractUserSeal(req: express.Request): string | undefined {
  const h = req.headers['x-holik-user-seal'];
  if (typeof h === 'string' && h.trim()) return h.trim();
  if (req.body && typeof req.body.userSeal === 'string' && req.body.userSeal.trim()) {
    return req.body.userSeal.trim();
  }
  return undefined;
}

// Fast server health & store metrics probe
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    uptimeSec: Math.round(process.uptime()),
    store: getStoreHealthSnapshot(),
  });
});

// Site Auth (Username + Password only)
app.post('/api/auth/register', authRateLimit, (req, res) => {
  const { username, password } = (req.body ?? {}) as { username?: unknown; password?: unknown };
  const result = registerSiteUser(username, password);
  if (!result.ok) {
    res.status(result.status).json({ ok: false, message: result.message });
    return;
  }
  res.status(201).json({
    ok: true,
    userToken: result.userToken,
    userSeal: result.userSeal,
    sessionId: result.sessionId,
    user: result.user,
  });
});

app.post('/api/auth/login', authRateLimit, (req, res) => {
  const { username, password } = (req.body ?? {}) as { username?: unknown; password?: unknown };
  const result = loginSiteUser(username, password);
  if (!result.ok) {
    res.status(result.status).json({ ok: false, message: result.message });
    return;
  }
  res.status(200).json({
    ok: true,
    userToken: result.userToken,
    userSeal: result.userSeal,
    sessionId: result.sessionId,
    user: result.user,
  });
});

app.post('/api/auth/heartbeat', (req, res) => {
  const token = extractBearer(req) || (req.body && typeof req.body.token === 'string' ? req.body.token : undefined);
  if (!token) {
    res.status(401).json({ ok: false, reason: 'INVALID_TOKEN' });
    return;
  }
  const result = heartbeatUserSession(token, extractUserSeal(req));
  if (!result.ok) {
    res.status(401).json({ ok: false, reason: result.reason ?? 'INVALID_TOKEN' });
    return;
  }
  res.json(result);
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractBearer(req) || (req.body && typeof req.body.token === 'string' ? req.body.token : undefined);
  if (token) {
    logoutUserSession(token);
  }
  res.json({ ok: true });
});

// User Klonks Economy & Chest/Shop actions
app.post('/api/user/reward', rewardRateLimit, (req, res) => {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ ok: false, reason: 'INVALID_TOKEN', message: 'נדרשת התחברות.' });
    return;
  }
  const { gameId, clearedLevel } = (req.body ?? {}) as { gameId?: HolikGameId; clearedLevel?: number };
  const result = awardStageRewardToUser(
    token,
    typeof gameId === 'string' ? (gameId as HolikGameId) : 'portal',
    Number(clearedLevel || 1),
    extractUserSeal(req)
  );
  if (!result.ok) {
    res.status(result.status).json({
      ok: false,
      ...(result.status === 401 ? { reason: 'INVALID_TOKEN' } : {}),
      message: result.message,
    });
    return;
  }
  res.json(result);
});

app.post('/api/user/buy-holik', (req, res) => {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ ok: false, reason: 'INVALID_TOKEN', message: 'נדרשת התחברות.' });
    return;
  }
  const { holikId } = (req.body ?? {}) as { holikId?: string };
  const result = buyHolikForUser(token, typeof holikId === 'string' ? holikId : '', extractUserSeal(req));
  if (!result.ok) {
    res.status(result.status).json({
      ok: false,
      ...(result.status === 401 ? { reason: 'INVALID_TOKEN' } : {}),
      message: result.message,
    });
    return;
  }
  res.json(result);
});

app.post('/api/user/equip-holik', (req, res) => {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ ok: false, reason: 'INVALID_TOKEN', message: 'נדרשת התחברות.' });
    return;
  }
  const { holikId } = (req.body ?? {}) as { holikId?: string };
  const result = equipHolikForUser(token, typeof holikId === 'string' ? holikId : '', extractUserSeal(req));
  if (!result.ok) {
    res.status(result.status).json({
      ok: false,
      ...(result.status === 401 ? { reason: 'INVALID_TOKEN' } : {}),
      message: result.message,
    });
    return;
  }
  res.json(result);
});

app.get('/api/public-content', (_req, res) => {
  res.json(getPublicLabContent());
});

// Admin Two-Step Verification
// Step 1: called from Holik AI chat without exposing secrets or emitting 401 on regular messages
app.post('/api/admin-check-step1', adminRateLimit, (req, res) => {
  const submitted1 = req.body && typeof req.body.password1 === 'string' ? req.body.password1 : '';
  const expected1 = process.env.ADMIN_PASSWORD ?? '';
  if (verifyAdminPassword(submitted1, expected1)) {
    const step1Token = issueStep1Token();
    res.status(200).json({ matched: true, step1Token });
    return;
  }
  res.status(200).json({ matched: false });
});

// Step 2: verifies step1Token (or password1) AND ADMIN_PASSWORD_2 -> returns 200 + adminToken, or 401
app.post('/api/admin-verify', adminRateLimit, (req, res) => {
  const body = (req.body ?? {}) as {
    step1Token?: unknown;
    password1?: unknown;
    password2?: unknown;
  };
  const step1Token = typeof body.step1Token === 'string' ? body.step1Token : '';
  const submitted1 = typeof body.password1 === 'string' ? body.password1 : '';
  const submitted2 = typeof body.password2 === 'string' ? body.password2 : '';

  const expected1 = process.env.ADMIN_PASSWORD ?? '';
  const expected2 = process.env.ADMIN_PASSWORD_2 ?? '';

  const step1Valid = step1Token ? consumeStep1Token(step1Token) : verifyAdminPassword(submitted1, expected1);
  const step2Valid = verifyAdminPassword(submitted2, expected2);

  if (!step1Valid || !step2Valid) {
    res.status(401).json({
      ok: false,
      error: 'UNAUTHORIZED',
      message: 'אימות המנהל נכשל.',
    });
    return;
  }

  const adminToken = issueAdminToken();
  res.status(200).json({ ok: true, adminToken });
});

// Authenticated Official Admin Routes

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const token = extractBearer(req);
  if (!verifyAdminBearerToken(token)) {
    res.status(401).json({ ok: false, message: 'נדרשת גישת מנהל מאומתת.' });
    return;
  }
  next();
}

app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  res.json(buildAdminOverview());
});

app.post('/api/admin/users/:id/adjust', requireAdmin, (req, res) => {
  const result = adminAdjustUser(req.params.id, req.body ?? {});
  if (!result.ok) {
    res.status(result.status).json({ ok: false, message: result.message });
    return;
  }
  res.json(result);
});

app.delete('/api/admin/users/:id', requireAdmin, (req, res) => {
  const result = adminDeleteUser(req.params.id);
  if (!result.ok) {
    res.status(result.status).json({ ok: false, message: result.message });
    return;
  }
  res.json(result);
});

app.post('/api/admin/articles', requireAdmin, (req, res) => {
  const result = adminCreateArticle(req.body ?? {});
  if (!result.ok) {
    res.status(result.status).json({ ok: false, message: result.message });
    return;
  }
  res.status(201).json(result);
});

app.delete('/api/admin/articles/:id', requireAdmin, (req, res) => {
  const result = adminDeleteArticle(req.params.id);
  res.json(result);
});

app.post('/api/admin/announcement', requireAdmin, (req, res) => {
  const msg = req.body && typeof req.body.message === 'string' ? req.body.message : '';
  res.json(adminSetAnnouncement(msg));
});

app.post('/api/ai/chat', handleAiChat);
app.post('/api/history/battle-director', handleBattleDirector);
app.post('/api/gemini', async (req, res) => {
  const body = (req.body ?? {}) as { action?: string; message?: string; contents?: unknown };
  if (body.action === 'battle-director') {
    await handleBattleDirector(req, res);
    return;
  }
  if (body.action === 'chat' || typeof body.message === 'string') {
    await handleAiChat(req, res);
    return;
  }
  if (Array.isArray(body.contents) && body.contents.length > 0) {
    try {
      const ai = getAiClient();
      if (!ai) {
        res.status(500).json({
          error: 'MISSING_API_KEY',
          message: 'לא הוגדר מפתח GEMINI_API_KEY בשרת. יש להגדיר אותו בחלונית Settings > Secrets.',
        });
        return;
      }
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: body.contents.slice(-20),
      });
      res.json({ text: response.text ?? '' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const status =
        msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
          ? 429
          : msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')
            ? 403
            : 500;
      res.status(status).json({
        error: status === 429 ? 'QUOTA_EXCEEDED' : status === 403 ? 'PERMISSION_DENIED' : 'GEMINI_ERROR',
        message:
          status === 429
            ? 'מכסת הבקשות למודל הגיעה לגבול זמני. נסה שוב בעוד מספר שניות.'
            : status === 403
              ? 'בעיית הרשאה במפתח ה-API בשרת.'
              : 'שגיאה בתקשורת עם Gemini API.',
      });
    }
    return;
  }
  res.status(400).json({ error: 'INVALID_INPUT', message: 'חסרה פעולה או תוכן תקין לבקשה.' });
});

app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({ error: 'INVALID_JSON', message: 'מבנה הבקשה אינו JSON תקין.' });
    return;
  }
  next(err);
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexFile = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'הנתיב המבוקש לא נמצא.' });
        return;
      }
      res.sendFile(indexFile, (err) => {
        if (err && !res.headersSent) {
          res.status(404).send('Build not found');
        }
      });
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = () => {
    flushStoreToDiskSync();
    server.close(() => process.exit(0));
  };
  process.once('SIGTERM', gracefulShutdown);
  process.once('SIGINT', gracefulShutdown);
  process.on('beforeExit', () => flushStoreToDiskSync());
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
