import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { HolikDef } from '../types/holik';
import { getMuted, playTone, setMuted } from '../utils/audio';
import { aggregateGameBuffs } from '../utils/holikEconomy';
import { drawStyledHolik } from '../utils/holikRenderer';
import { getScaledCanvasCoords } from '../utils/miniGamesLogic';
import {
  checkHockeyGoal,
  computeHockeyBotTarget,
  computePongPaddleBounce,
  evaluateTwoPlayerMatchResult,
  type RectObstacle,
  resolveMalletPuckCollision,
  stepRicochetProjectile,
} from '../utils/twoPlayerGamesLogic';

export type TwoPlayerGameId = 'duel_hockey' | 'duel_pong' | 'duel_tanks' | 'coop_collect';

interface TwoPlayerGamesProps {
  gameId: TwoPlayerGameId;
  activeHolik: HolikDef;
  onEarnStageKlonks: (clearedLevel: number) => void;
  onRunFinished: (score: number, level: number) => void;
  onScoreTick: (score: number, level: number) => void;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  alpha: number;
  decay: number;
}

interface FloatingLabel {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  alpha: number;
}

const GAME_META_2P: Record<
  TwoPlayerGameId,
  {
    title: string;
    targetScore: number;
    goalLabel: string;
    p1Controls: string;
    p2Controls: string;
    accentBorder: string;
  }
> = {
  duel_hockey: {
    title: 'הוקי אוויר זוגי 1v1',
    targetScore: 5,
    goalLabel: 'הבקיעו 5 שערים ליריב לניצחון בסיבוב',
    p1Controls: 'WASD או גרירה שמאלית',
    p2Controls: 'חצים או גרירה ימנית',
    accentBorder: 'border-cyan-400/40',
  },
  duel_pong: {
    title: 'פינג־פונג לשניים',
    targetScore: 6,
    goalLabel: 'הגיעו ל־6 נקודות מול היריב + אספו בוסטים במרכז',
    p1Controls: 'W / S או גרירה בשמאל',
    p2Controls: 'חץ ▲ / ▼ או גרירה בימין',
    accentBorder: 'border-purple-400/40',
  },
  duel_tanks: {
    title: 'קרב טנקי החוליק',
    targetScore: 3,
    goalLabel: 'השיגו 3 הפלות עם יריות פלזמה קופצות מקירות',
    p1Controls: 'WASD תנועה · רווח/F ירי',
    p2Controls: 'חצים תנועה · Enter/Shift ירי',
    accentBorder: 'border-rose-400/40',
  },
  coop_collect: {
    title: 'מירוץ האספנים 2P',
    targetScore: 15,
    goalLabel: 'אספו ראשונים 15 נקודות כוכבים תוך התחמקות ממערבולות',
    p1Controls: 'WASD או גרירה שמאלית',
    p2Controls: 'חצים או גרירה ימנית',
    accentBorder: 'border-emerald-400/40',
  },
};

const W = 740;
const H = 430;
const PARTICLE_POOL_SIZE = 96;
const LABEL_POOL_SIZE = 16;

export const TwoPlayerGames: React.FC<TwoPlayerGamesProps> = ({
  gameId,
  activeHolik,
  onEarnStageKlonks,
  onRunFinished,
  onScoreTick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const buffs = aggregateGameBuffs(activeHolik, gameId);
  const meta = GAME_META_2P[gameId];

  const [vsBot, setVsBot] = useState<boolean>(false);
  const [phase, setPhase] = useState<'READY' | 'PLAYING' | 'PAUSED' | 'ROUND_OVER'>('READY');
  const [mutedUi, setMutedUi] = useState<boolean>(() => getMuted());
  const [hud, setHud] = useState({
    p1Score: 0,
    p2Score: 0,
    round: 1,
    rally: 0,
    p1Hp: 3,
    p2Hp: 3,
    winner: null as 1 | 2 | 'tie' | null,
    bannerText: '',
  });

  const vsBotRef = useRef(vsBot);
  const phaseRef = useRef(phase);
  const activeHolikRef = useRef(activeHolik);
  const buffsRef = useRef(buffs);
  const onEarnStageKlonksRef = useRef(onEarnStageKlonks);
  const onRunFinishedRef = useRef(onRunFinished);
  const onScoreTickRef = useRef(onScoreTick);

  useEffect(() => {
    vsBotRef.current = vsBot;
  }, [vsBot]);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    activeHolikRef.current = activeHolik;
    buffsRef.current = buffs;
    onEarnStageKlonksRef.current = onEarnStageKlonks;
    onRunFinishedRef.current = onRunFinished;
    onScoreTickRef.current = onScoreTick;
  }, [activeHolik, buffs, onEarnStageKlonks, onRunFinished, onScoreTick]);

  const keysRef = useRef<Record<string, boolean>>({});
  const pointersRef = useRef<{
    left: { active: boolean; x: number; y: number };
    right: { active: boolean; x: number; y: number };
  }>({
    left: { active: false, x: W * 0.25, y: H * 0.5 },
    right: { active: false, x: W * 0.75, y: H * 0.5 },
  });
  const touchActionRef = useRef({ p1Fire: false, p2Fire: false });

  // Zero-GC pooled effects
  const particlePoolRef = useRef<Particle[]>(
    Array.from({ length: PARTICLE_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      r: 3,
      color: '#fbbf24',
      alpha: 0,
      decay: 0.03,
    }))
  );
  const particleCursorRef = useRef(0);

  const labelPoolRef = useRef<FloatingLabel[]>(
    Array.from({ length: LABEL_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -0.9,
      text: '',
      color: '#fbbf24',
      alpha: 0,
    }))
  );
  const labelCursorRef = useRef(0);

  const spawnBurst = useCallback((x: number, y: number, color: string, count = 14) => {
    const pool = particlePoolRef.current;
    for (let i = 0; i < count; i++) {
      const idx = particleCursorRef.current % PARTICLE_POOL_SIZE;
      particleCursorRef.current += 1;
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = 1.6 + Math.random() * 4.2;
      const p = pool[idx];
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.r = 2 + Math.random() * 3.2;
      p.color = color;
      p.alpha = 1;
      p.decay = 0.024 + Math.random() * 0.02;
    }
  }, []);

  const pushFloatingLabel = useCallback((x: number, y: number, text: string, color: string) => {
    const pool = labelPoolRef.current;
    const idx = labelCursorRef.current % LABEL_POOL_SIZE;
    labelCursorRef.current += 1;
    const lbl = pool[idx];
    lbl.active = true;
    lbl.x = x;
    lbl.y = y;
    lbl.vy = -1.0;
    lbl.text = text;
    lbl.color = color;
    lbl.alpha = 1;
  }, []);

  const simRef = useRef<Record<string, any>>({});

  const createRoundState = useCallback(
    (roundNum: number, resetScores = true, prevP1 = 0, prevP2 = 0) => {
      const speedMult = buffsRef.current.speedMult;
      const p1Score = resetScores ? 0 : prevP1;
      const p2Score = resetScores ? 0 : prevP2;

      if (gameId === 'duel_hockey') {
        return {
          round: roundNum,
          p1Score,
          p2Score,
          rally: 0,
          shakeFrames: 0,
          freezeTimer: 0.4,
          p1: { x: 110, y: H / 2, vx: 0, vy: 0, r: 22 },
          p2: { x: W - 110, y: H / 2, vx: 0, vy: 0, r: 22 },
          puck: {
            x: W / 2,
            y: H / 2,
            vx: (Math.random() > 0.5 ? 1 : -1) * 3.2,
            vy: (Math.random() - 0.5) * 2.5,
            r: 14,
            trail: [] as { x: number; y: number }[],
          },
          bannerText: 'שריקת פתיחה!',
          bannerAlpha: 1,
        };
      }

      if (gameId === 'duel_pong') {
        return {
          round: roundNum,
          p1Score,
          p2Score,
          rally: 0,
          shakeFrames: 0,
          freezeTimer: 0.4,
          p1Y: H / 2,
          p2Y: H / 2,
          p1H: 88,
          p2H: 88,
          p1BoostTimer: 0,
          p2BoostTimer: 0,
          ball: {
            x: W / 2,
            y: H / 2,
            vx: (Math.random() > 0.5 ? 1 : -1) * (5.6 + roundNum * 0.25),
            vy: (Math.random() - 0.5) * 4.2,
            r: 10,
            lastTouch: 1 as 1 | 2,
            trail: [] as { x: number; y: number }[],
          },
          orb: {
            active: true,
            x: W / 2,
            y: 100 + Math.random() * (H - 200),
            kind: 'wide' as 'wide' | 'turbo',
            respawnFrames: 0,
          },
          bannerText: 'ראלי פתיחה!',
          bannerAlpha: 1,
        };
      }

      if (gameId === 'duel_tanks') {
        const obstacles: RectObstacle[] = [
          { x: W / 2 - 22, y: H / 2 - 58, w: 44, h: 116 },
          { x: 185, y: 74, w: 28, h: 92 },
          { x: W - 213, y: H - 166, w: 28, h: 92 },
        ];
        return {
          round: roundNum,
          p1Score,
          p2Score,
          rally: 0,
          shakeFrames: 0,
          freezeTimer: 0.35,
          obstacles,
          t1: {
            x: 84,
            y: H / 2,
            angle: 0,
            hp: 3,
            shield: buffsRef.current.shieldCharges > 0 ? 1 : 0,
            cooldown: 0,
            rapidTimer: 0,
            speed: 3.4 * speedMult,
          },
          t2: {
            x: W - 84,
            y: H / 2,
            angle: Math.PI,
            hp: 3,
            shield: 0,
            cooldown: 0,
            rapidTimer: 0,
            speed: 3.4,
            aiStrafeDir: 1,
            aiTimer: 0,
          },
          bullets: [] as {
            x: number;
            y: number;
            vx: number;
            vy: number;
            r: number;
            owner: 1 | 2;
            bouncesLeft: number;
            color: string;
          }[],
          pickup: {
            active: true,
            x: W / 2,
            y: 52,
            kind: 'rapid' as 'rapid' | 'shield',
            respawnTimer: 0,
          },
          bannerText: 'קרב הטנקים יצא לדרך!',
          bannerAlpha: 1,
        };
      }

      // coop_collect
      const stars = Array.from({ length: 7 }, (_, i) => ({
        x: 70 + ((i * 97 + 40) % (W - 140)),
        y: 65 + ((i * 83 + 50) % (H - 130)),
        prism: i === 3,
        phase: i * 0.9,
      }));
      const voids = Array.from({ length: 3 + Math.min(2, roundNum - 1) }, (_, i) => ({
        x: W / 2 + (i - 1) * 140,
        y: 90 + (i % 2) * 230,
        vx: (i % 2 === 0 ? 1 : -1) * (1.8 + roundNum * 0.25),
        vy: (i % 3 === 0 ? 1.5 : -1.5),
        r: 15,
      }));
      return {
        round: roundNum,
        p1Score,
        p2Score,
        rally: 0,
        shakeFrames: 0,
        freezeTimer: 0.3,
        p1: { x: 110, y: H / 2, invuln: 0 },
        p2: { x: W - 110, y: H / 2, invuln: 0 },
        stars,
        voids,
        bannerText: 'אספו 15 נקודות כוכבים!',
        bannerAlpha: 1,
      };
    },
    [gameId]
  );

  const syncHud = useCallback((s: Record<string, any>, winner: 1 | 2 | 'tie' | null = null) => {
    setHud({
      p1Score: s.p1Score ?? 0,
      p2Score: s.p2Score ?? 0,
      round: s.round ?? 1,
      rally: s.rally ?? 0,
      p1Hp: s.t1?.hp ?? 3,
      p2Hp: s.t2?.hp ?? 3,
      winner,
      bannerText: s.bannerAlpha > 0.05 ? s.bannerText || '' : '',
    });
  }, []);

  const startMatch = useCallback(
    (nextRound = 1, autoPlay = true) => {
      const fresh = createRoundState(nextRound, true, 0, 0);
      simRef.current = fresh;
      const nextPhase = autoPlay ? 'PLAYING' : 'READY';
      phaseRef.current = nextPhase;
      setPhase(nextPhase);
      syncHud(fresh, null);
      if (autoPlay) {
        playTone(620, 0.08, 'triangle', 0.05);
      }
    },
    [createRoundState, syncHud]
  );

  useEffect(() => {
    startMatch(1, false);
  }, [gameId, startMatch]);

  // Input Listeners (Keyboard + Focus Reset)
  useEffect(() => {
    const clearKeys = () => {
      keysRef.current = {};
      pointersRef.current.left.active = false;
      pointersRef.current.right.active = false;
      touchActionRef.current = { p1Fire: false, p2Fire: false };
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      keysRef.current[e.code] = true;
      if (
        ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)
      ) {
        e.preventDefault();
      }

      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (phaseRef.current === 'PLAYING') {
          phaseRef.current = 'PAUSED';
          setPhase('PAUSED');
        } else if (phaseRef.current === 'PAUSED') {
          phaseRef.current = 'PLAYING';
          setPhase('PLAYING');
        }
        return;
      }

      if (e.code === 'KeyM') {
        const nextMuted = !getMuted();
        setMuted(nextMuted);
        setMutedUi(nextMuted);
        return;
      }

      if (e.code === 'KeyR' && (phaseRef.current === 'PLAYING' || phaseRef.current === 'PAUSED')) {
        startMatch(1, true);
        return;
      }

      if (phaseRef.current === 'READY' && (e.code === 'Enter' || e.code === 'Space')) {
        phaseRef.current = 'PLAYING';
        setPhase('PLAYING');
        return;
      }

      if (phaseRef.current === 'ROUND_OVER' && (e.code === 'Enter' || e.code === 'Space')) {
        startMatch((simRef.current.round || 1) + 1, true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
    };
  }, [startMatch]);

  // 60 FPS Simulation & DPR Rendering Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);

    // Pre-render static court gradient + grid once to avoid per-frame gradient/path churn
    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = W;
    bgCanvas.height = H;
    const bgCtx = bgCanvas.getContext('2d');
    if (bgCtx) {
      const bgGrad = bgCtx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, '#04091a');
      bgGrad.addColorStop(0.5, '#091128');
      bgGrad.addColorStop(1, '#050a1c');
      bgCtx.fillStyle = bgGrad;
      bgCtx.fillRect(0, 0, W, H);

      bgCtx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
      bgCtx.lineWidth = 1;
      bgCtx.beginPath();
      for (let gx = 37; gx < W; gx += 37) {
        bgCtx.moveTo(gx, 0);
        bgCtx.lineTo(gx, H);
      }
      for (let gy = 36; gy < H; gy += 36) {
        bgCtx.moveTo(0, gy);
        bgCtx.lineTo(W, gy);
      }
      bgCtx.stroke();
    }

    let animId = 0;
    let idleTimerId: number | null = null;
    let disposed = false;
    let lastTime = performance.now();
    let hudTick = 0;

    const finishRound = (s: Record<string, any>, winner: 1 | 2 | 'tie') => {
      phaseRef.current = 'ROUND_OVER';
      setPhase('ROUND_OVER');
      syncHud(s, winner);
      const totalPts = (s.p1Score + s.p2Score) * 40 + (winner === 1 ? 150 : 90);
      onScoreTickRef.current(totalPts, s.round);
      onEarnStageKlonksRef.current(s.round);
      onRunFinishedRef.current(totalPts, s.round);
      playTone(winner === 1 ? 880 : 660, 0.18, 'triangle', 0.08);
    };

    const step = (now: number) => {
      if (disposed) return;
      const dtMs = Math.min(34, Math.max(4, now - lastTime));
      lastTime = now;
      const dt = dtMs / 16.667;

      const s = simRef.current;
      const keys = keysRef.current;
      const ptrs = pointersRef.current;
      const playing = phaseRef.current === 'PLAYING';
      const botActive = vsBotRef.current;
      const holik = activeHolikRef.current;
      const curBuffs = buffsRef.current;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.save();

      if (s.shakeFrames > 0) {
        s.shakeFrames = Math.max(0, s.shakeFrames - dt);
        const mag = Math.min(6, s.shakeFrames * 0.9);
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      if (bgCtx) {
        ctx.drawImage(bgCanvas, 0, 0, W, H);
      } else {
        ctx.fillStyle = '#04091a';
        ctx.fillRect(0, 0, W, H);
      }

      // =================== 1. AIR HOCKEY 1v1 ===================
      if (gameId === 'duel_hockey' && s.puck) {
        const goalH = H * 0.38;
        const goalTop = H / 2 - goalH / 2;
        const goalBot = H / 2 + goalH / 2;

        // Rink markings
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.25)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(W / 2, 12);
        ctx.lineTo(W / 2, H - 12);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, 54, 0, Math.PI * 2);
        ctx.stroke();

        // Outer border with goal openings
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(12, goalTop);
        ctx.lineTo(12, 12);
        ctx.lineTo(W - 12, 12);
        ctx.lineTo(W - 12, goalTop);
        ctx.moveTo(12, goalBot);
        ctx.lineTo(12, H - 12);
        ctx.lineTo(W - 12, H - 12);
        ctx.lineTo(W - 12, goalBot);
        ctx.stroke();

        // Glowing goals
        ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
        ctx.fillRect(0, goalTop, 14, goalH);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.25)';
        ctx.fillRect(W - 14, goalTop, 14, goalH);

        if (playing) {
          if (s.freezeTimer > 0) {
            s.freezeTimer = Math.max(0, s.freezeTimer - dtMs / 1000);
          } else {
            const mSpeed = 6.8 * curBuffs.speedMult * dt;
            const prevP1X = s.p1.x;
            const prevP1Y = s.p1.y;
            if (keys.KeyA) s.p1.x -= mSpeed;
            if (keys.KeyD) s.p1.x += mSpeed;
            if (keys.KeyW) s.p1.y -= mSpeed;
            if (keys.KeyS) s.p1.y += mSpeed;
            if (ptrs.left.active) {
              s.p1.x += (ptrs.left.x - s.p1.x) * 0.35 * dt;
              s.p1.y += (ptrs.left.y - s.p1.y) * 0.35 * dt;
            }
            s.p1.x = Math.max(34, Math.min(W / 2 - s.p1.r - 4, s.p1.x));
            s.p1.y = Math.max(34, Math.min(H - 34, s.p1.y));
            s.p1.vx = (s.p1.x - prevP1X) / Math.max(0.2, dt);
            s.p1.vy = (s.p1.y - prevP1Y) / Math.max(0.2, dt);

            const prevP2X = s.p2.x;
            const prevP2Y = s.p2.y;
            if (botActive) {
              const tgt = computeHockeyBotTarget(s.puck, s.p2.x, s.p2.y, { width: W, height: H });
              const dx = tgt.x - s.p2.x;
              const dy = tgt.y - s.p2.y;
              const dist = Math.hypot(dx, dy);
              const maxBotStep = 5.4 * dt;
              if (dist > 1) {
                const stepScale = Math.min(1, maxBotStep / dist);
                s.p2.x += dx * stepScale;
                s.p2.y += dy * stepScale;
              }
            } else {
              const p2Spd = 6.8 * dt;
              if (keys.ArrowLeft) s.p2.x -= p2Spd;
              if (keys.ArrowRight) s.p2.x += p2Spd;
              if (keys.ArrowUp) s.p2.y -= p2Spd;
              if (keys.ArrowDown) s.p2.y += p2Spd;
              if (ptrs.right.active) {
                s.p2.x += (ptrs.right.x - s.p2.x) * 0.35 * dt;
                s.p2.y += (ptrs.right.y - s.p2.y) * 0.35 * dt;
              }
            }
            s.p2.x = Math.max(W / 2 + s.p2.r + 4, Math.min(W - 34, s.p2.x));
            s.p2.y = Math.max(34, Math.min(H - 34, s.p2.y));
            s.p2.vx = (s.p2.x - prevP2X) / Math.max(0.2, dt);
            s.p2.vy = (s.p2.y - prevP2Y) / Math.max(0.2, dt);

            // Advance puck + friction
            s.puck.x += s.puck.vx * dt;
            s.puck.y += s.puck.vy * dt;
            s.puck.vx *= Math.pow(0.994, dt);
            s.puck.vy *= Math.pow(0.994, dt);

            // Top / bottom wall bounce
            if (s.puck.y - s.puck.r < 14) {
              s.puck.y = 14 + s.puck.r;
              s.puck.vy = Math.abs(s.puck.vy) * 0.96;
              playTone(360, 0.04, 'sine', 0.03);
            } else if (s.puck.y + s.puck.r > H - 14) {
              s.puck.y = H - 14 - s.puck.r;
              s.puck.vy = -Math.abs(s.puck.vy) * 0.96;
              playTone(360, 0.04, 'sine', 0.03);
            }

            // Left / right side wall bounce outside goal crease
            const goalCheck = checkHockeyGoal(s.puck, { width: W, height: H });
            if (goalCheck.scorer) {
              if (goalCheck.scorer === 1) s.p1Score += 1;
              else s.p2Score += 1;
              s.shakeFrames = 10;
              spawnBurst(
                goalCheck.scorer === 1 ? W - 24 : 24,
                s.puck.y,
                goalCheck.scorer === 1 ? '#fbbf24' : '#38bdf8',
                24
              );
              pushFloatingLabel(
                W / 2,
                H / 2 - 20,
                goalCheck.scorer === 1 ? 'גול לשחקן 1!' : 'גול לשחקן 2!',
                goalCheck.scorer === 1 ? '#fbbf24' : '#38bdf8'
              );
              playTone(goalCheck.scorer === 1 ? 760 : 620, 0.14, 'triangle', 0.07);
              s.puck = {
                x: W / 2,
                y: H / 2,
                vx: (goalCheck.scorer === 1 ? -1 : 1) * 2.8,
                vy: (Math.random() - 0.5) * 2,
                r: 14,
                trail: [],
              };
              s.freezeTimer = 0.55;
              const evalRes = evaluateTwoPlayerMatchResult(s.p1Score, s.p2Score, meta.targetScore);
              if (evalRes.finished && evalRes.winner) {
                finishRound(s, evalRes.winner);
              } else {
                syncHud(s, null);
              }
            } else {
              if (s.puck.x - s.puck.r < 14 && !goalCheck.inGoalY) {
                s.puck.x = 14 + s.puck.r;
                s.puck.vx = Math.abs(s.puck.vx) * 0.96;
              } else if (s.puck.x + s.puck.r > W - 14 && !goalCheck.inGoalY) {
                s.puck.x = W - 14 - s.puck.r;
                s.puck.vx = -Math.abs(s.puck.vx) * 0.96;
              }
            }

            // Mallet collisions
            const c1 = resolveMalletPuckCollision(s.puck, s.p1, 13.5 * Math.min(1.25, curBuffs.powerMult));
            if (c1.hit) {
              s.puck = { ...c1.puck, trail: s.puck.trail };
              s.rally += 1;
              spawnBurst(s.puck.x, s.puck.y, '#fbbf24', 8);
              playTone(540, 0.05, 'triangle', 0.05);
            }
            const c2 = resolveMalletPuckCollision(s.puck, s.p2, 13.5);
            if (c2.hit) {
              s.puck = { ...c2.puck, trail: s.puck.trail };
              s.rally += 1;
              spawnBurst(s.puck.x, s.puck.y, '#38bdf8', 8);
              playTone(480, 0.05, 'triangle', 0.05);
            }
          }
        }

        s.puck.trail.push({ x: s.puck.x, y: s.puck.y });
        if (s.puck.trail.length > 8) s.puck.trail.shift();
        for (let t = 0; t < s.puck.trail.length - 1; t++) {
          ctx.globalAlpha = ((t + 1) / s.puck.trail.length) * 0.28;
          ctx.fillStyle = '#e0f2fe';
          ctx.beginPath();
          ctx.arc(s.puck.trail[t].x, s.puck.trail[t].y, s.puck.r * 0.65, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // Draw mallets + puck
        drawStyledHolik(ctx, { x: s.p1.x, y: s.p1.y, r: s.p1.r }, holik, now, true);
        // P2 Cyan Mallet
        ctx.fillStyle = '#0ea5e9';
        ctx.beginPath();
        ctx.arc(s.p2.x, s.p2.y, s.p2.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = '#082f49';
        ctx.beginPath();
        ctx.arc(s.p2.x, s.p2.y, s.p2.r * 0.38, 0, Math.PI * 2);
        ctx.fill();

        // Neon puck
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(s.puck.x, s.puck.y, s.puck.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // =================== 2. LASER PONG 1v1 ===================
      if (gameId === 'duel_pong' && s.ball) {
        ctx.strokeStyle = 'rgba(168, 85, 247, 0.3)';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 10]);
        ctx.beginPath();
        ctx.moveTo(W / 2, 16);
        ctx.lineTo(W / 2, H - 16);
        ctx.stroke();
        ctx.setLineDash([]);

        if (playing) {
          if (s.p1BoostTimer > 0) s.p1BoostTimer = Math.max(0, s.p1BoostTimer - dtMs / 1000);
          if (s.p2BoostTimer > 0) s.p2BoostTimer = Math.max(0, s.p2BoostTimer - dtMs / 1000);
          s.p1H = s.p1BoostTimer > 0 ? 128 : 88 + curBuffs.magnetBonusPx * 0.3;
          s.p2H = s.p2BoostTimer > 0 ? 128 : 88;

          const p1Spd = 6.6 * curBuffs.speedMult * dt;
          if (keys.KeyW) s.p1Y -= p1Spd;
          if (keys.KeyS) s.p1Y += p1Spd;
          if (ptrs.left.active) s.p1Y += (ptrs.left.y - s.p1Y) * 0.35 * dt;
          s.p1Y = Math.max(s.p1H / 2 + 10, Math.min(H - s.p1H / 2 - 10, s.p1Y));

          if (botActive) {
            const diffY = s.ball.y - s.p2Y;
            s.p2Y += Math.sign(diffY) * Math.min(Math.abs(diffY), 5.3 * dt);
          } else {
            const p2Spd = 6.6 * dt;
            if (keys.ArrowUp) s.p2Y -= p2Spd;
            if (keys.ArrowDown) s.p2Y += p2Spd;
            if (ptrs.right.active) s.p2Y += (ptrs.right.y - s.p2Y) * 0.35 * dt;
          }
          s.p2Y = Math.max(s.p2H / 2 + 10, Math.min(H - s.p2H / 2 - 10, s.p2Y));

          if (s.freezeTimer > 0) {
            s.freezeTimer = Math.max(0, s.freezeTimer - dtMs / 1000);
          } else {
            s.ball.x += s.ball.vx * dt;
            s.ball.y += s.ball.vy * dt;

            if (s.ball.y - s.ball.r < 10) {
              s.ball.y = 10 + s.ball.r;
              s.ball.vy = Math.abs(s.ball.vy);
              playTone(390, 0.04, 'sine', 0.03);
            } else if (s.ball.y + s.ball.r > H - 10) {
              s.ball.y = H - 10 - s.ball.r;
              s.ball.vy = -Math.abs(s.ball.vy);
              playTone(390, 0.04, 'sine', 0.03);
            }

            // P1 Paddle
            if (
              s.ball.vx < 0 &&
              s.ball.x - s.ball.r <= 38 &&
              s.ball.x >= 20 &&
              Math.abs(s.ball.y - s.p1Y) <= s.p1H / 2 + s.ball.r
            ) {
              const bounced = computePongPaddleBounce(s.ball.y, s.p1Y, s.p1H / 2, s.ball.vx, true);
              s.ball.vx = bounced.vx;
              s.ball.vy = bounced.vy;
              s.ball.x = 39 + s.ball.r;
              s.ball.lastTouch = 1;
              s.rally += 1;
              spawnBurst(38, s.ball.y, '#fbbf24', 10);
              playTone(540 + s.rally * 15, 0.05, 'triangle', 0.05);
            }

            // P2 Paddle
            if (
              s.ball.vx > 0 &&
              s.ball.x + s.ball.r >= W - 38 &&
              s.ball.x <= W - 20 &&
              Math.abs(s.ball.y - s.p2Y) <= s.p2H / 2 + s.ball.r
            ) {
              const bounced = computePongPaddleBounce(s.ball.y, s.p2Y, s.p2H / 2, s.ball.vx, false);
              s.ball.vx = bounced.vx;
              s.ball.vy = bounced.vy;
              s.ball.x = W - 39 - s.ball.r;
              s.ball.lastTouch = 2;
              s.rally += 1;
              spawnBurst(W - 38, s.ball.y, '#a855f7', 10);
              playTone(480 + s.rally * 15, 0.05, 'triangle', 0.05);
            }

            // Center Power Orb pickup
            if (s.orb.active && Math.hypot(s.ball.x - s.orb.x, s.ball.y - s.orb.y) < 26) {
              s.orb.active = false;
              s.orb.respawnFrames = 260;
              if (s.orb.kind === 'wide') {
                if (s.ball.lastTouch === 1) s.p1BoostTimer = 6;
                else s.p2BoostTimer = 6;
                pushFloatingLabel(s.orb.x, s.orb.y, 'מחבט ענק!', '#34d399');
              } else {
                s.ball.vx *= 1.18;
                s.ball.vy *= 1.15;
                pushFloatingLabel(s.orb.x, s.orb.y, 'טורבו!', '#22d3ee');
              }
              spawnBurst(s.orb.x, s.orb.y, '#34d399', 16);
              playTone(760, 0.1, 'sine', 0.06);
            }
            if (!s.orb.active) {
              s.orb.respawnFrames -= dt;
              if (s.orb.respawnFrames <= 0) {
                s.orb.active = true;
                s.orb.y = 85 + Math.random() * (H - 170);
                s.orb.kind = Math.random() > 0.5 ? 'wide' : 'turbo';
              }
            }

            // Score out of bounds
            if (s.ball.x < -12 || s.ball.x > W + 12) {
              const scorer: 1 | 2 = s.ball.x > W + 12 ? 1 : 2;
              if (scorer === 1) s.p1Score += 1;
              else s.p2Score += 1;
              s.rally = 0;
              s.shakeFrames = 8;
              pushFloatingLabel(
                W / 2,
                H / 2,
                scorer === 1 ? 'נקודה לשחקן 1!' : 'נקודה לשחקן 2!',
                scorer === 1 ? '#fbbf24' : '#c084fc'
              );
              playTone(680, 0.12, 'triangle', 0.06);
              s.ball = {
                x: W / 2,
                y: H / 2,
                vx: (scorer === 1 ? -1 : 1) * 5.6,
                vy: (Math.random() - 0.5) * 4,
                r: 10,
                lastTouch: scorer,
                trail: [],
              };
              s.freezeTimer = 0.45;
              const res = evaluateTwoPlayerMatchResult(s.p1Score, s.p2Score, meta.targetScore);
              if (res.finished && res.winner) {
                finishRound(s, res.winner);
              } else {
                syncHud(s, null);
              }
            }
          }
        }

        if (s.orb.active) {
          ctx.fillStyle = s.orb.kind === 'wide' ? 'rgba(52, 211, 153, 0.25)' : 'rgba(34, 211, 238, 0.25)';
          ctx.beginPath();
          ctx.arc(s.orb.x, s.orb.y, 18 + Math.sin(now * 0.008) * 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = s.orb.kind === 'wide' ? '#34d399' : '#22d3ee';
          ctx.beginPath();
          ctx.arc(s.orb.x, s.orb.y, 11, 0, Math.PI * 2);
          ctx.fill();
        }

        // Paddles
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.roundRect(24, s.p1Y - s.p1H / 2, 14, s.p1H, 7);
        ctx.fill();

        ctx.fillStyle = '#a855f7';
        ctx.beginPath();
        ctx.roundRect(W - 38, s.p2Y - s.p2H / 2, 14, s.p2H, 7);
        ctx.fill();

        s.ball.trail.push({ x: s.ball.x, y: s.ball.y });
        if (s.ball.trail.length > 9) s.ball.trail.shift();
        for (let t = 0; t < s.ball.trail.length - 1; t++) {
          ctx.globalAlpha = ((t + 1) / s.ball.trail.length) * 0.3;
          ctx.fillStyle = '#22d3ee';
          ctx.beginPath();
          ctx.arc(s.ball.trail[t].x, s.ball.trail[t].y, s.ball.r * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        drawStyledHolik(ctx, { x: s.ball.x, y: s.ball.y, r: s.ball.r + 2 }, holik, now, true);
      }

      // =================== 3. HOLO-TANKS ARENA 1v1 ===================
      if (gameId === 'duel_tanks' && s.t1 && s.t2) {
        ctx.strokeStyle = '#fb7185';
        ctx.lineWidth = 4;
        ctx.strokeRect(12, 12, W - 24, H - 24);

        for (const ob of s.obstacles as RectObstacle[]) {
          ctx.fillStyle = 'rgba(30, 41, 59, 0.92)';
          ctx.strokeStyle = '#6366f1';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.roundRect(ob.x, ob.y, ob.w, ob.h, 8);
          ctx.fill();
          ctx.stroke();
        }

        const hitsObstacle = (tx: number, ty: number, r: number) => {
          if (tx - r < 14 || tx + r > W - 14 || ty - r < 14 || ty + r > H - 14) return true;
          for (const ob of s.obstacles as RectObstacle[]) {
            if (tx + r > ob.x && tx - r < ob.x + ob.w && ty + r > ob.y && ty - r < ob.y + ob.h) {
              return true;
            }
          }
          return false;
        };

        if (playing) {
          // Player 1 movement & fire
          let d1x = 0;
          let d1y = 0;
          if (keys.KeyA) d1x -= 1;
          if (keys.KeyD) d1x += 1;
          if (keys.KeyW) d1y -= 1;
          if (keys.KeyS) d1y += 1;
          if (ptrs.left.active) {
            const dx = ptrs.left.x - s.t1.x;
            const dy = ptrs.left.y - s.t1.y;
            if (Math.hypot(dx, dy) > 10) {
              d1x = dx;
              d1y = dy;
            }
          }
          if (d1x !== 0 || d1y !== 0) {
            const len = Math.hypot(d1x, d1y);
            const nx = (d1x / len) * s.t1.speed * dt;
            const ny = (d1y / len) * s.t1.speed * dt;
            if (!hitsObstacle(s.t1.x + nx, s.t1.y, 17)) s.t1.x += nx;
            if (!hitsObstacle(s.t1.x, s.t1.y + ny, 17)) s.t1.y += ny;
            s.t1.angle = Math.atan2(d1y, d1x);
          }

          if (s.t1.cooldown > 0) s.t1.cooldown -= dt;
          if (s.t1.rapidTimer > 0) s.t1.rapidTimer = Math.max(0, s.t1.rapidTimer - dtMs / 1000);
          if ((keys.Space || keys.KeyF || touchActionRef.current.p1Fire) && s.t1.cooldown <= 0) {
            s.t1.cooldown = s.t1.rapidTimer > 0 ? 14 : 26;
            const spd = 7.4 * Math.min(1.25, curBuffs.powerMult);
            s.bullets.push({
              x: s.t1.x + Math.cos(s.t1.angle) * 22,
              y: s.t1.y + Math.sin(s.t1.angle) * 22,
              vx: Math.cos(s.t1.angle) * spd,
              vy: Math.sin(s.t1.angle) * spd,
              r: 5,
              owner: 1,
              bouncesLeft: 2,
              color: '#fbbf24',
            });
            playTone(620, 0.05, 'triangle', 0.05);
          }

          // Player 2 or Tactical Smart Bot
          if (s.t2.cooldown > 0) s.t2.cooldown -= dt;
          if (s.t2.rapidTimer > 0) s.t2.rapidTimer = Math.max(0, s.t2.rapidTimer - dtMs / 1000);
          let d2x = 0;
          let d2y = 0;
          let botShouldFire = false;
          if (botActive) {
            const dxToP1 = s.t1.x - s.t2.x;
            const dyToP1 = s.t1.y - s.t2.y;
            const distP1 = Math.hypot(dxToP1, dyToP1);
            s.t2.angle = Math.atan2(dyToP1, dxToP1);
            s.t2.aiTimer += dt;
            if (s.t2.aiTimer > 65) {
              s.t2.aiTimer = 0;
              s.t2.aiStrafeDir *= -1;
            }
            const approach = distP1 > 260 ? 0.65 : distP1 < 150 ? -0.55 : 0;
            d2x = (dxToP1 / Math.max(1, distP1)) * approach - (dyToP1 / Math.max(1, distP1)) * s.t2.aiStrafeDir;
            d2y = (dyToP1 / Math.max(1, distP1)) * approach + (dxToP1 / Math.max(1, distP1)) * s.t2.aiStrafeDir;
            if (s.t2.cooldown <= 0) botShouldFire = true;
          } else {
            if (keys.ArrowLeft) d2x -= 1;
            if (keys.ArrowRight) d2x += 1;
            if (keys.ArrowUp) d2y -= 1;
            if (keys.ArrowDown) d2y += 1;
            if (ptrs.right.active) {
              const dx = ptrs.right.x - s.t2.x;
              const dy = ptrs.right.y - s.t2.y;
              if (Math.hypot(dx, dy) > 10) {
                d2x = dx;
                d2y = dy;
              }
            }
          }
          if (d2x !== 0 || d2y !== 0) {
            const len = Math.hypot(d2x, d2y);
            const nx = (d2x / len) * s.t2.speed * dt;
            const ny = (d2y / len) * s.t2.speed * dt;
            if (!hitsObstacle(s.t2.x + nx, s.t2.y, 17)) s.t2.x += nx;
            if (!hitsObstacle(s.t2.x, s.t2.y + ny, 17)) s.t2.y += ny;
            if (!botActive) s.t2.angle = Math.atan2(d2y, d2x);
          }

          if ((keys.Enter || keys.ShiftRight || touchActionRef.current.p2Fire || botShouldFire) && s.t2.cooldown <= 0) {
            s.t2.cooldown = s.t2.rapidTimer > 0 ? 14 : botActive ? 36 : 26;
            s.bullets.push({
              x: s.t2.x + Math.cos(s.t2.angle) * 22,
              y: s.t2.y + Math.sin(s.t2.angle) * 22,
              vx: Math.cos(s.t2.angle) * 7.2,
              vy: Math.sin(s.t2.angle) * 7.2,
              r: 5,
              owner: 2,
              bouncesLeft: 2,
              color: '#38bdf8',
            });
            playTone(510, 0.05, 'triangle', 0.05);
          }

          // Pickup box
          if (s.pickup.active) {
            if (Math.hypot(s.t1.x - s.pickup.x, s.t1.y - s.pickup.y) < 26) {
              if (s.pickup.kind === 'rapid') s.t1.rapidTimer = 6;
              else s.t1.shield = Math.min(2, s.t1.shield + 1);
              s.pickup.active = false;
              s.pickup.respawnTimer = 320;
              spawnBurst(s.pickup.x, s.pickup.y, '#34d399', 14);
              playTone(760, 0.09, 'sine', 0.06);
            } else if (Math.hypot(s.t2.x - s.pickup.x, s.t2.y - s.pickup.y) < 26) {
              if (s.pickup.kind === 'rapid') s.t2.rapidTimer = 6;
              else s.t2.shield = Math.min(2, s.t2.shield + 1);
              s.pickup.active = false;
              s.pickup.respawnTimer = 320;
              spawnBurst(s.pickup.x, s.pickup.y, '#34d399', 14);
              playTone(760, 0.09, 'sine', 0.06);
            }
          } else {
            s.pickup.respawnTimer -= dt;
            if (s.pickup.respawnTimer <= 0) {
              s.pickup.active = true;
              s.pickup.y = s.pickup.y < H / 2 ? H - 52 : 52;
              s.pickup.kind = Math.random() > 0.5 ? 'rapid' : 'shield';
            }
          }

          // Bullets
          for (let i = s.bullets.length - 1; i >= 0; i--) {
            const b = s.bullets[i];
            const res = stepRicochetProjectile(
              b.x,
              b.y,
              b.vx,
              b.vy,
              b.r,
              b.bouncesLeft,
              { width: W, height: H },
              s.obstacles,
              dt
            );
            b.x = res.x;
            b.y = res.y;
            b.vx = res.vx;
            b.vy = res.vy;
            b.bouncesLeft = res.bouncesLeft;
            if (res.bounced) spawnBurst(b.x, b.y, b.color, 5);
            if (res.expired) {
              s.bullets.splice(i, 1);
              continue;
            }

            if (b.owner !== 1 && Math.hypot(b.x - s.t1.x, b.y - s.t1.y) < 20) {
              s.bullets.splice(i, 1);
              s.shakeFrames = 8;
              if (s.t1.shield > 0) {
                s.t1.shield -= 1;
                pushFloatingLabel(s.t1.x, s.t1.y - 20, 'מגן!', '#22d3ee');
              } else {
                s.t1.hp -= 1;
                spawnBurst(s.t1.x, s.t1.y, '#fb7185', 16);
                if (s.t1.hp <= 0) {
                  s.p2Score += 1;
                  pushFloatingLabel(W / 2, H / 2, 'ניצחון נקודה לשחקן 2!', '#38bdf8');
                  const nextEval = evaluateTwoPlayerMatchResult(s.p1Score, s.p2Score, meta.targetScore);
                  if (nextEval.finished && nextEval.winner) {
                    finishRound(s, nextEval.winner);
                    break;
                  }
                  const freshRound = createRoundState(s.round, false, s.p1Score, s.p2Score);
                  simRef.current = freshRound;
                  syncHud(freshRound, null);
                  break;
                }
              }
              playTone(210, 0.12, 'sawtooth', 0.06);
              continue;
            }

            if (b.owner !== 2 && Math.hypot(b.x - s.t2.x, b.y - s.t2.y) < 20) {
              s.bullets.splice(i, 1);
              s.shakeFrames = 8;
              if (s.t2.shield > 0) {
                s.t2.shield -= 1;
                pushFloatingLabel(s.t2.x, s.t2.y - 20, 'מגן!', '#22d3ee');
              } else {
                s.t2.hp -= 1;
                spawnBurst(s.t2.x, s.t2.y, '#fbbf24', 16);
                if (s.t2.hp <= 0) {
                  s.p1Score += 1;
                  pushFloatingLabel(W / 2, H / 2, 'ניצחון נקודה לשחקן 1!', '#fbbf24');
                  const nextEval = evaluateTwoPlayerMatchResult(s.p1Score, s.p2Score, meta.targetScore);
                  if (nextEval.finished && nextEval.winner) {
                    finishRound(s, nextEval.winner);
                    break;
                  }
                  const freshRound = createRoundState(s.round, false, s.p1Score, s.p2Score);
                  simRef.current = freshRound;
                  syncHud(freshRound, null);
                  break;
                }
              }
              playTone(250, 0.12, 'sawtooth', 0.06);
            }
          }
        }

        if (s.pickup.active) {
          ctx.fillStyle = s.pickup.kind === 'rapid' ? '#f59e0b' : '#22d3ee';
          ctx.beginPath();
          ctx.arc(s.pickup.x, s.pickup.y, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 12px "IBM Plex Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(s.pickup.kind === 'rapid' ? '⚡' : '🛡', s.pickup.x, s.pickup.y + 4);
        }

        // Draw Tanks
        const drawTank = (t: any, fill: string, barrel: string, isP1: boolean) => {
          ctx.save();
          ctx.translate(t.x, t.y);
          ctx.rotate(t.angle);
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.roundRect(-16, -13, 32, 26, 6);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = barrel;
          ctx.fillRect(6, -3.5, 19, 7);
          ctx.restore();
          if (isP1) {
            drawStyledHolik(ctx, { x: t.x, y: t.y, r: 9 }, holik, now, true);
          }
          if (t.shield > 0) {
            ctx.strokeStyle = '#22d3ee';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(t.x, t.y, 23, 0, Math.PI * 2);
            ctx.stroke();
          }
        };

        drawTank(s.t1, '#d97706', '#fde047', true);
        drawTank(s.t2, '#0284c7', '#7dd3fc', false);

        for (const b of s.bullets) {
          ctx.fillStyle = b.color;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // =================== 4. TWIN COLLECTOR RUSH 2P ===================
      if (gameId === 'coop_collect' && s.stars) {
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
        ctx.lineWidth = 3;
        ctx.strokeRect(12, 12, W - 24, H - 24);

        if (playing) {
          const sp1 = 4.9 * curBuffs.speedMult * dt;
          if (keys.KeyA) s.p1.x -= sp1;
          if (keys.KeyD) s.p1.x += sp1;
          if (keys.KeyW) s.p1.y -= sp1;
          if (keys.KeyS) s.p1.y += sp1;
          if (ptrs.left.active) {
            s.p1.x += (ptrs.left.x - s.p1.x) * 0.25 * dt;
            s.p1.y += (ptrs.left.y - s.p1.y) * 0.25 * dt;
          }
          s.p1.x = Math.max(26, Math.min(W - 26, s.p1.x));
          s.p1.y = Math.max(26, Math.min(H - 26, s.p1.y));
          if (s.p1.invuln > 0) s.p1.invuln -= dtMs / 1000;

          const sp2 = 4.9 * dt;
          if (botActive) {
            let bestStar = s.stars[0];
            let bestD = Infinity;
            for (const st of s.stars) {
              const d = Math.hypot(st.x - s.p2.x, st.y - s.p2.y) - (st.prism ? 80 : 0);
              if (d < bestD) {
                bestD = d;
                bestStar = st;
              }
            }
            if (bestStar) {
              const ang = Math.atan2(bestStar.y - s.p2.y, bestStar.x - s.p2.x);
              s.p2.x += Math.cos(ang) * sp2 * 0.88;
              s.p2.y += Math.sin(ang) * sp2 * 0.88;
            }
          } else {
            if (keys.ArrowLeft) s.p2.x -= sp2;
            if (keys.ArrowRight) s.p2.x += sp2;
            if (keys.ArrowUp) s.p2.y -= sp2;
            if (keys.ArrowDown) s.p2.y += sp2;
            if (ptrs.right.active) {
              s.p2.x += (ptrs.right.x - s.p2.x) * 0.25 * dt;
              s.p2.y += (ptrs.right.y - s.p2.y) * 0.25 * dt;
            }
          }
          s.p2.x = Math.max(26, Math.min(W - 26, s.p2.x));
          s.p2.y = Math.max(26, Math.min(H - 26, s.p2.y));
          if (s.p2.invuln > 0) s.p2.invuln -= dtMs / 1000;

          const catchRadius = 26 + curBuffs.magnetBonusPx * 0.15;
          for (const st of s.stars) {
            st.phase += 0.06 * dt;
            const d1 = Math.hypot(st.x - s.p1.x, st.y - s.p1.y);
            const d2 = Math.hypot(st.x - s.p2.x, st.y - s.p2.y);
            if (d1 < catchRadius || d2 < 26) {
              const picker = d1 < catchRadius ? 1 : 2;
              const pts = st.prism ? 3 : 1;
              if (picker === 1) s.p1Score += pts;
              else s.p2Score += pts;
              spawnBurst(st.x, st.y, st.prism ? '#e879f9' : '#fbbf24', 12);
              pushFloatingLabel(st.x, st.y - 14, `+${pts}`, picker === 1 ? '#fbbf24' : '#34d399');
              playTone(st.prism ? 820 : 620, 0.07, 'triangle', 0.05);
              st.x = 46 + Math.random() * (W - 92);
              st.y = 46 + Math.random() * (H - 92);
              st.prism = Math.random() < 0.22;

              const evalRes = evaluateTwoPlayerMatchResult(s.p1Score, s.p2Score, meta.targetScore);
              if (evalRes.finished && evalRes.winner) {
                finishRound(s, evalRes.winner);
                break;
              }
            }
          }

          for (const v of s.voids) {
            v.x += v.vx * dt;
            v.y += v.vy * dt;
            if (v.x < 30 || v.x > W - 30) v.vx *= -1;
            if (v.y < 30 || v.y > H - 30) v.vy *= -1;
            if (s.p1.invuln <= 0 && Math.hypot(v.x - s.p1.x, v.y - s.p1.y) < v.r + 14) {
              s.p1Score = Math.max(0, s.p1Score - 1);
              s.p1.invuln = 1.1;
              s.shakeFrames = 7;
              pushFloatingLabel(s.p1.x, s.p1.y - 16, '-1!', '#fb7185');
              playTone(190, 0.12, 'sawtooth', 0.06);
            }
            if (s.p2.invuln <= 0 && Math.hypot(v.x - s.p2.x, v.y - s.p2.y) < v.r + 14) {
              s.p2Score = Math.max(0, s.p2Score - 1);
              s.p2.invuln = 1.1;
              s.shakeFrames = 7;
              pushFloatingLabel(s.p2.x, s.p2.y - 16, '-1!', '#fb7185');
              playTone(190, 0.12, 'sawtooth', 0.06);
            }
          }
        }

        for (const st of s.stars) {
          const pulse = (st.prism ? 12 : 9) + Math.sin(st.phase) * 2;
          ctx.fillStyle = st.prism ? '#e879f9' : '#fbbf24';
          ctx.beginPath();
          ctx.arc(st.x, st.y, pulse, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        for (const v of s.voids) {
          ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
          ctx.beginPath();
          ctx.arc(v.x, v.y, v.r + 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#e11d48';
          ctx.beginPath();
          ctx.arc(v.x, v.y, v.r, 0, Math.PI * 2);
          ctx.fill();
        }

        if (s.p1.invuln <= 0 || Math.floor(now / 90) % 2 === 0) {
          drawStyledHolik(ctx, { x: s.p1.x, y: s.p1.y, r: 16 }, holik, now, true);
        }
        if (s.p2.invuln <= 0 || Math.floor(now / 90) % 2 === 0) {
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.arc(s.p2.x, s.p2.y, 16, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#d1fae5';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(s.p2.x - 5, s.p2.y - 2, 3, 0, Math.PI * 2);
          ctx.arc(s.p2.x + 5, s.p2.y - 2, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Draw Pooled Particles & Floating Labels
      for (const p of particlePoolRef.current) {
        if (!p.active) continue;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.alpha -= p.decay * dt;
        if (p.alpha <= 0) {
          p.active = false;
          continue;
        }
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const lbl of labelPoolRef.current) {
        if (!lbl.active) continue;
        lbl.y += lbl.vy * dt;
        lbl.alpha -= 0.02 * dt;
        if (lbl.alpha <= 0) {
          lbl.active = false;
          continue;
        }
        ctx.globalAlpha = lbl.alpha;
        ctx.fillStyle = lbl.color;
        ctx.font = 'bold 15px "Heebo", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(lbl.text, lbl.x, lbl.y);
      }
      ctx.globalAlpha = 1;

      ctx.restore();

      hudTick++;
      if (hudTick % 6 === 0 && playing) {
        syncHud(s, null);
      }

      if (playing) {
        animId = requestAnimationFrame(step);
      } else {
        idleTimerId = window.setTimeout(() => {
          if (!disposed) animId = requestAnimationFrame(step);
        }, 140);
      }
    };

    animId = requestAnimationFrame(step);
    return () => {
      disposed = true;
      cancelAnimationFrame(animId);
      if (idleTimerId !== null) window.clearTimeout(idleTimerId);
    };
  }, [createRoundState, gameId, meta.targetScore, pushFloatingLabel, spawnBurst, syncHud]);

  const handleCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>, isDown: boolean, isUp = false) => {
    const pos = getScaledCanvasCoords(
      e.clientX,
      e.clientY,
      e.currentTarget.getBoundingClientRect(),
      W,
      H
    );
    const isLeft = pos.x < W / 2;
    if (isUp) {
      pointersRef.current.left.active = false;
      pointersRef.current.right.active = false;
      return;
    }
    if (isDown || pointersRef.current.left.active || pointersRef.current.right.active) {
      if (isLeft) {
        pointersRef.current.left = { active: true, x: pos.x, y: pos.y };
      } else if (!vsBotRef.current) {
        pointersRef.current.right = { active: true, x: pos.x, y: pos.y };
      }
    }
  };

  const togglePause = () => {
    if (phase === 'PLAYING') {
      phaseRef.current = 'PAUSED';
      setPhase('PAUSED');
    } else if (phase === 'PAUSED') {
      phaseRef.current = 'PLAYING';
      setPhase('PLAYING');
    }
  };

  const toggleMute = () => {
    const next = !mutedUi;
    setMuted(next);
    setMutedUi(next);
  };

  const p1Pct = Math.min(100, Math.round((hud.p1Score / meta.targetScore) * 100));
  const p2Pct = Math.min(100, Math.round((hud.p2Score / meta.targetScore) * 100));

  return (
    <div data-testid={`two-player-game-${gameId}`} className={`game-arena-shell space-y-3.5 rounded-2xl border ${meta.accentBorder} p-4 sm:p-5`}>
      {/* Top 2P Scoreboard & Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-testid="btn-toggle-2p-mode"
            onClick={() => setVsBot((prev) => !prev)}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer ${
              vsBot
                ? 'game-btn-indigo min-h-[38px]'
                : 'game-btn-amber min-h-[38px]'
            }`}
          >
            {vsBot ? '🤖 מצב: שחקן נגד בוט חכם' : '👥 מצב: 2 שחקנים (מקלדת / מסך)'}
          </button>
          <span className="text-xs font-mono-tech tabular-nums text-slate-300 font-semibold">
            סיבוב {hud.round} {hud.rally > 2 ? `· ראלי ×${hud.rally}` : ''}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={mutedUi ? 'הפעל צלילים' : 'השתק צלילים'}
            className="game-btn-tactile min-w-[38px] min-h-[38px] px-2.5 rounded-xl text-xs font-bold text-slate-200 cursor-pointer"
          >
            {mutedUi ? '🔇' : '🔊'}
          </button>
          <button
            type="button"
            data-testid="btn-2p-pause"
            onClick={togglePause}
            disabled={phase !== 'PLAYING' && phase !== 'PAUSED'}
            className="game-btn-tactile min-h-[38px] px-3.5 rounded-xl disabled:opacity-40 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
          >
            {phase === 'PAUSED' ? 'המשך ▶' : 'השהה ⏸'}
          </button>
          <button
            type="button"
            onClick={() => startMatch(1, true)}
            className="game-btn-tactile min-h-[38px] px-3.5 rounded-xl border-amber-500/40 text-xs font-bold text-amber-300 cursor-pointer whitespace-nowrap"
          >
            איפוס
          </button>
        </div>
      </div>

      {/* Explicit Goal Banner + Split Score Bars */}
      <div
        data-testid="game-goal-banner"
        className="game-goal-strip game-goal-strip-cyan rounded-xl p-3.5 space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-extrabold text-white">🎯 מטרת הסיבוב: {meta.goalLabel}</span>
          <span className="font-mono-tech tabular-nums font-extrabold text-amber-300">
            שחקן 1: {hud.p1Score} · {vsBot ? 'בוט' : 'שחקן 2'}: {hud.p2Score}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs font-mono-tech tabular-nums">
          <div className="space-y-1">
            <div className="flex justify-between text-amber-300 font-bold">
              <span>שחקן 1 ({activeHolik.name})</span>
              <span>
                {hud.p1Score}/{meta.targetScore} {gameId === 'duel_tanks' ? `· ❤️${hud.p1Hp}` : ''}
              </span>
            </div>
            <div className="game-progress-track h-2.5 rounded-full overflow-hidden">
              <div className="game-progress-fill h-full bg-gradient-to-l from-amber-300 to-amber-500 transition-all" style={{ width: `${p1Pct}%` }} />
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-cyan-300 font-bold">
              <span>{vsBot ? 'בוט חוליק 🤖' : 'שחקן 2'}</span>
              <span>
                {hud.p2Score}/{meta.targetScore} {gameId === 'duel_tanks' ? `· ❤️${hud.p2Hp}` : ''}
              </span>
            </div>
            <div className="game-progress-track h-2.5 rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-l from-cyan-300 to-sky-500 transition-all" style={{ width: `${p2Pct}%` }} />
            </div>
          </div>
        </div>
      </div>

      {/* 2P Canvas Stage */}
      <div className="game-canvas-bezel relative rounded-2xl overflow-hidden">
        <canvas
          ref={canvasRef}
          data-testid={`canvas-2p-${gameId}`}
          onPointerDown={(e) => handleCanvasPointer(e, true, false)}
          onPointerMove={(e) => handleCanvasPointer(e, false, false)}
          onPointerUp={(e) => handleCanvasPointer(e, false, true)}
          onPointerCancel={(e) => handleCanvasPointer(e, false, true)}
          className="w-full aspect-[740/430] min-h-[320px] sm:min-h-[330px] max-h-[450px] block touch-none cursor-crosshair"
        />

        {phase === 'READY' && (
          <div className="game-overlay-backdrop absolute inset-0 flex flex-col items-center justify-center p-3.5 sm:p-5 text-center">
            <div className="game-overlay-dialog w-full max-w-lg rounded-2xl p-4 sm:p-6 space-y-3 sm:space-y-4 border-cyan-400/35">
              <div className="space-y-1">
                <h3 className="text-xl sm:text-2xl font-extrabold text-white">{meta.title}</h3>
                <p className="text-xs sm:text-sm font-bold text-amber-300">{meta.goalLabel}</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5 text-xs text-right">
                <div className="rounded-xl bg-amber-500/12 border border-amber-400/35 px-3 py-2 text-amber-200">
                  <strong>שחקן 1 (זהב):</strong> {meta.p1Controls}
                </div>
                <div className="rounded-xl bg-cyan-500/12 border border-cyan-400/35 px-3 py-2 text-cyan-200">
                  <strong>{vsBot ? 'בוט חכם:' : 'שחקן 2 (ציאן):'}</strong> {vsBot ? 'שליטה אוטומטית מלאה' : meta.p2Controls}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-1">
                <button
                  type="button"
                  data-start="true"
                  data-testid={`btn-start-2p-${gameId}`}
                  onClick={() => {
                    vsBotRef.current = false;
                    setVsBot(false);
                    phaseRef.current = 'PLAYING';
                    setPhase('PLAYING');
                  }}
                  className="game-btn-amber px-5 sm:px-6 py-2.5 rounded-xl font-extrabold text-sm cursor-pointer whitespace-nowrap"
                >
                  התחל 2 שחקנים 👥
                </button>
                <button
                  type="button"
                  data-testid={`btn-start-bot-${gameId}`}
                  onClick={() => {
                    vsBotRef.current = true;
                    setVsBot(true);
                    phaseRef.current = 'PLAYING';
                    setPhase('PLAYING');
                  }}
                  className="game-btn-indigo px-5 sm:px-6 py-2.5 rounded-xl font-extrabold text-sm cursor-pointer whitespace-nowrap"
                >
                  שחק נגד בוט 🤖
                </button>
              </div>
            </div>
          </div>
        )}

        {phase === 'PAUSED' && (
          <div className="game-overlay-backdrop absolute inset-0 flex flex-col items-center justify-center p-3.5 sm:p-5 text-center">
            <div className="game-overlay-dialog w-full max-w-sm rounded-2xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 border-sky-400/35">
              <div className="text-xl sm:text-2xl font-extrabold text-sky-300">המשחק מושהה</div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={togglePause}
                  className="game-btn-emerald px-5 sm:px-6 py-2.5 rounded-xl font-extrabold text-sm cursor-pointer whitespace-nowrap"
                >
                  המשך משחק ▶
                </button>
                <button
                  type="button"
                  onClick={() => startMatch(1, true)}
                  className="game-btn-tactile px-4 sm:px-5 py-2.5 rounded-xl text-white font-bold text-sm cursor-pointer whitespace-nowrap"
                >
                  התחל מחדש 🔄
                </button>
              </div>
            </div>
          </div>
        )}

        {phase === 'ROUND_OVER' && (
          <div className="game-overlay-backdrop absolute inset-0 flex flex-col items-center justify-center p-3.5 sm:p-5 text-center">
            <div className="game-overlay-dialog w-full max-w-md rounded-2xl p-4 sm:p-6 space-y-3.5 sm:space-y-4">
              <div className="text-xl sm:text-2xl font-extrabold text-amber-300">
                {hud.winner === 1
                  ? '🏆 ניצחון לשחקן 1!'
                  : hud.winner === 2
                    ? vsBot
                      ? '🤖 הבוט ניצח בסיבוב!'
                      : '🏆 ניצחון לשחקן 2!'
                    : '🤝 תיקו צמוד!'}
              </div>
              <div className="text-sm text-slate-200 font-mono-tech tabular-nums">
                תוצאה סופית: <strong className="text-amber-300">{hud.p1Score}</strong> —{' '}
                <strong className="text-cyan-300">{hud.p2Score}</strong> · זכיתם בקלונקי השלב!
              </div>
              <button
                type="button"
                data-start="true"
                data-testid={`btn-next-round-2p-${gameId}`}
                onClick={() => startMatch(hud.round + 1, true)}
                className="game-btn-emerald mt-1 px-7 py-2.5 rounded-xl font-extrabold text-sm cursor-pointer whitespace-nowrap"
              >
                סיבוב {hud.round + 1} ▶
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Touch Fire Buttons for Tank Arena */}
      {gameId === 'duel_tanks' && (
        <div className="flex items-center justify-between gap-4 px-2">
          <button
            type="button"
            onPointerDown={() => (touchActionRef.current.p1Fire = true)}
            onPointerUp={() => (touchActionRef.current.p1Fire = false)}
            onPointerLeave={() => (touchActionRef.current.p1Fire = false)}
            onPointerCancel={() => (touchActionRef.current.p1Fire = false)}
            className="game-btn-amber px-5 py-2 rounded-xl font-extrabold text-xs cursor-pointer whitespace-nowrap"
          >
            🔥 ירי שחקן 1 (רווח)
          </button>
          {!vsBot && (
            <button
              type="button"
              onPointerDown={() => (touchActionRef.current.p2Fire = true)}
              onPointerUp={() => (touchActionRef.current.p2Fire = false)}
              onPointerLeave={() => (touchActionRef.current.p2Fire = false)}
              onPointerCancel={() => (touchActionRef.current.p2Fire = false)}
              className="game-btn-tactile border-cyan-400/60 bg-cyan-500/20 px-5 py-2 rounded-xl text-cyan-200 font-extrabold text-xs cursor-pointer whitespace-nowrap"
            >
              🔥 ירי שחקן 2 (Enter)
            </button>
          )}
        </div>
      )}

      {/* Clean single-line control hint */}
      <p className="text-[11px] text-slate-400 text-center">
        שחקן 1: {meta.p1Controls} · {vsBot ? 'יריב: בוט חכם' : `שחקן 2: ${meta.p2Controls}`} · [P] השהיה · [M] השתקה
      </p>
    </div>
  );
};
