import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import worker from '../worker.js';
import {
  computeProximityLinks,
  decodeBase64Utf8,
  encodeBase64Utf8,
  evaluateIfCondition,
  formatHolikOptionLabel,
  generateHolikIdentity,
  getHolikSpeciesInfo,
  HOLIK_SPECIES,
  sanitizeClickodeProgram,
  sanitizeSavedScripts,
} from './holikIdentity';
import { getVideoDimensions, normalizeBattleChoreography } from './battleDirector';
import {
  AUTHORIZED_OWNER_EMAIL,
  extractPlainTextFromDoc,
  formatArticleForDocAppend,
  formatDocHeaderText,
  getDocAppendIndex,
  isAuthorizedOwnerEmail,
  parseArticlesFromDocText,
} from './googleDocsParser';
import { getMicroscopeDetailState, MICROSCOPE_DEPTH_STAGES } from './microscopeLod';
import { advanceParticleTrail, getTrailMaxPoints } from './stageTrails';
import {
  bounceParticleOffSegment,
  computeSlingshotVelocity,
  createEmptyLeaderboard,
  createSeededRng,
  EXTRA_4_GAMES,
  formatShareScoreText,
  GAME_CATALOG,
  generatePortalLayout,
  generateSlingshotLayout,
  getDailyChallengeDateKey,
  loadDailyLeaderboard,
  MAIN_15_GAMES,
  recordLeaderboardRun,
  sanitizeLeaderboard,
  TWO_PLAYER_GAMES,
} from './holikGames';
import { ACADEMIC_ARTICLES } from '../data/articles';
import { verifyAdminPassword, verifyTwoAdminPasswords } from './adminVerify';
import {
  consumeStep1Token,
  getSessionSecret,
  issueAdminToken,
  issueStep1Token,
  verifyAdminBearerToken,
} from './serverStore';

test('generateHolikIdentity assigns one of 3 species, unique individual subspecies, Latin name, and fixed ageDays', () => {
  const a = generateHolikIdentity(1, 0.1234);
  const b = generateHolikIdentity(2, 0.1234);
  const c = generateHolikIdentity(3, 0.5678);

  assert.match(a.holikCode, /^[a-z]{4,9}\.\d{2}_\d{2}$/);
  assert.match(c.holikCode, /^[a-z]{4,9}\.\d{2}_\d{2}$/);
  assert.notEqual(a.holikCode, c.holikCode);

  const validSpeciesIds = new Set(HOLIK_SPECIES.map((s) => s.id));
  assert.ok(validSpeciesIds.has(a.speciesId));
  assert.ok(validSpeciesIds.has(b.speciesId));
  assert.ok(validSpeciesIds.has(c.speciesId));

  // Individual subspecies must be distinct for each Holik
  assert.notEqual(a.subspeciesName, b.subspeciesName);
  assert.notEqual(a.subspeciesLatin, b.subspeciesLatin);
  assert.notEqual(b.subspeciesName, c.subspeciesName);
  assert.match(a.subspeciesName, /זן #1/);
  assert.match(b.subspeciesName, /זן #2/);

  assert.ok(Number.isInteger(a.ageDays));
  assert.ok(a.ageDays >= 1 && a.ageDays <= 365);

  const parts = a.scientificName.split(' ');
  assert.equal(parts.length, 2);
});

test('formatHolikOptionLabel produces simple accessible Hebrew label without technical codes', () => {
  assert.equal(formatHolikOptionLabel(1), 'חוליק #1');
  assert.equal(formatHolikOptionLabel(42), 'חוליק #42');
});

test('HOLIK_SPECIES defines exactly 3 distinct species and getHolikSpeciesInfo resolves each accurately', () => {
  assert.equal(HOLIK_SPECIES.length, 3);
  assert.equal(getHolikSpeciesInfo('aurum').id, 'aurum');
  assert.equal(getHolikSpeciesInfo('vortex').id, 'vortex');
  assert.equal(getHolikSpeciesInfo('umbra').id, 'umbra');
  assert.match(getHolikSpeciesInfo('aurum').name, /חוליק זהב/);
  assert.match(getHolikSpeciesInfo('vortex').name, /חוליק מערבולת/);
  assert.match(getHolikSpeciesInfo('umbra').name, /חוליק צללים/);
});

test('computeProximityLinks returns links only for nearby distinct particles within maxDist', () => {
  const particles = [
    { x: 100, y: 100 },
    { x: 120, y: 100 },
    { x: 400, y: 400 },
  ];
  const links = computeProximityLinks(particles, 50, 3);
  assert.equal(links.length, 1);
  assert.equal(links[0].i, 0);
  assert.equal(links[0].j, 1);
  assert.ok(links[0].intensity > 0.5 && links[0].intensity < 1);
});

test('evaluateIfCondition evaluates particle counts, gravity, and eyes state accurately', () => {
  assert.equal(
    evaluateIfCondition('count_gt', 50, { particleCount: 65, gravity: 0.12, creaturesMode: true }),
    true
  );
  assert.equal(
    evaluateIfCondition('count_lt', 50, { particleCount: 65, gravity: 0.12, creaturesMode: true }),
    false
  );
  assert.equal(
    evaluateIfCondition('gravity_zero', undefined, { particleCount: 10, gravity: 0, creaturesMode: false }),
    true
  );
  assert.equal(
    evaluateIfCondition('gravity_neg', undefined, { particleCount: 10, gravity: -0.1, creaturesMode: false }),
    true
  );
});

test('sanitizeClickodeProgram validates and filters blocks safely', () => {
  const parsed = sanitizeClickodeProgram([
    { cmd: 'spawnN', num: 30 },
    { cmd: 'invalidCmd', num: 99 },
    { cmd: 'ifThen', cond: 'count_gt', num: 50, thenCmd: 'burst' },
  ]);
  assert.ok(parsed);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].cmd, 'spawnN');
  assert.equal(parsed[1].cmd, 'ifThen');
  assert.equal(sanitizeClickodeProgram('not-an-array'), null);
});

test('battleDirector returns accurate 16:9 and 9:16 dimensions and normalizes AI choreography', () => {
  assert.deepEqual(getVideoDimensions('16:9'), { width: 800, height: 450 });
  assert.deepEqual(getVideoDimensions('9:16'), { width: 450, height: 800 });

  const normalized = normalizeBattleChoreography({
    title: 'קרב תהום הביט',
    entityType: 'skull',
    holikColor: '#22d3ee',
    enemyColor: 'not-a-hex',
    accentColor: '#f59e0b',
    acts: [
      { caption: 'מערכה 1', intensity: 1.5, formation: 'vortex', enemyAction: 'שאגת אופל' },
    ],
  });
  assert.ok(normalized);
  assert.equal(normalized.entityType, 'skull');
  assert.equal(normalized.holikColor, '#22d3ee');
  assert.equal(normalized.enemyColor, '#e11d48');
  assert.equal(normalized.acts[0].intensity, 1);
  assert.equal(normalizeBattleChoreography({ acts: [] }), null);
});

test('googleDocsParser extracts text, computes safe append index, and round-trips Hebrew articles', () => {
  const header = formatDocHeaderText('ארכיון מאמרי חוליקים');
  const articleBlock = formatArticleForDocAppend(
    {
      title: 'תופעת ההילה המגנטית',
      author: 'ד״ר דן',
      institution: 'מכון החול',
      year: '2026',
      abstract: 'חוליקים מתלכדים תחת משיכה.',
      methodology: 'מדידת 60 פריימים בשנייה.',
      findings: 'נמצא קשר בין קרבה להילה.',
      conclusions: 'מומלץ להפעיל מערבולת מדי פעם.',
    },
    false
  );

  const doc = {
    documentId: 'doc-123456789',
    body: {
      content: [
        { startIndex: 1, endIndex: 10, paragraph: { elements: [{ textRun: { content: header } }] } },
        { startIndex: 10, endIndex: 150, paragraph: { elements: [{ textRun: { content: articleBlock } }] } },
      ],
    },
  };

  assert.equal(getDocAppendIndex(doc), 149);
  assert.equal(getDocAppendIndex(null), 1);

  const plain = extractPlainTextFromDoc(doc);
  const parsed = parseArticlesFromDocText(plain, doc.documentId);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, 'תופעת ההילה המגנטית');
  assert.equal(parsed[0].author, 'ד״ר דן');
  assert.equal(parsed[0].abstract, 'חוליקים מתלכדים תחת משיכה.');

  const freeParsed = parseArticlesFromDocText('מחקר חופשי חדש\nתצפית ישירה על חוליק זהב.', 'doc-free');
  assert.equal(freeParsed.length, 1);
  assert.equal(freeParsed[0].title, 'מחקר חופשי חדש');
});

test('isAuthorizedOwnerEmail grants article write access only to the owner account', () => {
  assert.equal(isAuthorizedOwnerEmail(AUTHORIZED_OWNER_EMAIL), true);
  assert.equal(isAuthorizedOwnerEmail('  COMPLOO.SH@Gmail.com '), true);
  assert.equal(isAuthorizedOwnerEmail('guest@gmail.com'), false);
  assert.equal(isAuthorizedOwnerEmail('comploo.sh@evil.com'), false);
  assert.equal(isAuthorizedOwnerEmail(null), false);
  assert.equal(isAuthorizedOwnerEmail(''), false);
});

test('getMicroscopeDetailState reveals progressive biological layers as zoom increases', () => {
  assert.equal(MICROSCOPE_DEPTH_STAGES.length, 5);

  const macro = getMicroscopeDetailState(20);
  assert.equal(macro.stage, 1);
  assert.equal(macro.membraneAlpha, 0);
  assert.equal(macro.organellesAlpha, 0);
  assert.equal(macro.nucleusAlpha, 0);
  assert.equal(macro.quantumDnaAlpha, 0);

  const membrane = getMicroscopeDetailState(60);
  assert.equal(membrane.stage, 2);
  assert.ok(membrane.membraneAlpha > 0.7);
  assert.equal(membrane.organellesAlpha, 0);

  const organelles = getMicroscopeDetailState(100);
  assert.equal(organelles.stage, 3);
  assert.equal(organelles.membraneAlpha, 1);
  assert.ok(organelles.organellesAlpha > 0.7);
  assert.equal(organelles.nucleusAlpha, 0);

  const nucleus = getMicroscopeDetailState(145);
  assert.equal(nucleus.stage, 4);
  assert.equal(nucleus.organellesAlpha, 1);
  assert.ok(nucleus.nucleusAlpha > 0.7);
  assert.equal(nucleus.quantumDnaAlpha, 0);

  const quantum = getMicroscopeDetailState(195);
  assert.equal(quantum.stage, 5);
  assert.equal(quantum.membraneAlpha, 1);
  assert.equal(quantum.organellesAlpha, 1);
  assert.equal(quantum.nucleusAlpha, 1);
  assert.equal(quantum.quantumDnaAlpha, 1);
});

test('ACADEMIC_ARTICLES includes 3 scholarly articles by Greek philosophers from ~2000 years ago', () => {
  assert.equal(ACADEMIC_ARTICLES.length, 7);
  const ancientGreek = ACADEMIC_ARTICLES.filter((a) => a.year.includes('לפני כ-2,000 שנה'));
  assert.equal(ancientGreek.length, 3);
  for (const art of ancientGreek) {
    assert.ok(art.title.length > 10);
    assert.ok(art.author.length > 4);
    assert.ok(art.abstract.length > 50);
    assert.ok(art.methodology.length > 50);
    assert.ok(art.findings.length > 50);
    assert.ok(art.conclusions.length > 50);
  }
});

test('encodeBase64Utf8 and decodeBase64Utf8 round-trip Hebrew and Clickode JSON cleanly without deprecated APIs', () => {
  const sample = JSON.stringify([{ cmd: 'spawnN', num: 40 }, { cmd: 'swirl', num: 8 }]);
  const encoded = encodeBase64Utf8(sample);
  assert.equal(decodeBase64Utf8(encoded), sample);

  const hebrewSample = 'מעבדת החוליקים — בדיקת תווים בעברית 123!';
  assert.equal(decodeBase64Utf8(encodeBase64Utf8(hebrewSample)), hebrewSample);
  assert.equal(decodeBase64Utf8('%%%invalid-base64%%%'), null);
});

test('sanitizeSavedScripts filters corrupted localStorage entries and keeps valid scripts', () => {
  const cleaned = sanitizeSavedScripts([
    null,
    'bad',
    { id: '', name: 'missing-id', program: [{ cmd: 'spawnN', num: 10 }] },
    { id: 's1', name: 'empty-prog', program: [{ cmd: 'unknownCmd' }] },
    {
      id: 's2',
      name: '  סקריפט תקין  ',
      createdAt: 1700000000000,
      program: [{ cmd: 'spawnN', num: 25 }, { cmd: 'badCmd' }],
    },
  ]);

  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].id, 's2');
  assert.equal(cleaned[0].name, 'סקריפט תקין');
  assert.deepEqual(cleaned[0].program, [{ cmd: 'spawnN', num: 25 }]);
});

test('parseArticlesFromDocText handles CRLF line endings and leading spaces before field prefixes', () => {
  const crlfDoc =
    '=== מאמר ===\r\n  כותרת: בדיקת שורות חלונות\r\n  מחבר: חוקר\r\n  תקציר: תקציר תקין.\r\n\r\n';
  const parsed = parseArticlesFromDocText(crlfDoc, 'doc-crlf-123');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, 'בדיקת שורות חלונות');
  assert.equal(parsed[0].author, 'חוקר');
  assert.equal(parsed[0].abstract, 'תקציר תקין.');
});

test('advanceParticleTrail bounds point history and retracts cleanly when particle stops', () => {
  const maxPts = getTrailMaxPoints(3);
  let trail = advanceParticleTrail(undefined, 10, 10, 0, 5, maxPts);
  for (let step = 1; step <= 12; step++) {
    trail = advanceParticleTrail(trail, 10, 10 + step * 5, 0, 5, maxPts);
  }
  assert.equal(trail.length, maxPts);
  assert.deepEqual(trail[trail.length - 1], { x: 10, y: 70 });

  // Settled particle gradually shrinks trail back to empty (no static residue)
  while (trail.length > 0) {
    trail = advanceParticleTrail(trail, 10, 70, 0, 0.1, maxPts);
  }
  assert.equal(trail.length, 0);
});

test('holikGames leaderboard tracks personal bests, sorts top 5, and sanitizes corrupted storage', () => {
  assert.equal(MAIN_15_GAMES.length, 15);
  assert.equal(EXTRA_4_GAMES.length, 4);
  assert.equal(TWO_PLAYER_GAMES.length, 4);
  assert.equal(GAME_CATALOG.length, 23);
  let board = createEmptyLeaderboard();
  const r1 = recordLeaderboardRun(board, 'catcher', 120, 1, '08.12');
  assert.equal(r1.isNewRecord, true);
  board = r1.next;

  const r2 = recordLeaderboardRun(board, 'catcher', 90, 1, '08.12');
  assert.equal(r2.isNewRecord, false);
  board = r2.next;

  const r3 = recordLeaderboardRun(board, 'catcher', 340, 3, '08.12');
  assert.equal(r3.isNewRecord, true);
  board = r3.next;

  assert.equal(board.catcher.bestScore, 340);
  assert.equal(board.catcher.gamesPlayed, 3);
  assert.equal(board.catcher.topRuns[0].score, 340);
  assert.equal(board.catcher.topRuns[2].score, 90);

  const sanitized = sanitizeLeaderboard({
    portal: { bestScore: -50, topRuns: [{ score: 200, level: 2, date: '08.12' }, 'bad'] },
  });
  assert.equal(sanitized.portal.bestScore, 200);
  assert.equal(sanitized.portal.topRuns.length, 1);
  assert.equal(sanitized.slingshot.bestScore, 0);
});

test('formatShareScoreText and physics helpers compute share copy, barrier reflection, and clamped launch accurately', () => {
  const txt = formatShareScoreText('portal', 1450, 'https://hoolickslab.comploo-sh.workers.dev/');
  assert.match(txt, /שער החוליקים/);
  assert.match(txt, /1,450/);
  assert.match(txt, /https:\/\/hoolickslab\.comploo-sh\.workers\.dev\//);

  // Particle moving straight down hits horizontal barrier
  const hit = bounceParticleOffSegment(100, 196, 0, 5, 7, 50, 200, 150, 200, 1);
  assert.equal(hit.hit, true);
  assert.ok(hit.vy < 0);

  // Slingshot clamps excessive pull distance
  const launch = computeSlingshotVelocity(100, 300, -100, 300, 95, 0.2);
  assert.equal(launch.powerRatio, 1);
  assert.ok(Math.abs(launch.vx - 19) < 0.01);
});

test('Daily Challenge layouts and PRNG produce identical obstacle layouts for the same date and distinct layouts across dates', () => {
  const dateA = getDailyChallengeDateKey(new Date('2026-12-10T12:00:00Z'));
  const dateB = getDailyChallengeDateKey(new Date('2026-12-11T12:00:00Z'));
  assert.equal(dateA, '2026-12-10');
  assert.equal(dateB, '2026-12-11');

  const rng1 = createSeededRng(`${dateA}:catcher:stream`);
  const rng2 = createSeededRng(`${dateA}:catcher:stream`);
  assert.deepEqual(
    [rng1(), rng1(), rng1()],
    [rng2(), rng2(), rng2()]
  );

  const portalA1 = generatePortalLayout(1, 760, 470, dateA);
  const portalA2 = generatePortalLayout(1, 760, 470, dateA);
  const portalB1 = generatePortalLayout(1, 760, 470, dateB);
  assert.deepEqual(portalA1, portalA2);
  assert.notDeepEqual(portalA1.voids, portalB1.voids);
  assert.ok(portalA1.staticWalls.length >= 1);

  const slingA1 = generateSlingshotLayout(2, 760, 470, dateA);
  const slingA2 = generateSlingshotLayout(2, 760, 470, dateA);
  assert.deepEqual(slingA1, slingA2);

  const dailyEmpty = loadDailyLeaderboard(dateA, null);
  assert.equal(dailyEmpty.dateKey, dateA);
  assert.equal(dailyEmpty.entries.portal.bestScore, 0);

  const dailyTxt = formatShareScoreText('portal', 880, 'https://hoolickslab.comploo-sh.workers.dev/', 'daily', dateA);
  assert.match(dailyTxt, /אתגר יומי 2026-12-10/);
});

test('bounceParticleOffSegment handles exact-center contact and loadDailyLeaderboard resets on stale date', () => {
  // Exact-center contact (dist == 0) must still reflect instead of tunneling
  const exactHit = bounceParticleOffSegment(100, 200, 0, 6, 7, 50, 200, 150, 200, 1);
  assert.equal(exactHit.hit, true);
  assert.ok(exactHit.vy < 0);
  assert.ok(Math.abs(exactHit.y - 200) >= 10);

  // Stale date entry in storage should reset cleanly for the new day
  const staleStorage = {
    getItem: () =>
      JSON.stringify({
        dateKey: '2026-12-09',
        entries: {
          portal: { bestScore: 999, gamesPlayed: 4, topRuns: [{ score: 999, level: 3, date: '2026-12-09' }] },
        },
      }),
  };
  const rolledOver = loadDailyLeaderboard('2026-12-11', staleStorage);
  assert.equal(rolledOver.dateKey, '2026-12-11');
  assert.equal(rolledOver.entries.portal.bestScore, 0);
  assert.equal(rolledOver.entries.portal.topRuns.length, 0);
});

test('verifyAdminPassword matches exact password and rejects empty, mismatched, or placeholder secrets', () => {
  assert.equal(verifyAdminPassword('s3cr3t-H0lik!', 's3cr3t-H0lik!'), true);
  assert.equal(verifyAdminPassword('סיסמה-עברית-123', 'סיסמה-עברית-123'), true);
  assert.equal(verifyAdminPassword('s3cr3t-H0lik', 's3cr3t-H0lik!'), false);
  assert.equal(verifyAdminPassword('s3cr3t-H0lik! ', 's3cr3t-H0lik!'), false);
  assert.equal(verifyAdminPassword('wrong', 's3cr3t-H0lik!'), false);
  assert.equal(verifyAdminPassword('', ''), false);
  assert.equal(verifyAdminPassword('MY_ADMIN_PASSWORD', 'MY_ADMIN_PASSWORD'), false);
  assert.equal(verifyAdminPassword(null, 's3cr3t-H0lik!'), false);
  assert.equal(verifyAdminPassword('pass', undefined), false);
});

test('verifyTwoAdminPasswords requires both configured secrets to match in order without short-circuiting', () => {
  assert.equal(verifyTwoAdminPasswords('first-pass', 'second-pass', 'first-pass', 'second-pass'), true);
  assert.equal(verifyTwoAdminPasswords('first-pass', 'wrong', 'first-pass', 'second-pass'), false);
  assert.equal(verifyTwoAdminPasswords('wrong', 'second-pass', 'first-pass', 'second-pass'), false);
  assert.equal(verifyTwoAdminPasswords('second-pass', 'first-pass', 'first-pass', 'second-pass'), false);
  assert.equal(verifyTwoAdminPasswords('first-pass', '', 'first-pass', 'second-pass'), false);
  assert.equal(
    verifyTwoAdminPasswords('first-pass', 'MY_ADMIN_PASSWORD_2', 'first-pass', 'MY_ADMIN_PASSWORD_2'),
    false
  );
  assert.equal(verifyTwoAdminPasswords('first-pass', 'second-pass', 'first-pass', ''), false);
});

test('getSessionSecret reads SESSION_SECRET from env or uses strong CSPRNG runtime secret without hardcoded fallback', () => {
  const prevSecret = process.env.SESSION_SECRET;
  const prevAdmin1 = process.env.ADMIN_PASSWORD;
  const prevAdmin2 = process.env.ADMIN_PASSWORD_2;

  try {
    delete process.env.SESSION_SECRET;
    process.env.ADMIN_PASSWORD = 'admin-pass-example-1';
    process.env.ADMIN_PASSWORD_2 = 'admin-pass-example-2';

    const fallback1 = getSessionSecret();
    const fallback2 = getSessionSecret();
    assert.equal(fallback1, fallback2);
    assert.match(fallback1, /^[0-9a-f]{64}$/);
    assert.notEqual(fallback1, 'holikslab-session-hmac-2026');
    assert.notEqual(fallback1, process.env.ADMIN_PASSWORD);
    assert.notEqual(fallback1, process.env.ADMIN_PASSWORD_2);

    // Placeholder value must also fall back to the random in-memory secret
    process.env.SESSION_SECRET = 'MY_SESSION_SECRET';
    assert.equal(getSessionSecret(), fallback1);

    // Whitespace-only value must also fall back to the random in-memory secret
    process.env.SESSION_SECRET = '   ';
    assert.equal(getSessionSecret(), fallback1);

    // Explicit SESSION_SECRET takes precedence
    process.env.SESSION_SECRET = '  prod-session-hmac-key-999  ';
    assert.equal(getSessionSecret(), 'prod-session-hmac-key-999');

    // Step 1 and admin bearer tokens verify cleanly and reject forged tokens signed with legacy literal
    const step1 = issueStep1Token();
    assert.equal(consumeStep1Token(step1), true);

    const adminTok = issueAdminToken();
    assert.equal(verifyAdminBearerToken(adminTok), true);

    const forgedPayloadB64 = Buffer.from(
      JSON.stringify({ kind: 'admin', n: 'forged', exp: Date.now() + 60_000 }),
      'utf8'
    ).toString('base64url');
    const forgedSig = crypto
      .createHmac('sha256', 'holikslab-session-hmac-2026')
      .update(forgedPayloadB64)
      .digest('base64url');
    assert.equal(verifyAdminBearerToken(`${forgedPayloadB64}.${forgedSig}`), false);
  } finally {
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
    if (prevAdmin1 === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prevAdmin1;
    if (prevAdmin2 === undefined) delete process.env.ADMIN_PASSWORD_2;
    else process.env.ADMIN_PASSWORD_2 = prevAdmin2;
  }
});

test('Cloudflare Worker serves /robots.txt and /sitemap.xml directly without falling back to ASSETS/index.html, and index.html has valid SEO metadata', async () => {
  let assetsCalls = 0;
  const mockEnv = {
    ASSETS: {
      async fetch(req: Request) {
        assetsCalls++;
        const p = new URL(req.url).pathname;
        if (p === '/' || p === '/index.html') {
          const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
          return new Response(html, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
        }
        return new Response('Not Found', { status: 404 });
      },
    },
  };

  // 1. /robots.txt
  const robotsRes = await worker.fetch(
    new Request('https://hoolickslab.comploo-sh.workers.dev/robots.txt'),
    mockEnv
  );
  assert.equal(robotsRes.status, 200);
  assert.equal(robotsRes.headers.get('Content-Type'), 'text/plain; charset=utf-8');
  const robotsBody = await robotsRes.text();
  assert.match(robotsBody, /User-agent:\s*\*/);
  assert.match(robotsBody, /Allow:\s*\//);
  assert.match(robotsBody, /Sitemap:\s*https:\/\/hoolickslab\.comploo-sh\.workers\.dev\/sitemap\.xml/);
  assert.equal(assetsCalls, 0);

  // 2. /sitemap.xml
  const sitemapRes = await worker.fetch(
    new Request('https://hoolickslab.comploo-sh.workers.dev/sitemap.xml'),
    mockEnv
  );
  assert.equal(sitemapRes.status, 200);
  assert.equal(sitemapRes.headers.get('Content-Type'), 'application/xml; charset=utf-8');
  const sitemapBody = await sitemapRes.text();
  assert.match(sitemapBody, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(sitemapBody, /<loc>https:\/\/hoolickslab\.comploo-sh\.workers\.dev\/<\/loc>/);
  assert.equal(assetsCalls, 0);

  // 3. HEAD requests work cleanly without body or ASSETS hit
  const robotsHead = await worker.fetch(
    new Request('https://hoolickslab.comploo-sh.workers.dev/robots.txt', { method: 'HEAD' }),
    mockEnv
  );
  assert.equal(robotsHead.status, 200);
  assert.equal(assetsCalls, 0);

  // 4. Custom domain / alternate origin rewrites canonical & sitemap URL dynamically
  const customRobots = await worker.fetch(new Request('https://holiks.example.com/robots.txt'), mockEnv);
  assert.match(await customRobots.text(), /Sitemap:\s*https:\/\/holiks\.example\.com\/sitemap\.xml/);
  const customHome = await worker.fetch(new Request('https://holiks.example.com/'), mockEnv);
  const customHtml = await customHome.text();
  assert.match(customHtml, /<link rel="canonical" href="https:\/\/holiks\.example\.com\/"/);

  // 5. wrangler.jsonc routes /robots.txt and /sitemap.xml to Worker first
  const wrangler = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'wrangler.jsonc'), 'utf8'));
  assert.ok(Array.isArray(wrangler.assets?.run_worker_first));
  assert.ok(wrangler.assets.run_worker_first.includes('/robots.txt'));
  assert.ok(wrangler.assets.run_worker_first.includes('/sitemap.xml'));

  // 6. index.html includes canonical, robots index/follow, and branded Hebrew title & description
  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.match(indexHtml, /<meta name="robots" content="index, follow"/);
  assert.match(indexHtml, /<link rel="canonical" href="https:\/\/hoolickslab\.comploo-sh\.workers\.dev\/"/);
  assert.match(indexHtml, /<title>.*מעבדת החוליקים.*<\/title>/);
  assert.match(indexHtml, /<meta[\s\S]*name="description"[\s\S]*מעבדת החוליקים/);
});
