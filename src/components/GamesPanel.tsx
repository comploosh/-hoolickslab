import React, { useCallback, useEffect, useRef, useState } from 'react';
import { playTone } from '../utils/audio';
import {
  bounceParticleOffSegment,
  computeSlingshotVelocity,
  DEFAULT_SITE_URL,
  formatShareScoreText,
  GAME_CATALOG,
  getGameMeta,
  type HolikGameId,
  type HolikGamesLeaderboard,
  loadLeaderboard,
  recordLeaderboardRun,
  saveLeaderboard,
} from '../utils/holikGames';

type GamePhase = 'MENU' | 'PLAYING' | 'GAME_OVER';

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  alpha: number;
  decay: number;
}

interface FloatingNotice {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  alpha: number;
}

interface PortalHolik {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  trail: { x: number; y: number }[];
  bounces: number;
}

interface PortalBarrier {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface PortalVoid {
  x: number;
  y: number;
  r: number;
  phase: number;
}

interface CatcherDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  kind: 'gold' | 'cyan' | 'rainbow' | 'void';
  color: string;
  wobblePhase: number;
  trail: { x: number; y: number }[];
}

interface SlingshotTarget {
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

interface SlingshotProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  trail: { x: number; y: number }[];
  bounces: number;
  idleFrames: number;
}

interface HudSnapshot {
  score: number;
  level: number;
  combo: number;
  lives: number;
  timeLeft: number;
  shots: number;
  portalProgress: number;
  portalQuota: number;
  magnetActive: boolean;
}

const INITIAL_HUD: HudSnapshot = {
  score: 0,
  level: 1,
  combo: 1,
  lives: 5,
  timeLeft: 50,
  shots: 8,
  portalProgress: 0,
  portalQuota: 10,
  magnetActive: false,
};

function drawLivingHolik(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  vx: number,
  vy: number,
  isEnemy = false
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  if (isEnemy) {
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.4, y - r * 0.4);
    ctx.lineTo(x + r * 0.4, y + r * 0.4);
    ctx.moveTo(x + r * 0.4, y - r * 0.4);
    ctx.lineTo(x - r * 0.4, y + r * 0.4);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const eyeOffX = r * 0.34;
  const eyeOffY = -r * 0.12;
  const eyeR = Math.max(1.4, r * 0.21);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x - eyeOffX, y + eyeOffY, eyeR, 0, Math.PI * 2);
  ctx.arc(x + eyeOffX, y + eyeOffY, eyeR, 0, Math.PI * 2);
  ctx.fill();

  const angle = Math.atan2(vy, vx);
  const px = Math.cos(angle) * (eyeR * 0.35);
  const py = Math.sin(angle) * (eyeR * 0.35);
  ctx.fillStyle = '#090d1b';
  ctx.beginPath();
  ctx.arc(x - eyeOffX + px, y + eyeOffY + py, eyeR * 0.56, 0, Math.PI * 2);
  ctx.arc(x + eyeOffX + px, y + eyeOffY + py, eyeR * 0.56, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export const GamesPanel: React.FC = () => {
  const [selectedGame, setSelectedGame] = useState<HolikGameId>('portal');
  const [phase, setPhase] = useState<GamePhase>('MENU');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [leaderboard, setLeaderboard] = useState<HolikGamesLeaderboard>(() => loadLeaderboard());
  const [lastRunResult, setLastRunResult] = useState<{
    score: number;
    level: number;
    isNewRecord: boolean;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageSizeRef = useRef({ width: 760, height: 470 });
  const phaseRef = useRef<GamePhase>('MENU');
  const selectedGameRef = useRef<HolikGameId>('portal');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Mutable engine refs reset cleanly at each game start
  const engineRef = useRef({
    score: 0,
    level: 1,
    combo: 1,
    lives: 5,
    timeLeft: 50,
    shots: 8,
    magnetTimer: 0,
    sparks: [] as SparkParticle[],
    notices: [] as FloatingNotice[],
    shakeFrames: 0,
    // Portal state
    portalHoliks: [] as PortalHolik[],
    barriers: [] as PortalBarrier[],
    voids: [] as PortalVoid[],
    portalX: 620,
    portalY: 360,
    portalR: 30,
    portalProgress: 0,
    portalQuota: 10,
    spawnTimer: 0,
    dragStart: null as { x: number; y: number } | null,
    dragCurr: null as { x: number; y: number } | null,
    // Catcher state
    basketX: 380,
    basketTargetX: 380,
    basketWidth: 96,
    drops: [] as CatcherDrop[],
    dropTimer: 0,
    keysDown: { left: false, right: false },
    // Slingshot state
    slingAnchorX: 130,
    slingAnchorY: 340,
    slingPulling: false,
    slingPullX: 130,
    slingPullY: 340,
    projectile: null as SlingshotProjectile | null,
    targets: [] as SlingshotTarget[],
    slingshotBumper: { x1: 370, y1: 180, x2: 370, y2: 310 },
  });

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    selectedGameRef.current = selectedGame;
  }, [selectedGame]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
    }, 2800);
  }, []);

  const spawnSparks = useCallback((x: number, y: number, color: string, count = 14) => {
    const sparks = engineRef.current.sparks;
    for (let i = 0; i < count; i++) {
      if (sparks.length >= 260) sparks.shift();
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 1.6 + Math.random() * 4.4;
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        r: 2 + Math.random() * 2.6,
        color,
        alpha: 1,
        decay: 0.024 + Math.random() * 0.02,
      });
    }
  }, []);

  const pushNotice = useCallback((x: number, y: number, text: string, color: string) => {
    const notices = engineRef.current.notices;
    if (notices.length >= 24) notices.shift();
    notices.push({ x, y, vy: -1.1, text, color, alpha: 1 });
  }, []);

  const setupSlingshotStage = useCallback((lvl: number, width: number, height: number) => {
    const eng = engineRef.current;
    eng.slingAnchorX = Math.max(85, Math.min(150, width * 0.17));
    eng.slingAnchorY = Math.max(210, height * 0.72);
    eng.slingPullX = eng.slingAnchorX;
    eng.slingPullY = eng.slingAnchorY;
    eng.slingPulling = false;
    eng.projectile = null;

    const targetCount = Math.min(10, 4 + lvl);
    const nextTargets: SlingshotTarget[] = [];
    const minX = Math.max(width * 0.48, 280);
    const maxX = Math.max(minX + 80, width - 56);
    const minY = 72;
    const maxY = Math.max(minY + 120, height - 88);

    for (let i = 0; i < targetCount; i++) {
      const colRatio = targetCount > 1 ? i / (targetCount - 1) : 0.5;
      const x = minX + colRatio * (maxX - minX) + (Math.random() - 0.5) * 28;
      const baseY = minY + ((i * 73) % Math.max(60, maxY - minY));
      const isBonus = i === targetCount - 1 && lvl >= 1;
      const isCyan = !isBonus && lvl >= 2 && i % 2 === 1;
      nextTargets.push({
        x: Math.max(minX, Math.min(maxX, x)),
        y: baseY,
        baseY,
        r: isBonus ? 17 : isCyan ? 20 : 18,
        hp: isCyan ? 2 : 1,
        maxHp: isCyan ? 2 : 1,
        kind: isBonus ? 'bonus' : isCyan ? 'cyan' : 'amber',
        moveAmp: lvl >= 2 ? Math.min(48, 12 + lvl * 6) : 0,
        moveSpeed: 0.025 + (i % 3) * 0.008,
        phase: i * 1.1,
      });
    }
    eng.targets = nextTargets;

    const bx = width * 0.42;
    const topY = Math.max(95, height * 0.34);
    const botY = Math.min(height - 70, topY + 90 + Math.min(60, lvl * 12));
    eng.slingshotBumper = { x1: bx, y1: topY, x2: bx, y2: botY };
  }, []);

  const setupPortalLevel = useCallback((lvl: number, width: number, height: number) => {
    const eng = engineRef.current;
    eng.portalX = Math.max(width * 0.72, width - 110);
    eng.portalY = Math.max(100, Math.min(height - 90, height * (0.35 + ((lvl % 3) * 0.2))));
    eng.portalR = Math.max(24, 32 - lvl);
    eng.portalProgress = 0;
    eng.portalQuota = 8 + lvl * 3;
    const voidCount = Math.min(5, lvl);
    const voids: PortalVoid[] = [];
    for (let i = 0; i < voidCount; i++) {
      voids.push({
        x: width * (0.34 + (i / Math.max(1, voidCount)) * 0.34),
        y: Math.max(115, Math.min(height - 95, height * (0.28 + ((i * 0.27) % 0.52)))),
        r: 20 + Math.min(8, lvl * 1.5),
        phase: i * 1.6,
      });
    }
    eng.voids = voids;
  }, []);

  const finishGame = useCallback(
    (finalScore: number, finalLevel: number) => {
      if (phaseRef.current !== 'PLAYING') return;
      phaseRef.current = 'GAME_OVER';
      setPhase('GAME_OVER');

      const gameId = selectedGameRef.current;
      const { next, isNewRecord } = recordLeaderboardRun(
        leaderboard,
        gameId,
        finalScore,
        finalLevel
      );
      setLeaderboard(next);
      saveLeaderboard(next);
      setLastRunResult({ score: Math.floor(finalScore), level: finalLevel, isNewRecord });
      playTone(isNewRecord ? 740 : 340, 0.22, isNewRecord ? 'triangle' : 'sine', 0.08);
    },
    [leaderboard]
  );

  const startGame = useCallback(
    (overrideGame?: HolikGameId) => {
      const gameId = overrideGame ?? selectedGame;
      if (overrideGame) {
        setSelectedGame(overrideGame);
        selectedGameRef.current = overrideGame;
      }
      const { width, height } = stageSizeRef.current;
      const eng = engineRef.current;

      eng.score = 0;
      eng.level = 1;
      eng.combo = 1;
      eng.lives = 5;
      eng.timeLeft = 50;
      eng.shots = 8;
      eng.magnetTimer = 0;
      eng.sparks = [];
      eng.notices = [];
      eng.shakeFrames = 0;
      eng.portalHoliks = [];
      eng.barriers = [];
      eng.dragStart = null;
      eng.dragCurr = null;
      eng.drops = [];
      eng.dropTimer = gameId === 'catcher' ? 780 : 0;
      eng.basketX = width / 2;
      eng.basketTargetX = width / 2;

      if (gameId === 'portal') {
        setupPortalLevel(1, width, height);
        // Helpful starter barrier so player immediately sees how deflection works
        eng.barriers = [
          {
            x1: width * 0.2,
            y1: height * 0.56,
            x2: width * 0.42,
            y2: height * 0.68,
          },
        ];
      } else if (gameId === 'slingshot') {
        setupSlingshotStage(1, width, height);
      }

      setHud({
        score: 0,
        level: 1,
        combo: 1,
        lives: 5,
        timeLeft: 50,
        shots: 8,
        portalProgress: 0,
        portalQuota: eng.portalQuota,
        magnetActive: false,
      });
      setLastRunResult(null);
      phaseRef.current = 'PLAYING';
      setPhase('PLAYING');
      playTone(580, 0.1, 'triangle', 0.07);
    },
    [selectedGame, setupPortalLevel, setupSlingshotStage]
  );

  // Sync canvas dimensions cleanly with container
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canvas.parentElement) return;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(300, Math.floor(rect.width));
      const h = Math.max(360, Math.floor(rect.height));
      stageSizeRef.current = { width: w, height: h };
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      engineRef.current.basketX = Math.max(50, Math.min(w - 50, engineRef.current.basketX));
      engineRef.current.basketTargetX = Math.max(
        50,
        Math.min(w - 50, engineRef.current.basketTargetX)
      );
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas.parentElement);
    window.addEventListener('resize', resize);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, []);

  // Keyboard bindings for Catcher & Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        engineRef.current.keysDown.left = true;
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        engineRef.current.keysDown.right = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        engineRef.current.keysDown.left = false;
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        engineRef.current.keysDown.right = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Main isolated 60 FPS game loop (runs ONLY while phase === 'PLAYING')
  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let lastTime = performance.now();
    let hudSyncAccum = 0;

    const tick = (now: number) => {
      if (phaseRef.current !== 'PLAYING') return;
      const dtMs = Math.min(34, Math.max(4, now - lastTime));
      lastTime = now;
      const dt = dtMs / 16.667;

      const { width, height } = stageSizeRef.current;
      const eng = engineRef.current;
      const gameId = selectedGameRef.current;

      ctx.clearRect(0, 0, width, height);
      ctx.save();

      if (eng.shakeFrames > 0) {
        eng.shakeFrames -= 1;
        const mag = Math.min(6, eng.shakeFrames * 0.9);
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // ================= GAME 1: PORTAL =================
      if (gameId === 'portal') {
        eng.timeLeft = Math.max(0, eng.timeLeft - dtMs / 1000);
        if (eng.timeLeft <= 0) {
          ctx.restore();
          finishGame(eng.score, eng.level);
          return;
        }

        // Emitter nozzle
        const emitX = Math.max(54, width * 0.12);
        const emitY = 58;
        ctx.save();
        ctx.beginPath();
        ctx.arc(emitX, emitY, 16, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();

        eng.spawnTimer += dtMs;
        const spawnEvery = Math.max(260, 620 - eng.level * 45);
        if (eng.spawnTimer >= spawnEvery && eng.portalHoliks.length < 36) {
          eng.spawnTimer = 0;
          const colors = ['#fbbf24', '#f59e0b', '#38bdf8', '#fde68a', '#fb923c'];
          eng.portalHoliks.push({
            x: emitX + (Math.random() - 0.5) * 10,
            y: emitY + 10,
            vx: 1.5 + Math.random() * 1.4,
            vy: 0.4 + Math.random() * 0.8,
            r: 7,
            color: colors[Math.floor(Math.random() * colors.length)],
            trail: [],
            bounces: 0,
          });
        }

        // Draw golden target portal vortex
        const pRot = now * 0.003;
        ctx.save();
        ctx.beginPath();
        ctx.arc(eng.portalX, eng.portalY, eng.portalR + 8, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.12)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(eng.portalX, eng.portalY, eng.portalR, pRot, pRot + Math.PI * 1.55);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(eng.portalX, eng.portalY, eng.portalR * 0.62, -pRot * 1.4, -pRot * 1.4 + Math.PI * 1.4);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = '#fef3c7';
        ctx.font = 'bold 12px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${eng.portalProgress}/${eng.portalQuota}`, eng.portalX, eng.portalY + 4);
        ctx.restore();

        // Update & draw Void traps
        for (const v of eng.voids) {
          v.phase += 0.025 * dt;
          const vxOff = Math.sin(v.phase) * Math.min(28, eng.level * 5);
          const drawX = v.x + vxOff;
          ctx.save();
          ctx.beginPath();
          ctx.arc(drawX, v.y, v.r, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(244, 63, 94, 0.16)';
          ctx.fill();
          ctx.strokeStyle = '#fb7185';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          ctx.stroke();
          ctx.restore();
        }

        // Draw user energy barriers
        for (let b = 0; b < eng.barriers.length; b++) {
          const bar = eng.barriers[b];
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(bar.x1, bar.y1);
          ctx.lineTo(bar.x2, bar.y2);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
          ctx.lineWidth = 10;
          ctx.lineCap = 'round';
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(bar.x1, bar.y1);
          ctx.lineTo(bar.x2, bar.y2);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.restore();
        }

        // Preview barrier while dragging
        if (eng.dragStart && eng.dragCurr) {
          ctx.save();
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(eng.dragStart.x, eng.dragStart.y);
          ctx.lineTo(eng.dragCurr.x, eng.dragCurr.y);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.restore();
        }

        // Update & draw Portal Holiks
        for (let i = eng.portalHoliks.length - 1; i >= 0; i--) {
          const h = eng.portalHoliks[i];
          h.vy += 0.14 * dt;
          h.x += h.vx * dt;
          h.y += h.vy * dt;

          // Wall side bounce
          if (h.x - h.r < 0) {
            h.x = h.r;
            h.vx = Math.abs(h.vx) * 0.9;
          } else if (h.x + h.r > width) {
            h.x = width - h.r;
            h.vx = -Math.abs(h.vx) * 0.9;
          }
          if (h.y - h.r < 0) {
            h.y = h.r;
            h.vy = Math.abs(h.vy) * 0.9;
          }

          // Barrier reflections
          for (const bar of eng.barriers) {
            const res = bounceParticleOffSegment(
              h.x,
              h.y,
              h.vx,
              h.vy,
              h.r,
              bar.x1,
              bar.y1,
              bar.x2,
              bar.y2,
              0.98
            );
            h.x = res.x;
            h.y = res.y;
            if (res.hit) {
              h.vx = res.vx;
              h.vy = res.vy;
              h.bounces += 1;
              spawnSparks(h.x, h.y, '#38bdf8', 5);
              playTone(500 + h.bounces * 45, 0.04, 'sine', 0.03);
            }
          }

          // Trail history
          h.trail.push({ x: h.x, y: h.y });
          if (h.trail.length > 7) h.trail.shift();
          for (let t = 0; t < h.trail.length - 1; t++) {
            const pt = h.trail[t];
            ctx.save();
            ctx.globalAlpha = ((t + 1) / h.trail.length) * 0.25;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, h.r * 0.65, 0, Math.PI * 2);
            ctx.fillStyle = h.color;
            ctx.fill();
            ctx.restore();
          }

          drawLivingHolik(ctx, h.x, h.y, h.r, h.color, h.vx, h.vy);

          // Check Void traps
          let hitVoid = false;
          for (const v of eng.voids) {
            const vxOff = Math.sin(v.phase) * Math.min(28, eng.level * 5);
            if (Math.hypot(h.x - (v.x + vxOff), h.y - v.y) < v.r + h.r * 0.6) {
              hitVoid = true;
              break;
            }
          }
          if (hitVoid) {
            eng.combo = 1;
            spawnSparks(h.x, h.y, '#fb7185', 10);
            eng.portalHoliks.splice(i, 1);
            playTone(210, 0.08, 'sawtooth', 0.04);
            continue;
          }

          // Check Portal capture
          if (Math.hypot(h.x - eng.portalX, h.y - eng.portalY) < eng.portalR + h.r * 0.6) {
            const bounceBonus = 1 + Math.min(3, h.bounces) * 0.5;
            const gained = Math.round(15 * eng.level * bounceBonus);
            eng.score += gained;
            eng.combo = Math.min(5, eng.combo + 1);
            eng.portalProgress += 1;
            spawnSparks(eng.portalX, eng.portalY, '#fbbf24', 14);
            pushNotice(eng.portalX, eng.portalY - 24, `+${gained}`, '#fde68a');
            playTone(620 + eng.combo * 55, 0.09, 'triangle', 0.06);
            eng.portalHoliks.splice(i, 1);

            if (eng.portalProgress >= eng.portalQuota) {
              eng.level += 1;
              eng.timeLeft = Math.min(60, eng.timeLeft + 10);
              eng.score += 100 * eng.level;
              pushNotice(width / 2, height * 0.3, `שלב ${eng.level}! +10 שנ׳`, '#34d399');
              spawnSparks(eng.portalX, eng.portalY, '#34d399', 26);
              setupPortalLevel(eng.level, width, height);
              playTone(880, 0.16, 'triangle', 0.07);
            }
            continue;
          }

          // Fell off bottom
          if (h.y - h.r > height + 10) {
            eng.portalHoliks.splice(i, 1);
          }
        }
      }

      // ================= GAME 2: CATCHER =================
      if (gameId === 'catcher') {
        const keySpeed = 9.5 * dt;
        if (eng.keysDown.left) eng.basketTargetX -= keySpeed;
        if (eng.keysDown.right) eng.basketTargetX += keySpeed;

        const activeBasketW = eng.magnetTimer > 0 ? 142 : 96;
        eng.basketWidth += (activeBasketW - eng.basketWidth) * 0.15 * dt;
        const halfW = eng.basketWidth / 2;
        eng.basketTargetX = Math.max(halfW + 10, Math.min(width - halfW - 10, eng.basketTargetX));
        eng.basketX += (eng.basketTargetX - eng.basketX) * Math.min(1, 0.28 * dt);
        const basketY = height - 42;

        if (eng.magnetTimer > 0) {
          eng.magnetTimer = Math.max(0, eng.magnetTimer - dtMs / 1000);
        }

        // Draw magnetic basket
        ctx.save();
        if (eng.magnetTimer > 0) {
          ctx.beginPath();
          ctx.arc(eng.basketX, basketY, halfW + 24, Math.PI, 0);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.roundRect(eng.basketX - halfW, basketY - 11, eng.basketWidth, 22, 11);
        const grad = ctx.createLinearGradient(eng.basketX - halfW, 0, eng.basketX + halfW, 0);
        grad.addColorStop(0, eng.magnetTimer > 0 ? '#22d3ee' : '#f59e0b');
        grad.addColorStop(1, eng.magnetTimer > 0 ? '#818cf8' : '#ea580c');
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();

        // Spawn falling holiks / hazards
        eng.dropTimer += dtMs;
        const spawnInterval = Math.max(320, 920 - eng.level * 75);
        if (eng.dropTimer >= spawnInterval) {
          eng.dropTimer = 0;
          const roll = Math.random();
          const voidChance = Math.min(0.28, 0.12 + eng.level * 0.02);
          const kind: CatcherDrop['kind'] =
            roll < voidChance
              ? 'void'
              : roll < voidChance + 0.08
                ? 'rainbow'
                : roll < voidChance + 0.3
                  ? 'cyan'
                  : 'gold';
          const color =
            kind === 'void'
              ? '#334155'
              : kind === 'rainbow'
                ? '#e879f9'
                : kind === 'cyan'
                  ? '#38bdf8'
                  : '#fbbf24';
          eng.drops.push({
            x: 34 + Math.random() * (width - 68),
            y: -18,
            vx: (Math.random() - 0.5) * 1.4,
            vy: 2.1 + eng.level * 0.38 + Math.random() * 1.1,
            r: kind === 'rainbow' ? 12 : kind === 'void' ? 11 : 9.5,
            kind,
            color,
            wobblePhase: Math.random() * Math.PI * 2,
            trail: [],
          });
        }

        for (let i = eng.drops.length - 1; i >= 0; i--) {
          const d = eng.drops[i];
          d.wobblePhase += 0.06 * dt;
          if (d.kind === 'cyan') {
            d.vx += Math.sin(d.wobblePhase) * 0.14 * dt;
          }
          if (eng.magnetTimer > 0 && d.kind !== 'void') {
            const dx = eng.basketX - d.x;
            const dy = basketY - d.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 220 && dist > 1) {
              d.vx += (dx / dist) * 0.36 * dt;
            }
          }
          d.vy += 0.03 * dt;
          d.x += d.vx * dt;
          d.y += d.vy * dt;

          if (d.x - d.r < 12) {
            d.x = 12 + d.r;
            d.vx = Math.abs(d.vx);
          } else if (d.x + d.r > width - 12) {
            d.x = width - 12 - d.r;
            d.vx = -Math.abs(d.vx);
          }

          d.trail.push({ x: d.x, y: d.y });
          if (d.trail.length > 6) d.trail.shift();
          for (let t = 0; t < d.trail.length - 1; t++) {
            ctx.save();
            ctx.globalAlpha = ((t + 1) / d.trail.length) * 0.25;
            ctx.beginPath();
            ctx.arc(d.trail[t].x, d.trail[t].y, d.r * 0.6, 0, Math.PI * 2);
            ctx.fillStyle = d.color;
            ctx.fill();
            ctx.restore();
          }

          drawLivingHolik(ctx, d.x, d.y, d.r, d.color, d.vx, d.vy, d.kind === 'void');

          // Basket collision
          const caught =
            d.y + d.r >= basketY - 12 &&
            d.y - d.r <= basketY + 14 &&
            Math.abs(d.x - eng.basketX) <= halfW + d.r * 0.6;

          if (caught) {
            if (d.kind === 'void') {
              eng.lives -= 1;
              eng.combo = 1;
              eng.shakeFrames = 12;
              spawnSparks(d.x, basketY - 8, '#fb7185', 18);
              pushNotice(d.x, basketY - 26, 'אאוץ׳! -1 ❤️', '#fb7185');
              playTone(170, 0.16, 'sawtooth', 0.08);
            } else {
              const basePts = d.kind === 'rainbow' ? 50 : d.kind === 'cyan' ? 25 : 10;
              const pts = basePts * eng.combo;
              eng.score += pts;
              eng.combo = Math.min(5, eng.combo + 1);
              if (d.kind === 'rainbow') {
                eng.magnetTimer = 4.2;
                eng.lives = Math.min(5, eng.lives + 1);
                pushNotice(d.x, basketY - 26, `מגנט +${pts}!`, '#e879f9');
              } else {
                pushNotice(d.x, basketY - 22, `+${pts}`, d.color);
              }
              spawnSparks(d.x, basketY - 6, d.color, 14);
              playTone(540 + eng.combo * 70, 0.08, 'triangle', 0.06);

              const nextLevel = 1 + Math.floor(eng.score / 180);
              if (nextLevel > eng.level) {
                eng.level = nextLevel;
                pushNotice(width / 2, height * 0.35, `שלב ${eng.level}! מהירות עלתה`, '#fbbf24');
                playTone(840, 0.14, 'triangle', 0.07);
              }
            }
            eng.drops.splice(i, 1);
            if (eng.lives <= 0) {
              ctx.restore();
              finishGame(eng.score, eng.level);
              return;
            }
            continue;
          }

          if (d.y - d.r > height + 10) {
            if (d.kind !== 'void') {
              eng.lives -= 1;
              eng.combo = 1;
              pushNotice(d.x, height - 18, 'הוחמץ!', '#fda4af');
              playTone(230, 0.09, 'sine', 0.05);
            }
            eng.drops.splice(i, 1);
            if (eng.lives <= 0) {
              ctx.restore();
              finishGame(eng.score, eng.level);
              return;
            }
          }
        }
      }

      // ================= GAME 3: SLINGSHOT =================
      if (gameId === 'slingshot') {
        const ax = eng.slingAnchorX;
        const ay = eng.slingAnchorY;

        // Draw slingshot base fork
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(ax, height - 12);
        ctx.lineTo(ax, ay + 6);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(ax, ay, 34, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.25)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();

        // Draw bumper obstacle bar
        const bmp = eng.slingshotBumper;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(bmp.x1, bmp.y1);
        ctx.lineTo(bmp.x2, bmp.y2);
        ctx.strokeStyle = '#6366f1';
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();

        // Ready projectile or aiming band + trajectory preview
        if (!eng.projectile) {
          const pullInfo = computeSlingshotVelocity(ax, ay, eng.slingPullX, eng.slingPullY);
          const drawX = eng.slingPulling ? pullInfo.clampedX : ax;
          const drawY = eng.slingPulling ? pullInfo.clampedY : ay;

          if (eng.slingPulling && pullInfo.powerRatio > 0.08) {
            // Rubber bands
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(ax - 8, ay - 6);
            ctx.lineTo(drawX, drawY);
            ctx.lineTo(ax + 8, ay + 6);
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = 3;
            ctx.stroke();

            // Parabolic trajectory dotted preview
            let tx = ax;
            let ty = ay;
            let tvx = pullInfo.vx;
            let tvy = pullInfo.vy;
            for (let step = 0; step < 18; step++) {
              tvy += 0.28;
              tx += tvx;
              ty += tvy;
              if (tx > width || ty > height) break;
              if (step % 2 === 0) {
                ctx.beginPath();
                ctx.arc(tx, ty, Math.max(1.5, 4 - step * 0.14), 0, Math.PI * 2);
                ctx.fillStyle = `rgba(251, 191, 36, ${Math.max(0.15, 0.85 - step * 0.04)})`;
                ctx.fill();
              }
            }
            ctx.restore();
          }

          drawLivingHolik(ctx, drawX, drawY, 11, '#fbbf24', pullInfo.vx, pullInfo.vy);
        }

        // Update & draw Targets
        for (const tgt of eng.targets) {
          tgt.phase += tgt.moveSpeed * dt;
          tgt.y = tgt.baseY + Math.sin(tgt.phase) * tgt.moveAmp;

          ctx.save();
          ctx.beginPath();
          ctx.arc(tgt.x, tgt.y, tgt.r + 5, 0, Math.PI * 2);
          ctx.fillStyle =
            tgt.kind === 'bonus'
              ? 'rgba(232, 121, 249, 0.16)'
              : tgt.kind === 'cyan'
                ? 'rgba(56, 189, 248, 0.18)'
                : 'rgba(245, 158, 11, 0.18)';
          ctx.fill();

          ctx.beginPath();
          ctx.arc(tgt.x, tgt.y, tgt.r, 0, Math.PI * 2);
          ctx.fillStyle =
            tgt.kind === 'bonus' ? '#e879f9' : tgt.kind === 'cyan' ? '#38bdf8' : '#fb923c';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = tgt.hp > 1 ? 3 : 1.5;
          ctx.stroke();

          ctx.fillStyle = '#090d1b';
          ctx.font = 'bold 11px "IBM Plex Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(
            tgt.kind === 'bonus' ? '★' : tgt.hp > 1 ? String(tgt.hp) : '◎',
            tgt.x,
            tgt.y + 4
          );
          ctx.restore();
        }

        // Active launched projectile
        if (eng.projectile) {
          const pr = eng.projectile;
          pr.vy += 0.28 * dt;
          pr.vx *= Math.pow(0.996, dt);
          pr.vy *= Math.pow(0.996, dt);
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;

          // Wall bounces
          if (pr.x - pr.r < 0) {
            pr.x = pr.r;
            pr.vx = Math.abs(pr.vx) * 0.85;
            pr.bounces += 1;
          } else if (pr.x + pr.r > width) {
            pr.x = width - pr.r;
            pr.vx = -Math.abs(pr.vx) * 0.85;
            pr.bounces += 1;
          }
          if (pr.y - pr.r < 0) {
            pr.y = pr.r;
            pr.vy = Math.abs(pr.vy) * 0.85;
            pr.bounces += 1;
          } else if (pr.y + pr.r > height) {
            pr.y = height - pr.r;
            pr.vy = -Math.abs(pr.vy) * 0.72;
            pr.vx *= 0.86;
            pr.bounces += 1;
          }

          // Bumper bounce
          const bRes = bounceParticleOffSegment(
            pr.x,
            pr.y,
            pr.vx,
            pr.vy,
            pr.r,
            bmp.x1,
            bmp.y1,
            bmp.x2,
            bmp.y2,
            0.92
          );
          pr.x = bRes.x;
          pr.y = bRes.y;
          if (bRes.hit) {
            pr.vx = bRes.vx;
            pr.vy = bRes.vy;
            spawnSparks(pr.x, pr.y, '#818cf8', 8);
            playTone(390, 0.05, 'sine', 0.04);
          }

          // Target collisions
          for (let ti = eng.targets.length - 1; ti >= 0; ti--) {
            const tgt = eng.targets[ti];
            const dx = pr.x - tgt.x;
            const dy = pr.y - tgt.y;
            const dist = Math.hypot(dx, dy);
            if (dist < pr.r + tgt.r) {
              tgt.hp -= 1;
              if (dist > 0.1) {
                const nx = dx / dist;
                const ny = dy / dist;
                const dot = pr.vx * nx + pr.vy * ny;
                if (dot < 0) {
                  pr.vx = (pr.vx - 2 * dot * nx) * 0.88;
                  pr.vy = (pr.vy - 2 * dot * ny) * 0.88;
                }
              }
              if (tgt.hp <= 0) {
                const pts =
                  (tgt.kind === 'bonus' ? 100 : tgt.kind === 'cyan' ? 60 : 35) * eng.combo;
                eng.score += pts;
                eng.combo = Math.min(5, eng.combo + 1);
                if (tgt.kind === 'bonus') {
                  eng.shots += 1;
                  pushNotice(tgt.x, tgt.y - 16, `+${pts} +1 כדור!`, '#e879f9');
                } else {
                  pushNotice(tgt.x, tgt.y - 16, `+${pts}`, '#fbbf24');
                }
                spawnSparks(
                  tgt.x,
                  tgt.y,
                  tgt.kind === 'bonus' ? '#e879f9' : tgt.kind === 'cyan' ? '#38bdf8' : '#fb923c',
                  18
                );
                eng.targets.splice(ti, 1);
                playTone(640 + eng.combo * 65, 0.09, 'triangle', 0.07);
              } else {
                spawnSparks(tgt.x, tgt.y, '#38bdf8', 10);
                playTone(460, 0.06, 'sine', 0.05);
              }
            }
          }

          pr.trail.push({ x: pr.x, y: pr.y });
          if (pr.trail.length > 10) pr.trail.shift();
          for (let t = 0; t < pr.trail.length - 1; t++) {
            ctx.save();
            ctx.globalAlpha = ((t + 1) / pr.trail.length) * 0.35;
            ctx.beginPath();
            ctx.arc(pr.trail[t].x, pr.trail[t].y, pr.r * 0.72, 0, Math.PI * 2);
            ctx.fillStyle = pr.color;
            ctx.fill();
            ctx.restore();
          }
          drawLivingHolik(ctx, pr.x, pr.y, pr.r, pr.color, pr.vx, pr.vy);

          // Stage cleared check
          if (eng.targets.length === 0) {
            eng.level += 1;
            eng.shots += 2;
            const bonus = 100 * eng.level;
            eng.score += bonus;
            pushNotice(width / 2, height * 0.32, `שלב ${eng.level}! +${bonus} ו־+2 כדורים`, '#34d399');
            spawnSparks(pr.x, pr.y, '#34d399', 26);
            setupSlingshotStage(eng.level, width, height);
            playTone(860, 0.16, 'triangle', 0.07);
          } else {
            const speed = Math.hypot(pr.vx, pr.vy);
            if (speed < 0.75 && pr.y + pr.r >= height - 6) {
              pr.idleFrames += dt;
            } else {
              pr.idleFrames = 0;
            }
            if (pr.idleFrames > 18 || pr.bounces > 8) {
              eng.projectile = null;
              if (eng.shots <= 0) {
                ctx.restore();
                finishGame(eng.score, eng.level);
                return;
              }
            }
          }
        }
      }

      // ================= SHARED FX (Sparks & Notices) =================
      for (let s = eng.sparks.length - 1; s >= 0; s--) {
        const sp = eng.sparks[s];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vy += 0.05 * dt;
        sp.alpha -= sp.decay * dt;
        if (sp.alpha <= 0) {
          eng.sparks.splice(s, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = sp.alpha;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
        ctx.fillStyle = sp.color;
        ctx.fill();
        ctx.restore();
      }

      for (let n = eng.notices.length - 1; n >= 0; n--) {
        const nt = eng.notices[n];
        nt.y += nt.vy * dt;
        nt.alpha -= 0.018 * dt;
        if (nt.alpha <= 0) {
          eng.notices.splice(n, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = nt.alpha;
        ctx.fillStyle = nt.color;
        ctx.font = 'bold 14px "Heebo", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(nt.text, nt.x, nt.y);
        ctx.restore();
      }

      ctx.restore();

      hudSyncAccum += dtMs;
      if (hudSyncAccum >= 80) {
        hudSyncAccum = 0;
        setHud({
          score: eng.score,
          level: eng.level,
          combo: eng.combo,
          lives: eng.lives,
          timeLeft: Math.ceil(eng.timeLeft),
          shots: eng.shots,
          portalProgress: eng.portalProgress,
          portalQuota: eng.portalQuota,
          magnetActive: eng.magnetTimer > 0,
        });
      }

      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [phase, finishGame, pushNotice, setupPortalLevel, setupSlingshotStage, spawnSparks]);

  const getPointerCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phase !== 'PLAYING') return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without pointer capture support
    }
    const pos = getPointerCoords(e);
    const eng = engineRef.current;

    if (selectedGame === 'portal') {
      eng.dragStart = pos;
      eng.dragCurr = pos;
    } else if (selectedGame === 'catcher') {
      eng.basketTargetX = pos.x;
    } else if (selectedGame === 'slingshot' && !eng.projectile && eng.shots > 0) {
      if (Math.hypot(pos.x - eng.slingAnchorX, pos.y - eng.slingAnchorY) < 110) {
        eng.slingPulling = true;
        eng.slingPullX = pos.x;
        eng.slingPullY = pos.y;
      }
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phase !== 'PLAYING') return;
    const pos = getPointerCoords(e);
    const eng = engineRef.current;

    if (selectedGame === 'portal' && eng.dragStart) {
      eng.dragCurr = pos;
    } else if (selectedGame === 'catcher') {
      eng.basketTargetX = pos.x;
    } else if (selectedGame === 'slingshot' && eng.slingPulling) {
      eng.slingPullX = pos.x;
      eng.slingPullY = pos.y;
    }
  };

  const handleCanvasPointerUp = () => {
    if (phase !== 'PLAYING') return;
    const eng = engineRef.current;

    if (selectedGame === 'portal' && eng.dragStart && eng.dragCurr) {
      const len = Math.hypot(eng.dragCurr.x - eng.dragStart.x, eng.dragCurr.y - eng.dragStart.y);
      if (len >= 20) {
        if (eng.barriers.length >= 4) {
          eng.barriers.shift();
        }
        eng.barriers.push({
          x1: eng.dragStart.x,
          y1: eng.dragStart.y,
          x2: eng.dragCurr.x,
          y2: eng.dragCurr.y,
        });
        playTone(480, 0.06, 'sine', 0.05);
      }
      eng.dragStart = null;
      eng.dragCurr = null;
    } else if (selectedGame === 'slingshot' && eng.slingPulling) {
      const pull = computeSlingshotVelocity(
        eng.slingAnchorX,
        eng.slingAnchorY,
        eng.slingPullX,
        eng.slingPullY
      );
      eng.slingPulling = false;
      eng.slingPullX = eng.slingAnchorX;
      eng.slingPullY = eng.slingAnchorY;

      if (pull.powerRatio >= 0.1 && eng.shots > 0) {
        eng.shots -= 1;
        eng.combo = 1;
        eng.projectile = {
          x: eng.slingAnchorX,
          y: eng.slingAnchorY,
          vx: pull.vx,
          vy: pull.vy,
          r: 11,
          color: '#fbbf24',
          trail: [],
          bounces: 0,
          idleFrames: 0,
        };
        playTone(620, 0.09, 'triangle', 0.07);
      }
    }
  };

  const handleShareScore = async (gameId: HolikGameId, score: number) => {
    const meta = getGameMeta(gameId);
    const siteUrl =
      typeof window !== 'undefined' && window.location.origin.startsWith('http')
        ? window.location.origin
        : DEFAULT_SITE_URL;
    const shareText = formatShareScoreText(gameId, score, siteUrl);

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `שיא במשחק ${meta.title} — מעבדת החוליקים`,
          text: shareText,
          url: siteUrl,
        });
        showToast('השיא שותף בהצלחה! 🏆');
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    let copied = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = shareText;
        ta.setAttribute('readonly', 'true');
        ta.className = 'fixed -top-[9999px] left-0 opacity-0 pointer-events-none';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      showToast('השיא הועתק ללוח! 📋');
    } else {
      showToast('לא ניתן היה להעתיק אוטומטית ללוח');
    }
  };

  const handleSelectGame = (gameId: HolikGameId) => {
    setSelectedGame(gameId);
    selectedGameRef.current = gameId;
    phaseRef.current = 'MENU';
    setPhase('MENU');
    setLastRunResult(null);
    setConfirmReset(false);
    setHud(INITIAL_HUD);
    playTone(500, 0.05, 'sine', 0.04);
  };

  const handleResetGameLeaderboard = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    const next: HolikGamesLeaderboard = {
      ...leaderboard,
      [selectedGame]: { bestScore: 0, gamesPlayed: 0, topRuns: [] },
    };
    setLeaderboard(next);
    saveLeaderboard(next);
    setConfirmReset(false);
    showToast('טבלת השיאים למשחק אופסה');
  };

  const activeMeta = getGameMeta(selectedGame);
  const activeBoard = leaderboard[selectedGame];

  return (
    <section
      id="panel-games"
      aria-label="משחקי חוליק"
      className="game-screen-enter flex flex-col gap-5"
    >
      {/* Top Game Selector Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {GAME_CATALOG.map((item) => {
          const isSelected = selectedGame === item.id;
          const best = leaderboard[item.id].bestScore;
          return (
            <button
              key={item.id}
              id={`game-card-${item.id}`}
              type="button"
              onClick={() => handleSelectGame(item.id)}
              className={`game-card-interactive glass-panel rounded-2xl p-4 text-right flex flex-col justify-between gap-3 cursor-pointer ${
                isSelected ? 'game-card-active bg-slate-900/95' : 'border-slate-800/80'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                  <span className={isSelected ? 'text-amber-300 font-semibold' : 'text-slate-400'}>
                    {item.badgeText}
                  </span>
                  <span className="font-mono-tech tabular-nums text-amber-300/90">
                    שיא: {best.toLocaleString('he-IL')}
                  </span>
                </div>
                <h2 className="text-base sm:text-lg font-extrabold text-white">{item.title}</h2>
                <p className="text-xs text-slate-300 leading-relaxed">{item.subtitle}</p>
              </div>
              <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-800/70">
                <span className="text-slate-400 font-mono-tech tabular-nums">
                  {leaderboard[item.id].gamesPlayed} משחקים
                </span>
                <span className={isSelected ? 'text-amber-300 font-bold' : 'text-slate-300'}>
                  {isSelected ? 'נבחר כעת ◀' : 'בחר משחק'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Arena + Leaderboard Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Arena Column */}
        <div className="lg:col-span-8 flex flex-col gap-3">
          {/* Unobtrusive Top HUD Bar */}
          <div className="glass-panel rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
              <strong className="text-white font-extrabold">{activeMeta.title}</strong>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-300">
                ניקוד:{' '}
                <strong
                  id="game-hud-score"
                  className="text-amber-300 font-mono-tech tabular-nums font-bold"
                >
                  {hud.score.toLocaleString('he-IL')}
                </strong>
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-300">
                שלב:{' '}
                <strong className="text-sky-300 font-mono-tech tabular-nums font-bold">
                  {hud.level}
                </strong>
              </span>
              {selectedGame === 'portal' && (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-300">
                    זמן:{' '}
                    <strong
                      className={`font-mono-tech tabular-nums font-bold ${
                        hud.timeLeft <= 10 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {hud.timeLeft} שנ׳
                    </strong>
                  </span>
                </>
              )}
              {selectedGame === 'catcher' && (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-300">
                    חיים:{' '}
                    <strong className="text-rose-300 font-mono-tech tabular-nums font-bold">
                      {hud.lives}/5 ❤️
                    </strong>
                  </span>
                </>
              )}
              {selectedGame === 'slingshot' && (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-300">
                    כדורים:{' '}
                    <strong className="text-amber-200 font-mono-tech tabular-nums font-bold">
                      {hud.shots}
                    </strong>
                  </span>
                </>
              )}
              {hud.combo > 1 && (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-emerald-300 font-mono-tech tabular-nums font-bold">
                    רצף ×{hud.combo}
                  </span>
                </>
              )}
            </div>

            {phase === 'PLAYING' && (
              <div className="flex items-center gap-2 shrink-0">
                {selectedGame === 'portal' && (
                  <button
                    type="button"
                    onClick={() => {
                      engineRef.current.barriers = [];
                      playTone(300, 0.06, 'sine', 0.04);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition cursor-pointer whitespace-nowrap"
                  >
                    נקה קירות
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => startGame()}
                  className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-xs font-bold text-amber-300 transition cursor-pointer whitespace-nowrap"
                >
                  התחל מחדש
                </button>
              </div>
            )}
          </div>

          {/* 60 FPS Game Canvas Container */}
          <div className="relative flex-1 min-h-[400px] sm:min-h-[470px] rounded-2xl overflow-hidden border border-slate-700/60 canvas-grid-bg shadow-2xl">
            <canvas
              ref={canvasRef}
              id="holik-game-canvas"
              data-testid="holik-game-canvas"
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
              className={`w-full h-full block touch-none ${
                phase === 'PLAYING' ? 'cursor-crosshair' : 'cursor-default'
              }`}
            />

            {/* MENU Overlay */}
            {phase === 'MENU' && (
              <div
                data-testid="game-menu-overlay"
                className="game-screen-enter absolute inset-0 flex items-center justify-center p-5 bg-slate-950/75 backdrop-blur-sm"
              >
                <div className="w-full max-w-md glass-panel rounded-2xl p-6 text-center space-y-4 border border-amber-500/30">
                  <div className="space-y-1.5">
                    <p className="text-xs text-amber-300 font-semibold">{activeMeta.badgeText}</p>
                    <h3 className="text-2xl font-extrabold text-white">{activeMeta.title}</h3>
                    <p className="text-sm text-slate-300 leading-relaxed">
                      {activeMeta.instructions}
                    </p>
                  </div>

                  <p className="text-xs text-slate-400 border-y border-slate-800 py-2.5">
                    {activeMeta.controlsHint}
                  </p>

                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
                    <button
                      id="btn-start-game"
                      type="button"
                      onClick={() => startGame()}
                      className="amber-cta-glow w-full sm:w-auto px-6 py-2.5 rounded-xl bg-gradient-to-l from-amber-400 to-orange-500 text-slate-950 font-extrabold text-sm cursor-pointer whitespace-nowrap"
                    >
                      התחל משחק 🚀
                    </button>
                    {activeBoard.bestScore > 0 && (
                      <span className="text-xs text-slate-300 font-mono-tech tabular-nums">
                        שיא אישי: {activeBoard.bestScore.toLocaleString('he-IL')} נק׳
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* GAME OVER Overlay */}
            {phase === 'GAME_OVER' && lastRunResult && (
              <div
                data-testid="game-over-overlay"
                className="game-screen-enter absolute inset-0 flex items-center justify-center p-5 bg-slate-950/80 backdrop-blur-sm"
              >
                <div className="w-full max-w-md glass-panel rounded-2xl p-6 text-center space-y-4 border border-amber-400/45">
                  <div className="space-y-1">
                    {lastRunResult.isNewRecord ? (
                      <p className="text-sm font-extrabold text-amber-300">
                        🏆 שיא אישי חדש נשבר!
                      </p>
                    ) : (
                      <p className="text-xs font-semibold text-slate-400">המשחק הסתיים</p>
                    )}
                    <h3 className="text-2xl font-extrabold text-white">{activeMeta.title}</h3>
                  </div>

                  <div className="grid grid-cols-2 gap-3 py-3 border-y border-slate-800">
                    <div>
                      <div className="text-xs text-slate-400">ניקוד סופי</div>
                      <div className="text-2xl font-extrabold text-amber-300 font-mono-tech tabular-nums">
                        {lastRunResult.score.toLocaleString('he-IL')}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-400">שלב שהושג</div>
                      <div className="text-2xl font-extrabold text-sky-300 font-mono-tech tabular-nums">
                        {lastRunResult.level}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <button
                      id="btn-play-again"
                      type="button"
                      onClick={() => startGame()}
                      className="amber-cta-glow px-5 py-2.5 rounded-xl bg-gradient-to-l from-amber-400 to-orange-500 text-slate-950 font-extrabold text-sm cursor-pointer whitespace-nowrap"
                    >
                      שחק שוב 🔄
                    </button>
                    <button
                      id="btn-share-gameover"
                      type="button"
                      onClick={() => void handleShareScore(selectedGame, lastRunResult.score)}
                      className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-amber-500/40 text-amber-200 font-bold text-sm transition cursor-pointer whitespace-nowrap"
                    >
                      שתף שיא 🏆
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Side: Leaderboard + Share + Instructions */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          <div className="glass-panel rounded-2xl p-5 flex flex-col gap-4 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-white">טבלת שיאים — {activeMeta.title}</h3>
                <p className="text-xs text-slate-400 mt-0.5">נשמר אוטומטית בדפדפן שלך</p>
              </div>
              <button
                id="btn-share-leaderboard"
                type="button"
                onClick={() => void handleShareScore(selectedGame, activeBoard.bestScore)}
                className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/45 text-amber-200 text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0"
              >
                שתף שיא 🏆
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 border-y border-slate-800/80 py-3">
              <div>
                <div className="text-xs text-slate-400">שיא אישי</div>
                <div
                  data-testid="leaderboard-best-score"
                  className="text-xl font-extrabold text-amber-300 font-mono-tech tabular-nums"
                >
                  {activeBoard.bestScore.toLocaleString('he-IL')}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">סיבובים ששוחקו</div>
                <div className="text-xl font-extrabold text-slate-100 font-mono-tech tabular-nums">
                  {activeBoard.gamesPlayed.toLocaleString('he-IL')}
                </div>
              </div>
            </div>

            {activeBoard.topRuns.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 leading-relaxed">
                עדיין לא נרשמו שיאים במשחק הזה.
                <br />
                לחצו על &ldquo;התחל משחק 🚀&rdquo; כדי לקבוע את השיא הראשון!
              </div>
            ) : (
              <ol className="space-y-2" aria-label={`חמשת השיאים המובילים ב${activeMeta.title}`}>
                {activeBoard.topRuns.map((run, idx) => (
                  <li
                    key={`${run.score}-${run.level}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900/75 border border-slate-800/80 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono-tech tabular-nums font-bold text-amber-300 w-5">
                        #{idx + 1}
                      </span>
                      <span className="font-mono-tech tabular-nums font-bold text-white">
                        {run.score.toLocaleString('he-IL')} נק׳
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-400 font-mono-tech tabular-nums">
                      <span>שלב {run.level}</span>
                      {run.date && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{run.date}</span>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}

            <div className="mt-auto pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
              <p className="text-xs text-slate-400">{activeMeta.controlsHint}</p>
              {activeBoard.gamesPlayed > 0 && (
                <button
                  type="button"
                  onClick={handleResetGameLeaderboard}
                  className="text-xs text-rose-300/90 hover:text-rose-200 px-2.5 py-1 rounded-lg hover:bg-rose-950/50 transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {confirmReset ? 'לחץ שוב לאיפוס' : 'אפס שיאים'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Share / Copy Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          data-testid="share-toast"
          className="toast-slide-in fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-xl bg-slate-900/95 border border-amber-400/60 text-amber-200 text-xs sm:text-sm font-bold shadow-2xl shadow-black/70 whitespace-nowrap"
        >
          {toastMsg}
        </div>
      )}
    </section>
  );
};
