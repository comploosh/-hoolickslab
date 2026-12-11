const GEMINI_MODEL = 'gemini-4-hydrogen';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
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
  3. סריקת חוליקים (מעבדת מיקרוסקופ): מכשיר מעבדה מדעי עד פי 200x המסווג כל דגימה לאחד משלושת מיני החוליקים (חוליק זהב קלאסי, חוליק מערבולת חשמלי, וחוליק צללים נודד).
  4. מאמרים והרצאות: מחקרים אקדמיים רשמיים-אבסורדיים וציטוטים מכנסים.
  5. תולדות החוליקים: הכרוניקה העתיקה של שושלת החוליקים וקרבות האימה האפיים שלהם נגד מפלצות הפיקסל האפל.
  6. משחקי חוליק: מיני-משחקי פיזיקה (שער החוליקים, לוכד החוליקים, קלע החוליק) כולל אתגר יומי מבוסס תאריך.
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

    // Generic Gemini content request passthrough (server-authenticated)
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/sitemap.xml' && (request.method === 'GET' || request.method === 'HEAD')) {
      return new Response(request.method === 'HEAD' ? null : SITEMAP_XML, {
        status: 200,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
      });
    }
    if (url.pathname === '/robots.txt' && (request.method === 'GET' || request.method === 'HEAD')) {
      return new Response(request.method === 'HEAD' ? null : ROBOTS_TXT, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
      });
    }
    if (url.pathname === '/api/gemini' && request.method === 'POST') {
      return handleGeminiRequest(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
