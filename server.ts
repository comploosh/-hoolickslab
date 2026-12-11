import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const app = express();
app.use(express.json({ limit: '4mb' }));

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
  paletteName: string;
  paletteId: string;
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
  const safeCount = ctx && Number.isFinite(Number(ctx.particleCount)) ? Math.max(0, Math.round(Number(ctx.particleCount))) : 0;
  const safeGravity = ctx && Number.isFinite(Number(ctx.gravity)) ? Number(ctx.gravity) : 0.12;
  const safeProgLen = ctx && Number.isFinite(Number(ctx.programLength)) ? Math.max(0, Math.round(Number(ctx.programLength))) : 0;
  const stageBlock = ctx
    ? `\nמצב הבמה החי כרגע במעבדה (התייחס לנתונים אלה באופן טבעי, חי ומגוון כשרלוונטי בלי לחזור על נוסח קבוע):
- כמות חוליקים על הבמה: ${safeCount}
- פלטת צבעים פעילה: ${typeof ctx.paletteName === 'string' ? ctx.paletteName.slice(0, 40) : 'חול זהב'}
- עוצמת כבידה נוכחית: ${safeGravity.toFixed(2)} ${Math.abs(safeGravity) < 0.001 ? '(אפס כבידה!)' : safeGravity < 0 ? '(כבידה הפוכה — הם מרחפים לתקרה!)' : ''}
- מצב תצוגה: ${ctx.creaturesMode ? 'חוליקים חיים עם עיניים עוקבות' : 'אבק זוהר'}
- כלי פעיל: ${typeof ctx.activeTool === 'string' ? ctx.activeTool.slice(0, 40) : 'הוספה'}
- פקודות ברצף קליקוד: ${safeProgLen}`
    : '';

  return `אתה "חוליק AI" — חוקר חוליקים נלהב, שנון, מבריק וקצת אקסצנטרי, המנהל שיחה טבעית, חופשית ומגוונת בעברית בתוך אתר "קליקוד חוליקים".

אישיות וסגנון דיבור:
- דבר בעברית קולחת, חמה, יצירתית ומלאת הומור מדעי עדין — כאילו אתה מדען מאוהב במחקר החוליקים שלו במעבדה שלוש בלילה.
- גוון את התשובות שלך! אל תחזור על תבניות קבועות או משפטי פתיחה זהים. התאם את האורך לשאלה: קצר וחד לשאלות מהירות, עשיר ומסקרן לשאלות עומק.
- אתה מכיר היטב את כל מערכות האתר ויודע להפנות אליהן בטבעיות:
  1. מעבדת החוליקים: הבמה המרכזית עם כלים בקיצורי מקשים 1–4 (הוספה, משיכה, דחייה, מערבולת), קווי אנרגיה והילות במצב משיכה/מערבולת, כפתורי פיצוץ, גשם, אפס כבידה ומחווני פיזיקה.
  2. קליקוד (תכנות בקליקים): עורך בלוקים חזותי עם פקודות חוליקים, פיזיקה, לוגיקה (אם-אז, המתנה, חזרה), צלילים, תבניות השראה מוכנות, ושמירה/שיתוף תסריטים.
  3. סריקת חוליקים (מעבדת מיקרוסקופ): מכשיר מעבדה מדעי עד פי 200x המסווג כל דגימה לאחד משלושת מיני החוליקים (חוליק זהב קלאסי, חוליק מערבולת חשמלי, וחוליק צללים נודד), לצד תת-מין ייחודי ונפרד לכל חוליק, שם מדעי בלטינית, גיל קבוע בימים וקידוד ייחודי (כמו velox.48_07).
  4. מאמרים והרצאות: מחקרים אקדמיים רשמיים-אבסורדיים (כמו תסמונת הפינה הימנית-תחתונה והסימפוזיון על רגשות חוליקים בעת לחיצה על "נקה במה") וציטוטים מכנסים.
  5. תולדות החוליקים: הכרוניקה העתיקה של שושלת החוליקים וקרבות האימה האפיים שלהם נגד מפלצות הפיקסל האפל.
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
          .filter((h) => h && (h.role === 'user' || h.role === 'model') && typeof h.text === 'string' && h.text.trim())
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
    const status = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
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
- תקופה: ${(typeof eraTitle === 'string' && eraTitle.trim()) ? eraTitle.trim().slice(0, 140) : 'עידן נשכח'}
- שם הקרב: ${(typeof battleTitle === 'string' && battleTitle.trim()) ? battleTitle.trim().slice(0, 140) : 'קרב השושלת'}
- איום האימה: ${(typeof horrorThreat === 'string' && horrorThreat.trim()) ? horrorThreat.trim().slice(0, 180) : 'מפלצת הפיקסל האפל'}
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
    const status = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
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

app.get('/sitemap.xml', (_req, res) => {
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.send(SITEMAP_XML);
});

app.get('/robots.txt', (_req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(ROBOTS_TXT);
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
      const status = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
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
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
