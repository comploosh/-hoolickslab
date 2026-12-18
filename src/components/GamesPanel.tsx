import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { HolikDef } from '../types/holik';
import { getMuted, playTone, setMuted } from '../utils/audio';
import {
  aggregateGameBuffs,
  computeStageKlonkReward,
  formatKlonks,
  getHolikAbilitiesForGame,
} from '../utils/holikEconomy';
import {
  bounceParticleOffSegment,
  computeSlingshotVelocity,
  createSeededRng,
  type DailyLeaderboardState,
  DEFAULT_SITE_URL,
  EXTRA_4_GAMES,
  formatShareScoreText,
  GAME_CATALOG,
  generatePortalLayout,
  generateSlingshotLayout,
  getDailyChallengeDateKey,
  getGameMeta,
  HOLIK_PLAYER_NAME_KEY,
  type HolikGameId,
  type HolikGameMode,
  type HolikGamesLeaderboard,
  loadDailyLeaderboard,
  loadLeaderboard,
  MAIN_15_GAMES,
  recordLeaderboardRun,
  saveDailyLeaderboard,
  saveLeaderboard,
  TWO_PLAYER_GAMES,
} from '../utils/holikGames';
import { drawStyledHolik } from '../utils/holikRenderer';
import { getScaledCanvasCoords, getSideMoreGames } from '../utils/miniGamesLogic';
import { GameIcon } from './GameIcon';
import { HolikAvatar } from './HolikAvatar';
import { MinecraftHolikGame } from './MinecraftHolikGame';
import { MiniArcadeGames } from './MiniArcadeGames';
import { type TwoPlayerGameId, TwoPlayerGames } from './TwoPlayerGames';

type GamePhase = 'MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

const TWO_PLAYER_ID_SET = new Set<string>(['duel_hockey', 'duel_pong', 'duel_tanks', 'coop_collect']);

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
  flightFrames: number;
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
  targetsRemaining: number;
  targetsTotal: number;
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
  targetsRemaining: 5,
  targetsTotal: 5,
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

export interface GamesPanelProps {
  activeHolik: HolikDef;
  klonks?: number;
  onEarnStageKlonks?: (gameId: HolikGameId, clearedLevel: number) => void;
  dailyRecordsOverride?: HolikGamesLeaderboard | null;
  onSubmitDailyRun?: (
    dateKey: string,
    gameId: HolikGameId,
    playerName: string,
    score: number,
    level: number
  ) => Promise<void> | void;
  isDailySharedConnected?: boolean;
}

export const GamesPanel: React.FC<GamesPanelProps> = ({
  activeHolik,
  klonks,
  onEarnStageKlonks,
  dailyRecordsOverride,
  onSubmitDailyRun,
  isDailySharedConnected = false,
}) => {
  const [dailyDateKey, setDailyDateKey] = useState<string>(() => getDailyChallengeDateKey());
  const [enteredGame, setEnteredGame] = useState<HolikGameId | null>(null);
  const [showExtraGames, setShowExtraGames] = useState<boolean>(false);
  const [hubFilter, setHubFilter] = useState<'all' | 'two_player'>('all');
  const [mutedUi, setMutedUi] = useState<boolean>(() => getMuted());
  const [selectedGame, setSelectedGame] = useState<HolikGameId>('portal');
  const [gameMode, setGameMode] = useState<HolikGameMode>('classic');
  const [phase, setPhase] = useState<GamePhase>('MENU');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [leaderboard, setLeaderboard] = useState<HolikGamesLeaderboard>(() => loadLeaderboard());
  const [dailyBoard, setDailyBoard] = useState<DailyLeaderboardState>(() =>
    loadDailyLeaderboard(getDailyChallengeDateKey())
  );
  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem(HOLIK_PLAYER_NAME_KEY) : '';
      return saved?.trim() || 'חוקר חוליקים';
    } catch {
      return 'חוקר חוליקים';
    }
  });
  const [lastRunResult, setLastRunResult] = useState<{
    score: number;
    level: number;
    isNewRecord: boolean;
    mode: HolikGameMode;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageSizeRef = useRef({ width: 760, height: 470 });
  const phaseRef = useRef<GamePhase>('MENU');
  const selectedGameRef = useRef<HolikGameId>('portal');
  const gameModeRef = useRef<HolikGameMode>('classic');
  const playerNameRef = useRef<string>(playerName);
  const activeHolikRef = useRef<HolikDef>(activeHolik);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onEarnStageKlonksRef = useRef(onEarnStageKlonks);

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
    dailyRng: Math.random as () => number,
    // Portal state
    portalHoliks: [] as PortalHolik[],
    barriers: [] as PortalBarrier[],
    staticWalls: [] as PortalBarrier[],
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
    targetsTotal: 5,
    slingshotBumper: { x1: 370, y1: 180, x2: 370, y2: 310 },
  });

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    selectedGameRef.current = selectedGame;
  }, [selectedGame]);

  useEffect(() => {
    gameModeRef.current = gameMode;
  }, [gameMode]);

  useEffect(() => {
    playerNameRef.current = playerName;
  }, [playerName]);

  useEffect(() => {
    activeHolikRef.current = activeHolik;
  }, [activeHolik]);

  useEffect(() => {
    onEarnStageKlonksRef.current = onEarnStageKlonks;
  }, [onEarnStageKlonks]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const syncDailyDateKey = useCallback(() => {
    const latestKey = getDailyChallengeDateKey();
    if (latestKey !== dailyDateKey) {
      setDailyDateKey(latestKey);
      setDailyBoard(loadDailyLeaderboard(latestKey));
    }
    return latestKey;
  }, [dailyDateKey]);

  useEffect(() => {
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return;
      syncDailyDateKey();
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [syncDailyDateKey]);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
    }, 3000);
  }, []);

  const handleStageCleared = useCallback(
    (gameId: HolikGameId, clearedLevel: number) => {
      const buffs = aggregateGameBuffs(activeHolikRef.current, gameId);
      const reward = computeStageKlonkReward(clearedLevel, buffs.klonkBonusPct);
      onEarnStageKlonksRef.current?.(gameId, clearedLevel);
      showToast(`🎉 עברת שלב ${clearedLevel}! קיבלת +${formatKlonks(reward)}`);
    },
    [showToast]
  );

  const handleStageClearedRef = useRef(handleStageCleared);
  useEffect(() => {
    handleStageClearedRef.current = handleStageCleared;
  }, [handleStageCleared]);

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

  const setupSlingshotStage = useCallback(
    (lvl: number, width: number, height: number, mode: HolikGameMode) => {
      const eng = engineRef.current;
      eng.slingAnchorX = Math.max(85, Math.min(150, width * 0.17));
      eng.slingAnchorY = Math.max(210, height * 0.72);
      eng.slingPullX = eng.slingAnchorX;
      eng.slingPullY = eng.slingAnchorY;
      eng.slingPulling = false;
      eng.projectile = null;

      const layout = generateSlingshotLayout(
        lvl,
        width,
        height,
        mode === 'daily' ? dailyDateKey : null
      );
      eng.targets = layout.targets.map((t) => ({ ...t }));
      eng.targetsTotal = Math.max(1, eng.targets.length);
      eng.slingshotBumper = { ...layout.bumper };
    },
    [dailyDateKey]
  );

  const setupPortalLevel = useCallback(
    (lvl: number, width: number, height: number, mode: HolikGameMode) => {
      const eng = engineRef.current;
      const layout = generatePortalLayout(
        lvl,
        width,
        height,
        mode === 'daily' ? dailyDateKey : null
      );
      eng.portalHoliks = [];
      eng.spawnTimer = 350;
      eng.portalX = layout.portalX;
      eng.portalY = layout.portalY;
      eng.portalR = layout.portalR;
      eng.portalProgress = 0;
      eng.portalQuota = layout.portalQuota;
      eng.voids = layout.voids.map((v) => ({ ...v }));
      eng.staticWalls = layout.staticWalls.map((w) => ({ ...w }));
    },
    [dailyDateKey]
  );

  const activeDailyEntries = dailyRecordsOverride ?? dailyBoard.entries;

  const finishGame = useCallback(
    (finalScore: number, finalLevel: number) => {
      if (phaseRef.current !== 'PLAYING') return;
      phaseRef.current = 'GAME_OVER';
      setPhase('GAME_OVER');

      const gameId = selectedGameRef.current;
      const mode = gameModeRef.current;
      const cleanName = playerNameRef.current.trim() || 'חוקר חוליקים';

      if (mode === 'daily') {
        const { next, isNewRecord } = recordLeaderboardRun(
          dailyBoard.entries,
          gameId,
          finalScore,
          finalLevel,
          dailyDateKey,
          cleanName
        );
        const updatedDaily: DailyLeaderboardState = { dateKey: dailyDateKey, entries: next };
        setDailyBoard(updatedDaily);
        saveDailyLeaderboard(updatedDaily);
        if (onSubmitDailyRun && finalScore > 0) {
          void onSubmitDailyRun(dailyDateKey, gameId, cleanName, Math.floor(finalScore), finalLevel);
        }
        setLastRunResult({
          score: Math.floor(finalScore),
          level: finalLevel,
          isNewRecord,
          mode,
        });
        playTone(isNewRecord ? 740 : 340, 0.22, isNewRecord ? 'triangle' : 'sine', 0.08);
        return;
      }

      const { next, isNewRecord } = recordLeaderboardRun(
        leaderboard,
        gameId,
        finalScore,
        finalLevel
      );
      setLeaderboard(next);
      saveLeaderboard(next);
      setLastRunResult({
        score: Math.floor(finalScore),
        level: finalLevel,
        isNewRecord,
        mode,
      });
      playTone(isNewRecord ? 740 : 340, 0.22, isNewRecord ? 'triangle' : 'sine', 0.08);
    },
    [dailyBoard.entries, dailyDateKey, leaderboard, onSubmitDailyRun]
  );

  const recordExternalRun = useCallback(
    (gameId: HolikGameId, finalScore: number, finalLevel: number, finalize = true) => {
      const nextScore = Math.floor(finalScore);
      setHud((h) =>
        h.score === nextScore && h.level === finalLevel
          ? h
          : { ...h, score: nextScore, level: finalLevel }
      );
      if (!finalize || finalScore <= 0) return;
      const mode = gameModeRef.current;
      const cleanName = playerNameRef.current.trim() || 'חוקר חוליקים';
      if (mode === 'daily') {
        const { next } = recordLeaderboardRun(
          dailyBoard.entries,
          gameId,
          finalScore,
          finalLevel,
          dailyDateKey,
          cleanName
        );
        const updatedDaily: DailyLeaderboardState = { dateKey: dailyDateKey, entries: next };
        setDailyBoard(updatedDaily);
        saveDailyLeaderboard(updatedDaily);
        if (onSubmitDailyRun) {
          void onSubmitDailyRun(dailyDateKey, gameId, cleanName, Math.floor(finalScore), finalLevel);
        }
      } else {
        const { next } = recordLeaderboardRun(leaderboard, gameId, finalScore, finalLevel);
        setLeaderboard(next);
        saveLeaderboard(next);
      }
    },
    [dailyBoard.entries, dailyDateKey, leaderboard, onSubmitDailyRun]
  );

  const startGame = useCallback(
    (overrideGame?: HolikGameId) => {
      const activeDateKey = syncDailyDateKey();
      const gameId = overrideGame ?? selectedGame;
      const mode = gameModeRef.current;
      if (overrideGame) {
        setSelectedGame(overrideGame);
        selectedGameRef.current = overrideGame;
      }
      const parentEl = canvasRef.current?.parentElement;
      if (parentEl) {
        const rect = parentEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          stageSizeRef.current = {
            width: Math.max(300, Math.floor(rect.width)),
            height: Math.max(360, Math.floor(rect.height)),
          };
        }
      }
      const { width, height } = stageSizeRef.current;
      const eng = engineRef.current;
      const buffs = aggregateGameBuffs(activeHolikRef.current, gameId);

      eng.score = 0;
      eng.level = 1;
      eng.combo = 1;
      eng.lives = 5 + buffs.extraLives;
      eng.timeLeft = 50 + buffs.bonusTimeSec;
      eng.shots = 8 + Math.floor((buffs.powerMult - 1) * 5);
      eng.magnetTimer = gameId === 'catcher' && buffs.magnetBonusPx > 0 ? 3 + buffs.magnetBonusPx * 0.08 : 0;
      eng.sparks = [];
      eng.notices = [];
      eng.shakeFrames = 0;
      eng.portalHoliks = [];
      eng.barriers = [];
      eng.staticWalls = [];
      eng.voids = [];
      eng.dragStart = null;
      eng.dragCurr = null;
      eng.slingPulling = false;
      eng.projectile = null;
      eng.keysDown = { left: false, right: false };
      eng.drops = [];
      eng.dropTimer = gameId === 'catcher' ? 780 : 0;
      eng.basketX = width / 2;
      eng.basketTargetX = width / 2;
      eng.dailyRng =
        mode === 'daily'
          ? createSeededRng(`${activeDateKey}:${gameId}:stream`)
          : Math.random;

      if (gameId === 'portal') {
        setupPortalLevel(1, width, height, mode);
        if (mode === 'classic') {
          eng.barriers = [
            {
              x1: width * 0.2,
              y1: height * 0.56,
              x2: width * 0.42,
              y2: height * 0.68,
            },
          ];
        }
      } else if (gameId === 'slingshot') {
        setupSlingshotStage(1, width, height, mode);
      }

      setHud({
        score: 0,
        level: 1,
        combo: 1,
        lives: eng.lives,
        timeLeft: eng.timeLeft,
        shots: eng.shots,
        portalProgress: 0,
        portalQuota: eng.portalQuota,
        targetsRemaining: eng.targets.length,
        targetsTotal: Math.max(1, eng.targetsTotal),
        magnetActive: eng.magnetTimer > 0,
      });
      setLastRunResult(null);
      phaseRef.current = 'PLAYING';
      setPhase('PLAYING');
      playTone(580, 0.1, 'triangle', 0.07);
    },
    [selectedGame, setupPortalLevel, setupSlingshotStage, syncDailyDateKey]
  );

  // Sync canvas dimensions cleanly whenever physics arena is shown
  useEffect(() => {
    if (!enteredGame || (selectedGame !== 'portal' && selectedGame !== 'catcher' && selectedGame !== 'slingshot')) {
      return;
    }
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
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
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

    let resizeRafId = 0;
    const scheduleResize = () => {
      if (resizeRafId) return;
      resizeRafId = requestAnimationFrame(() => {
        resizeRafId = 0;
        resize();
      });
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleResize) : null;
    ro?.observe(canvas.parentElement);
    window.addEventListener('resize', scheduleResize);

    return () => {
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      ro?.disconnect();
      window.removeEventListener('resize', scheduleResize);
    };
  }, [enteredGame, selectedGame]);

  // Keyboard bindings for Catcher (scoped cleanly to PLAYING state & non-input focus)
  useEffect(() => {
    const clearTransientControls = () => {
      engineRef.current.keysDown.left = false;
      engineRef.current.keysDown.right = false;
      engineRef.current.dragStart = null;
      engineRef.current.dragCurr = null;
      engineRef.current.slingPulling = false;
    };

    if (phase !== 'PLAYING') {
      clearTransientControls();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement?.tagName ?? '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const curGame = selectedGameRef.current;
      const isPhysics = curGame === 'portal' || curGame === 'catcher' || curGame === 'slingshot';
      if (isPhysics && (e.code === 'KeyP' || e.code === 'Escape')) {
        if (phaseRef.current === 'PLAYING') {
          phaseRef.current = 'PAUSED';
          setPhase('PAUSED');
        } else if (phaseRef.current === 'PAUSED') {
          phaseRef.current = 'PLAYING';
          setPhase('PLAYING');
        }
        return;
      }
      if (isPhysics && e.code === 'KeyM') {
        const nextMuted = !getMuted();
        setMuted(nextMuted);
        setMutedUi(nextMuted);
        return;
      }

      if (phaseRef.current !== 'PLAYING') return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.code === 'KeyA') {
        if (selectedGameRef.current === 'catcher') e.preventDefault();
        engineRef.current.keysDown.left = true;
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D' || e.code === 'KeyD') {
        if (selectedGameRef.current === 'catcher') e.preventDefault();
        engineRef.current.keysDown.right = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.code === 'KeyA') {
        engineRef.current.keysDown.left = false;
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D' || e.code === 'KeyD') {
        engineRef.current.keysDown.right = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearTransientControls);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearTransientControls);
    };
  }, [phase]);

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
      const mode = gameModeRef.current;
      const rng = mode === 'daily' ? eng.dailyRng : Math.random;
      const currentHolik = activeHolikRef.current;
      const buffs = aggregateGameBuffs(currentHolik, gameId);

      ctx.clearRect(0, 0, width, height);
      ctx.save();

      // Atmospheric deep-space stars for crisp arcade depth
      ctx.fillStyle = 'rgba(226, 232, 240, 0.25)';
      for (let st = 0; st < 28; st++) {
        const sx = ((st * 137 + Math.floor(now * 0.012 * ((st % 3) + 1))) % width);
        const sy = (st * 89 + 23) % height;
        ctx.fillRect(sx, sy, st % 4 === 0 ? 2 : 1.2, st % 4 === 0 ? 2 : 1.2);
      }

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
            x: emitX + (rng() - 0.5) * 10,
            y: emitY + 10,
            vx: 1.5 + rng() * 1.4,
            vy: 0.4 + rng() * 0.8,
            r: 7,
            color: colors[Math.floor(rng() * colors.length)],
            trail: [],
            bounces: 0,
          });
        }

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

        // Fixed Daily Challenge obstacle walls
        for (const wall of eng.staticWalls) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(wall.x1, wall.y1);
          ctx.lineTo(wall.x2, wall.y2);
          ctx.strokeStyle = 'rgba(251, 146, 60, 0.28)';
          ctx.lineWidth = 10;
          ctx.lineCap = 'round';
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(wall.x1, wall.y1);
          ctx.lineTo(wall.x2, wall.y2);
          ctx.strokeStyle = '#fb923c';
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.restore();
        }

        // Player energy barriers
        for (const bar of eng.barriers) {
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

        const allWalls = [...eng.staticWalls, ...eng.barriers];
        for (let i = eng.portalHoliks.length - 1; i >= 0; i--) {
          const h = eng.portalHoliks[i];
          if (!h) continue;
          h.vy += 0.14 * dt;
          h.x += h.vx * dt;
          h.y += h.vy * dt;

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

          for (const bar of allWalls) {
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

          const dxPortal = eng.portalX - h.x;
          const dyPortal = eng.portalY - h.y;
          const distPortal = Math.hypot(dxPortal, dyPortal);
          if (buffs.magnetBonusPx > 0 && distPortal > 1 && distPortal < eng.portalR + 85 + buffs.magnetBonusPx) {
            h.vx += (dxPortal / distPortal) * 0.09 * dt;
            h.vy += (dyPortal / distPortal) * 0.09 * dt;
          }

          drawStyledHolik(
            ctx,
            { x: h.x, y: h.y, r: h.r + 1.5, vx: h.vx, vy: h.vy, seed: i },
            currentHolik,
            now,
            true
          );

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

          if (distPortal < eng.portalR + h.r * 0.6) {
            const bounceBonus = 1 + Math.min(3, h.bounces) * 0.5;
            const gained = Math.round(15 * eng.level * bounceBonus * buffs.scoreMult);
            eng.score += gained;
            eng.combo = Math.min(5, eng.combo + 1);
            eng.portalProgress += 1;
            spawnSparks(eng.portalX, eng.portalY, '#fbbf24', 14);
            pushNotice(eng.portalX, eng.portalY - 24, `+${gained}`, '#fde68a');
            playTone(620 + eng.combo * 55, 0.09, 'triangle', 0.06);
            eng.portalHoliks.splice(i, 1);

            if (eng.portalProgress >= eng.portalQuota) {
              const clearedStage = eng.level;
              eng.level += 1;
              eng.timeLeft = Math.min(65, eng.timeLeft + 10);
              eng.score += Math.round(100 * eng.level * buffs.scoreMult);
              pushNotice(width / 2, height * 0.3, `שלב ${eng.level}! +10 שנ׳`, '#34d399');
              spawnSparks(eng.portalX, eng.portalY, '#34d399', 26);
              setupPortalLevel(eng.level, width, height, mode);
              playTone(880, 0.16, 'triangle', 0.07);
              handleStageClearedRef.current('portal', clearedStage);
              break;
            }
            continue;
          }

          if (h.y - h.r > height + 10) {
            eng.portalHoliks.splice(i, 1);
          }
        }
      }

      // ================= GAME 2: CATCHER =================
      if (gameId === 'catcher') {
        const keySpeed = 9.5 * buffs.speedMult * dt;
        if (eng.keysDown.left) eng.basketTargetX -= keySpeed;
        if (eng.keysDown.right) eng.basketTargetX += keySpeed;

        const baseW = 96 + buffs.magnetBonusPx * 0.7;
        const activeBasketW = eng.magnetTimer > 0 ? baseW + 46 : baseW;
        eng.basketWidth += (activeBasketW - eng.basketWidth) * 0.15 * dt;
        const halfW = eng.basketWidth / 2;
        eng.basketTargetX = Math.max(halfW + 10, Math.min(width - halfW - 10, eng.basketTargetX));
        eng.basketX += (eng.basketTargetX - eng.basketX) * Math.min(1, 0.28 * dt);
        const basketY = height - 42;

        if (eng.magnetTimer > 0) {
          eng.magnetTimer = Math.max(0, eng.magnetTimer - dtMs / 1000);
        }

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

        eng.dropTimer += dtMs;
        const spawnInterval = Math.max(320, 920 - eng.level * 75);
        if (eng.dropTimer >= spawnInterval) {
          eng.dropTimer = 0;
          const roll = rng();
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
            x: 34 + rng() * (width - 68),
            y: -18,
            vx: (rng() - 0.5) * 1.4,
            vy: 2.1 + eng.level * 0.38 + rng() * 1.1,
            r: kind === 'rainbow' ? 12 : kind === 'void' ? 11 : 9.5,
            kind,
            color,
            wobblePhase: rng() * Math.PI * 2,
            trail: [],
          });
        }

        for (let i = eng.drops.length - 1; i >= 0; i--) {
          const d = eng.drops[i];
          if (!d) continue;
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

          if (d.kind === 'void') {
            drawLivingHolik(ctx, d.x, d.y, d.r, d.color, d.vx, d.vy, true);
          } else {
            drawStyledHolik(
              ctx,
              { x: d.x, y: d.y, r: d.r + 1.5, vx: d.vx, vy: d.vy, seed: i },
              currentHolik,
              now,
              true
            );
          }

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
              const pts = Math.round(basePts * eng.combo * buffs.scoreMult);
              eng.score += pts;
              eng.combo = Math.min(5, eng.combo + 1);
              if (d.kind === 'rainbow') {
                eng.magnetTimer = 4.2 + buffs.magnetBonusPx * 0.05;
                eng.lives = Math.min(5 + buffs.extraLives, eng.lives + 1);
                pushNotice(d.x, basketY - 26, `מגנט +${pts}!`, '#e879f9');
              } else {
                pushNotice(d.x, basketY - 22, `+${pts}`, d.color);
              }
              spawnSparks(d.x, basketY - 6, d.color, 14);
              playTone(540 + eng.combo * 70, 0.08, 'triangle', 0.06);

              const nextLevel = 1 + Math.floor(eng.score / 180);
              if (nextLevel > eng.level) {
                const clearedStage = eng.level;
                eng.level = nextLevel;
                pushNotice(width / 2, height * 0.35, `שלב ${eng.level}! מהירות עלתה`, '#fbbf24');
                playTone(840, 0.14, 'triangle', 0.07);
                handleStageClearedRef.current('catcher', clearedStage);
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

        if (!eng.projectile) {
          const pullInfo = computeSlingshotVelocity(ax, ay, eng.slingPullX, eng.slingPullY);
          const drawX = eng.slingPulling ? pullInfo.clampedX : ax;
          const drawY = eng.slingPulling ? pullInfo.clampedY : ay;

          if (eng.slingPulling && pullInfo.powerRatio > 0.08) {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(ax - 8, ay - 6);
            ctx.lineTo(drawX, drawY);
            ctx.lineTo(ax + 8, ay + 6);
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = 3;
            ctx.stroke();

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

          drawStyledHolik(
            ctx,
            { x: drawX, y: drawY, r: 12, vx: pullInfo.vx, vy: pullInfo.vy },
            currentHolik,
            now,
            true
          );
        }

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

          if (eng.projectile) {
          const pr = eng.projectile;
          pr.flightFrames += dt;
          pr.vy += 0.28 * dt;
          pr.vx *= Math.pow(0.996, dt);
          pr.vy *= Math.pow(0.996, dt);
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;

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
            pr.bounces += 1;
            spawnSparks(pr.x, pr.y, '#818cf8', 8);
            playTone(390, 0.05, 'sine', 0.04);
          }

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
                const pts = Math.round(
                  (tgt.kind === 'bonus' ? 100 : tgt.kind === 'cyan' ? 60 : 35) *
                    eng.combo *
                    buffs.scoreMult
                );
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
          drawStyledHolik(
            ctx,
            { x: pr.x, y: pr.y, r: pr.r + 1, vx: pr.vx, vy: pr.vy },
            currentHolik,
            now,
            true
          );

          if (eng.targets.length === 0) {
            const clearedStage = eng.level;
            eng.level += 1;
            eng.shots += 2;
            const bonus = Math.round(100 * eng.level * buffs.scoreMult);
            eng.score += bonus;
            pushNotice(width / 2, height * 0.32, `שלב ${eng.level}! +${bonus} ו־+2 כדורים`, '#34d399');
            spawnSparks(pr.x, pr.y, '#34d399', 26);
            setupSlingshotStage(eng.level, width, height, mode);
            playTone(860, 0.16, 'triangle', 0.07);
            handleStageClearedRef.current('slingshot', clearedStage);
          } else {
            const speed = Math.hypot(pr.vx, pr.vy);
            if (speed < 0.75 && pr.y + pr.r >= height - 6) {
              pr.idleFrames += dt;
            } else {
              pr.idleFrames = 0;
            }
            if (pr.idleFrames > 14 || pr.bounces > 8 || pr.flightFrames > 260) {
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

      // ================= SHARED FX =================
      for (let s = eng.sparks.length - 1; s >= 0; s--) {
        const sp = eng.sparks[s];
        if (!sp) continue;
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
        if (!nt) continue;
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
      if (hudSyncAccum >= 100) {
        hudSyncAccum = 0;
        const nextTime = Math.ceil(eng.timeLeft);
        const nextMagnet = eng.magnetTimer > 0;
        const nextTargetsRemaining = eng.targets.length;
        const nextTargetsTotal = Math.max(1, eng.targetsTotal);
        setHud((prev) => {
          if (
            prev.score === eng.score &&
            prev.level === eng.level &&
            prev.combo === eng.combo &&
            prev.lives === eng.lives &&
            prev.timeLeft === nextTime &&
            prev.shots === eng.shots &&
            prev.portalProgress === eng.portalProgress &&
            prev.portalQuota === eng.portalQuota &&
            prev.targetsRemaining === nextTargetsRemaining &&
            prev.targetsTotal === nextTargetsTotal &&
            prev.magnetActive === nextMagnet
          ) {
            return prev;
          }
          return {
            score: eng.score,
            level: eng.level,
            combo: eng.combo,
            lives: eng.lives,
            timeLeft: nextTime,
            shots: eng.shots,
            portalProgress: eng.portalProgress,
            portalQuota: eng.portalQuota,
            targetsRemaining: nextTargetsRemaining,
            targetsTotal: nextTargetsTotal,
            magnetActive: nextMagnet,
          };
        });
      }

      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [phase, finishGame, pushNotice, setupPortalLevel, setupSlingshotStage, spawnSparks]);

  const getPointerCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const { width, height } = stageSizeRef.current;
    return getScaledCanvasCoords(e.clientX, e.clientY, rect, width, height);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phase !== 'PLAYING') return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without pointer capture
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
        const maxBarriers = gameModeRef.current === 'daily' ? 3 : 4;
        if (eng.barriers.length >= maxBarriers) {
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
      const buffs = aggregateGameBuffs(activeHolikRef.current, 'slingshot');
      const pull = computeSlingshotVelocity(
        eng.slingAnchorX,
        eng.slingAnchorY,
        eng.slingPullX,
        eng.slingPullY,
        95,
        0.165 * Math.min(1.3, buffs.powerMult)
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
          flightFrames: 0,
        };
        playTone(620, 0.09, 'triangle', 0.07);
      }
    }
  };

  const handleCanvasPointerCancel = () => {
    const eng = engineRef.current;
    eng.dragStart = null;
    eng.dragCurr = null;
    eng.slingPulling = false;
    eng.slingPullX = eng.slingAnchorX;
    eng.slingPullY = eng.slingAnchorY;
  };

  const handleShareScore = async (
    gameId: HolikGameId,
    score: number,
    modeOverride: HolikGameMode = gameMode
  ) => {
    const meta = getGameMeta(gameId);
    const siteUrl =
      typeof window !== 'undefined' && window.location.origin.startsWith('http')
        ? window.location.origin
        : DEFAULT_SITE_URL;
    const shareText = formatShareScoreText(gameId, score, siteUrl, modeOverride, dailyDateKey);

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

  const handleEnterGame = (gameId: HolikGameId) => {
    setSelectedGame(gameId);
    selectedGameRef.current = gameId;
    setEnteredGame(gameId);
    setShowExtraGames(false);
    phaseRef.current = 'MENU';
    setPhase('MENU');
    setLastRunResult(null);
    setConfirmReset(false);
    setHud(INITIAL_HUD);
    playTone(560, 0.06, 'triangle', 0.05);
  };

  const handleBackToHub = () => {
    phaseRef.current = 'MENU';
    setPhase('MENU');
    setEnteredGame(null);
    setLastRunResult(null);
    setConfirmReset(false);
    playTone(420, 0.05, 'sine', 0.04);
  };

  const handleSelectMode = (nextMode: HolikGameMode) => {
    if (nextMode === 'daily') {
      syncDailyDateKey();
    }
    if (nextMode === gameMode) return;
    setGameMode(nextMode);
    gameModeRef.current = nextMode;
    phaseRef.current = 'MENU';
    setPhase('MENU');
    setLastRunResult(null);
    setConfirmReset(false);
    setHud(INITIAL_HUD);
    playTone(nextMode === 'daily' ? 660 : 520, 0.06, 'triangle', 0.05);
  };

  const handleResetGameLeaderboard = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    if (gameMode === 'daily') {
      const nextEntries: HolikGamesLeaderboard = {
        ...dailyBoard.entries,
        [selectedGame]: { bestScore: 0, gamesPlayed: 0, topRuns: [] },
      };
      const updated = { dateKey: dailyDateKey, entries: nextEntries };
      setDailyBoard(updated);
      saveDailyLeaderboard(updated);
    } else {
      const next: HolikGamesLeaderboard = {
        ...leaderboard,
        [selectedGame]: { bestScore: 0, gamesPlayed: 0, topRuns: [] },
      };
      setLeaderboard(next);
      saveLeaderboard(next);
    }
    setConfirmReset(false);
    showToast('טבלת השיאים למשחק אופסה');
  };

  const activeMeta = getGameMeta(selectedGame);
  const currentBoards = gameMode === 'daily' ? activeDailyEntries : leaderboard;
  const activeBoard = currentBoards[selectedGame];
  const activeGameAbilities = getHolikAbilitiesForGame(activeHolik, selectedGame);

  return (
    <section
      id="panel-games"
      aria-label="משחקי חוליק"
      className="game-screen-enter flex flex-col gap-5"
    >
      {/* HUB VIEW: 15 Rounded-Square Tiles + Corner "עוד משחקים" (4 games) */}
      {enteredGame === null ? (
        <div className="games-hub-stage relative flex flex-col gap-5">
          {/* Hub Top Command Bar + Corner Extra Games Button */}
          <div className="relative z-30 game-command-bar rounded-2xl p-4 sm:px-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2.5 px-1">
                <div className="game-icon-pedestal p-1.5 rounded-xl shrink-0">
                  <HolikAvatar holik={activeHolik} size={34} />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-white leading-tight">
                    {activeHolik.name}
                  </div>
                  <div className="text-[11px] text-amber-300/90 font-medium">
                    {activeHolik.abilities.length > 0
                      ? `יכולות ב-${activeHolik.abilities.length} משחקים`
                      : 'חוליק חינמי · קנו חוליקים ליכולות!'}
                  </div>
                </div>
              </div>

              <div
                role="tablist"
                aria-label="מצב משחק"
                className="game-segmented-rail inline-flex items-center gap-1 p-1 rounded-xl"
              >
                <button
                  id="mode-classic"
                  type="button"
                  role="tab"
                  aria-selected={gameMode === 'classic'}
                  onClick={() => handleSelectMode('classic')}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    gameMode === 'classic'
                      ? 'bg-gradient-to-b from-amber-400 to-amber-500 text-slate-950 shadow-md shadow-amber-500/25'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  🎮 מצב חופשי
                </button>
                <button
                  id="mode-daily"
                  type="button"
                  role="tab"
                  aria-selected={gameMode === 'daily'}
                  onClick={() => handleSelectMode('daily')}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    gameMode === 'daily'
                      ? 'bg-gradient-to-l from-amber-400 to-orange-500 text-slate-950 shadow-md shadow-orange-500/25'
                      : 'text-amber-200/90 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  📅 אתגר יומי
                </button>
              </div>

              <div
                role="tablist"
                aria-label="סינון קטגוריה"
                className="game-segmented-rail inline-flex items-center gap-1 p-1 rounded-xl"
              >
                <button
                  id="filter-all-games"
                  type="button"
                  role="tab"
                  aria-selected={hubFilter === 'all'}
                  onClick={() => setHubFilter('all')}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    hubFilter === 'all'
                      ? 'bg-gradient-to-b from-sky-400 to-sky-500 text-slate-950 shadow-md shadow-sky-500/25'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  הכל ({GAME_CATALOG.length - EXTRA_4_GAMES.length})
                </button>
                <button
                  id="filter-two-player"
                  type="button"
                  role="tab"
                  aria-selected={hubFilter === 'two_player'}
                  onClick={() => setHubFilter('two_player')}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    hubFilter === 'two_player'
                      ? 'bg-gradient-to-b from-cyan-300 to-cyan-400 text-slate-950 shadow-md shadow-cyan-500/25'
                      : 'text-cyan-200 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  👥 לשניים ({TWO_PLAYER_GAMES.length})
                </button>
              </div>
            </div>

            {/* Corner Button: עוד משחקים (4) + Klonks Balance */}
            <div className="flex flex-wrap items-center gap-3">
              {typeof klonks === 'number' && (
                <div
                  data-testid="games-klonks-balance"
                  className="text-amber-200 text-xs sm:text-sm font-extrabold font-mono-tech tabular-nums px-2"
                >
                  🪙 {formatKlonks(klonks)}
                </div>
              )}
              <button
                id="btn-extra-games"
                type="button"
                aria-expanded={showExtraGames}
                onClick={() => {
                  setShowExtraGames((prev) => !prev);
                  playTone(540, 0.05, 'sine', 0.04);
                }}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold whitespace-nowrap cursor-pointer flex items-center gap-2 ${
                  showExtraGames
                    ? 'game-btn-indigo'
                    : 'game-btn-tactile border-indigo-400/45 text-indigo-200'
                }`}
              >
                <span>✨ עוד משחקים</span>
                <span className="font-mono-tech text-[11px] opacity-85">
                  ({EXTRA_4_GAMES.length})
                </span>
              </button>
            </div>
          </div>

          {showExtraGames && (
            <div
              id="extra-games-popover"
              className="game-arena-shell rounded-2xl border-indigo-400/45 p-4 sm:p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between border-b border-slate-800/90 pb-2.5">
                <span className="text-xs sm:text-sm font-extrabold text-indigo-200">
                  עוד 4 משחקים מהירים
                </span>
                <button
                  type="button"
                  onClick={() => setShowExtraGames(false)}
                  className="game-btn-tactile min-h-[34px] px-3 rounded-lg text-xs text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
                >
                  סגור ✕
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                {EXTRA_4_GAMES.map((item) => {
                  const hasBoost = getHolikAbilitiesForGame(activeHolik, item.id).length > 0;
                  const best = currentBoards[item.id]?.bestScore ?? 0;
                  return (
                    <button
                      key={item.id}
                      id={`game-card-${item.id}`}
                      type="button"
                      onClick={() => handleEnterGame(item.id)}
                      className="group game-tile-side relative rounded-2xl p-3.5 flex flex-col items-center justify-between text-center gap-2.5 cursor-pointer"
                    >
                      {hasBoost && (
                        <span
                          title="החוליק שלך נותן בונוס במשחק הזה!"
                          className="absolute top-2.5 right-2.5 text-[10px] font-bold text-emerald-300"
                        >
                          ⚡
                        </span>
                      )}
                      <div className="game-icon-pedestal p-2.5">
                        <GameIcon
                          gameId={item.id}
                          className="w-12 h-12 transition-transform duration-200 group-hover:scale-110"
                        />
                      </div>
                      <div className="w-full space-y-0.5 pt-1 border-t border-slate-800/70">
                        <div className="text-xs font-extrabold text-white truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] font-mono-tech tabular-nums text-amber-300/90">
                          {best > 0 ? `שיא: ${best.toLocaleString('he-IL')}` : 'כניסה ◀'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Dedicated 2-Player Arena Section */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
              <h2 className="text-base sm:text-lg font-extrabold text-cyan-200 flex items-center gap-2">
                <span>👥 משחקים לשניים (1v1 ושיתוף פעולה)</span>
              </h2>
              <p className="text-xs text-cyan-300/85 font-semibold">
                מקלדת משותפת (WASD מול חצים) או 2 חצאי מסך · כולל מצב בוט חכם
              </p>
            </div>
            <div
              data-testid="two-player-hub-grid"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            >
              {TWO_PLAYER_GAMES.map((item) => {
                const best = currentBoards[item.id]?.bestScore ?? 0;
                const gameAbilities = getHolikAbilitiesForGame(activeHolik, item.id);
                return (
                  <button
                    key={item.id}
                    id={`game-card-${item.id}`}
                    type="button"
                    onClick={() => handleEnterGame(item.id)}
                    className="group game-tile-2p relative rounded-2xl p-4 flex items-center gap-3.5 text-right cursor-pointer"
                  >
                    <div className="game-icon-pedestal game-icon-pedestal-cyan p-2.5 shrink-0">
                      <GameIcon
                        gameId={item.id}
                        className="w-12 h-12 transition-transform duration-200 group-hover:scale-110"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="font-bold text-cyan-300 truncate">{item.badgeText}</span>
                        {gameAbilities.length > 0 && (
                          <span className="font-extrabold text-emerald-300 shrink-0">⚡ בונוס</span>
                        )}
                      </div>
                      <div className="text-sm font-extrabold text-white truncate">{item.title}</div>
                      <div className="text-[11px] text-slate-400 line-clamp-2 leading-snug">{item.subtitle}</div>
                      <div className="text-[11px] font-mono-tech tabular-nums text-amber-300/95 pt-0.5">
                        {best > 0 ? `שיא: ${best.toLocaleString('he-IL')}` : 'דו־קרב עכשיו ▶'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {hubFilter === 'all' && (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-1 pt-1">
                <h2 className="text-base sm:text-lg font-extrabold text-white">
                  🎮 15 משחקי החוליקים — בחרו משחק ולחצו לכניסה
                </h2>
                <p className="text-xs text-amber-300/90 font-semibold">
                  כל מעבר שלב מעניק החל מ־{formatKlonks(computeStageKlonkReward(1))} (ועולה ככל שמתקדמים בשלבים)
                </p>
              </div>

              {/* 15 Rounded-Square Game Tiles */}
              <div
                data-testid="games-hub-grid"
                className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4"
              >
                {MAIN_15_GAMES.map((item) => {
                  const best = currentBoards[item.id]?.bestScore ?? 0;
                  const gameAbilities = getHolikAbilitiesForGame(activeHolik, item.id);
                  const isMinecraft = item.id === 'minecraft';
                  return (
                    <button
                      key={item.id}
                      id={`game-card-${item.id}`}
                      type="button"
                      onClick={() => handleEnterGame(item.id)}
                      className={`group relative aspect-square rounded-2xl p-3.5 flex flex-col items-center justify-between text-center cursor-pointer ${
                        isMinecraft ? 'game-tile-mc' : 'game-tile-card'
                      }`}
                    >
                      <div className="w-full flex items-center justify-between text-[10px] gap-1">
                        <span className={`truncate ${isMinecraft ? 'text-emerald-300 font-bold' : 'text-slate-400 font-semibold'}`}>
                          {item.badgeText}
                        </span>
                        {gameAbilities.length > 0 && (
                          <span
                            title={gameAbilities.map((a) => a.label).join(' · ')}
                            className="text-emerald-300 font-extrabold shrink-0"
                          >
                            ⚡ בונוס
                          </span>
                        )}
                      </div>

                      <div className="flex-1 flex items-center justify-center">
                        <div className={`game-icon-pedestal p-3 ${isMinecraft ? 'game-icon-pedestal-emerald' : ''}`}>
                          <GameIcon
                            gameId={item.id}
                            className="w-12 h-12 sm:w-14 sm:h-14 transition-transform duration-200 group-hover:scale-110"
                          />
                        </div>
                      </div>

                      <div className="w-full space-y-0.5 pt-2 border-t border-slate-800/80">
                        <div className="text-xs sm:text-sm font-extrabold text-white truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] font-mono-tech tabular-nums text-amber-300/95">
                          {best > 0
                            ? `${gameMode === 'daily' ? 'יומי: ' : 'שיא: '}${best.toLocaleString('he-IL')}`
                            : 'לחץ למשחק ▶'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : (
        /* ACTIVE GAME VIEW WITH TOP-RIGHT "חזרה למשחקים" BUTTON */
        <div className="flex flex-col gap-4">
          {/* Top Bar: Top-Right Back Button in RTL + Game Header + Buffs */}
          <div className="game-command-bar rounded-2xl p-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                id="btn-back-to-games"
                type="button"
                onClick={handleBackToHub}
                className="game-btn-tactile px-4 py-2 rounded-xl border-amber-400/50 text-amber-200 text-xs sm:text-sm font-extrabold cursor-pointer whitespace-nowrap"
              >
                <span>→ חזרה למשחקים</span>
              </button>

              <div className="flex items-center gap-2.5">
                <div className="game-icon-pedestal p-1.5 rounded-xl shrink-0">
                  <GameIcon gameId={enteredGame} className="w-9 h-9" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold text-white leading-tight">
                    {activeMeta.title}
                    {gameMode === 'daily' ? ' · אתגר יומי' : ''}
                  </h2>
                  <p className="text-[11px] text-slate-400">{activeMeta.subtitle}</p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-2">
                <HolikAvatar holik={activeHolik} size={24} />
                <span className="font-bold text-white">{activeHolik.name}:</span>
                {activeGameAbilities.length > 0 ? (
                  <span className="text-emerald-300 font-semibold">
                    {activeGameAbilities.map((a) => a.label).join(' · ')}
                  </span>
                ) : (
                  <span className="text-slate-400">ללא בונוס במשחק זה</span>
                )}
              </div>
              <span className="text-slate-600 hidden sm:inline" aria-hidden="true">·</span>
              <div className="text-amber-200 font-bold tabular-nums">
                פרס שלב: {formatKlonks(computeStageKlonkReward(Math.max(1, hud.level), aggregateGameBuffs(activeHolik, enteredGame).klonkBonusPct))}
              </div>
              {typeof klonks === 'number' && (
                <>
                  <span className="text-slate-600 hidden sm:inline" aria-hidden="true">·</span>
                  <div
                    data-testid="games-klonks-balance"
                    className="text-emerald-300 font-extrabold font-mono-tech tabular-nums"
                  >
                    🪙 {formatKlonks(klonks)}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Arena + Leaderboard Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Arena Column */}
            <div className="lg:col-span-8 flex flex-col gap-3">
              {enteredGame === 'portal' || enteredGame === 'catcher' || enteredGame === 'slingshot' ? (
                <>
                  {/* Explicit Stage Goal Banner for Physics Games */}
                  {(() => {
                    const catcherMod = hud.score % 180;
                    const slingshotHit = Math.max(0, hud.targetsTotal - hud.targetsRemaining);
                    const pct =
                      selectedGame === 'portal'
                        ? Math.min(100, Math.round((hud.portalProgress / Math.max(1, hud.portalQuota)) * 100))
                        : selectedGame === 'catcher'
                          ? Math.min(100, Math.round((catcherMod / 180) * 100))
                          : Math.min(100, Math.round((slingshotHit / Math.max(1, hud.targetsTotal)) * 100));
                    const goalText =
                      selectedGame === 'portal'
                        ? `הכניסו ${hud.portalQuota} חוליקים לפורטל הזהוב (${hud.portalProgress}/${hud.portalQuota})`
                        : selectedGame === 'catcher'
                          ? `צברו 180 נק׳ למעבר שלב (${catcherMod}/180 נק׳ · עוד ${180 - catcherMod})`
                          : `פוצצו את כל ${hud.targetsTotal} המטרות (${slingshotHit}/${hud.targetsTotal})`;
                    return (
                      <div
                        data-testid="game-goal-banner"
                        className="game-goal-strip rounded-xl px-4 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="text-xs font-extrabold text-amber-200">
                          🎯 מטרת שלב {hud.level}: <span className="text-white">{goalText}</span>
                        </div>
                        <div className="game-progress-track w-28 sm:w-36 h-2.5 rounded-full overflow-hidden shrink-0">
                          <div
                            className="game-progress-fill h-full bg-gradient-to-l from-emerald-400 to-amber-400 transition-all duration-200"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })()}

                  {/* Physics Game Top HUD Bar */}
                  <div className="game-hud-strip rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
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
                              {hud.lives} ❤️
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

                    {(phase === 'PLAYING' || phase === 'PAUSED') && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const nextMuted = !getMuted();
                            setMuted(nextMuted);
                            setMutedUi(nextMuted);
                          }}
                          aria-label={mutedUi ? 'הפעל צלילים' : 'השתק צלילים'}
                          className="game-btn-tactile min-h-[36px] min-w-[38px] px-2.5 rounded-xl text-xs font-bold text-slate-200 cursor-pointer"
                        >
                          {mutedUi ? '🔇' : '🔊'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = phase === 'PAUSED' ? 'PLAYING' : 'PAUSED';
                            phaseRef.current = next;
                            setPhase(next);
                          }}
                          className="game-btn-tactile min-h-[36px] px-3 rounded-xl text-xs font-bold text-white cursor-pointer whitespace-nowrap"
                        >
                          {phase === 'PAUSED' ? 'המשך ▶' : 'השהה ⏸'}
                        </button>
                        {selectedGame === 'portal' && (
                          <button
                            type="button"
                            onClick={() => {
                              engineRef.current.barriers = [];
                              playTone(300, 0.06, 'sine', 0.04);
                            }}
                            className="game-btn-tactile min-h-[36px] px-3 rounded-xl text-xs font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
                          >
                            נקה קירות
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startGame()}
                          className="game-btn-tactile min-h-[36px] px-3 rounded-xl border-amber-500/40 text-xs font-bold text-amber-300 cursor-pointer whitespace-nowrap"
                        >
                          התחל מחדש
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 60 FPS Game Canvas Container */}
                  <div className="game-canvas-bezel relative flex-1 min-h-[400px] sm:min-h-[470px] rounded-2xl overflow-hidden canvas-grid-bg">
                    <canvas
                      ref={canvasRef}
                      id="holik-game-canvas"
                      data-testid="holik-game-canvas"
                      onPointerDown={handleCanvasPointerDown}
                      onPointerMove={handleCanvasPointerMove}
                      onPointerUp={handleCanvasPointerUp}
                      onPointerCancel={handleCanvasPointerCancel}
                      className={`w-full h-full block touch-none ${
                        phase === 'PLAYING' ? 'cursor-crosshair' : 'cursor-default'
                      }`}
                    />

                    {/* PAUSED Overlay */}
                    {phase === 'PAUSED' && (
                      <div className="game-screen-enter game-overlay-backdrop absolute inset-0 flex items-center justify-center p-3.5 sm:p-5">
                        <div className="game-overlay-dialog w-full max-w-sm rounded-2xl p-4 sm:p-6 text-center space-y-3.5 sm:space-y-4 border-sky-400/35">
                          <h3 className="text-xl sm:text-2xl font-extrabold text-sky-300">המשחק מושהה</h3>
                          <p className="text-xs text-slate-300">לחצו P או על המשך כדי לחזור לזירה</p>
                          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                phaseRef.current = 'PLAYING';
                                setPhase('PLAYING');
                              }}
                              className="game-btn-emerald px-5 sm:px-6 py-2.5 rounded-xl font-extrabold text-sm cursor-pointer whitespace-nowrap"
                            >
                              המשך משחק ▶
                            </button>
                            <button
                              type="button"
                              onClick={() => startGame()}
                              className="game-btn-tactile px-4 sm:px-5 py-2.5 rounded-xl text-white font-bold text-sm cursor-pointer whitespace-nowrap"
                            >
                              איפוס 🔄
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* MENU Overlay */}
                    {phase === 'MENU' && (
                      <div
                        data-testid="game-menu-overlay"
                        className="game-screen-enter game-overlay-backdrop absolute inset-0 flex items-center justify-center p-3.5 sm:p-5"
                      >
                        <div className="game-overlay-dialog w-full max-w-md rounded-2xl p-4 sm:p-6 text-center space-y-3 sm:space-y-4">
                          <div className="space-y-1.5">
                            <p className="text-xs text-amber-300 font-semibold">
                              {gameMode === 'daily'
                                ? `אתגר יומי (${dailyDateKey}) · ${activeMeta.badgeText}`
                                : activeMeta.badgeText}
                            </p>
                            <h3 className="text-xl sm:text-2xl font-extrabold text-white">{activeMeta.title}</h3>
                            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                              {activeMeta.instructions}
                            </p>
                            <div className="game-goal-strip rounded-xl px-3.5 py-2 text-xs font-extrabold text-amber-200 text-right">
                              🎯 מטרת השלב: {activeMeta.stageGoalSummary}
                            </div>
                          </div>

                          <p className="text-xs text-slate-400 border-y border-slate-800 py-2 sm:py-2.5">
                            {gameMode === 'daily'
                              ? 'מפת מכשולים זהה לכל השחקנים לפי תאריך · התוצאה נשמרת בטבלה היומית'
                              : activeMeta.controlsHint}
                          </p>

                          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
                            <button
                              id="btn-start-game"
                              type="button"
                              onClick={() => startGame()}
                              className="game-btn-amber w-full sm:w-auto px-6 py-2.5 rounded-xl font-extrabold text-sm cursor-pointer whitespace-nowrap"
                            >
                              {gameMode === 'daily' ? 'התחל אתגר יומי 📅' : 'התחל משחק 🚀'}
                            </button>
                            {activeBoard.bestScore > 0 && (
                              <span className="text-xs text-slate-300 font-mono-tech tabular-nums">
                                {gameMode === 'daily' ? 'שיא יומי: ' : 'שיא אישי: '}
                                {activeBoard.bestScore.toLocaleString('he-IL')} נק׳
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
                        className="game-screen-enter game-overlay-backdrop absolute inset-0 flex items-center justify-center p-3.5 sm:p-5"
                      >
                        <div className="game-overlay-dialog w-full max-w-md rounded-2xl p-4 sm:p-6 text-center space-y-3.5 sm:space-y-4 border-amber-400/45">
                          <div className="space-y-1">
                            {lastRunResult.isNewRecord ? (
                              <p className="text-sm font-extrabold text-amber-300">
                                {lastRunResult.mode === 'daily'
                                  ? '🏆 שיא יומי חדש נקבע!'
                                  : '🏆 שיא אישי חדש נשבר!'}
                              </p>
                            ) : (
                              <p className="text-xs font-semibold text-slate-400">
                                {lastRunResult.mode === 'daily'
                                  ? `סיכום אתגר יומי · ${dailyDateKey}`
                                  : 'המשחק הסתיים'}
                              </p>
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
                              className="game-btn-amber px-5 py-2.5 rounded-xl font-extrabold text-sm cursor-pointer whitespace-nowrap"
                            >
                              שחק שוב 🔄
                            </button>
                            <button
                              id="btn-share-gameover"
                              type="button"
                              onClick={() =>
                                void handleShareScore(selectedGame, lastRunResult.score, lastRunResult.mode)
                              }
                              className="game-btn-tactile px-5 py-2.5 rounded-xl border-amber-500/40 text-amber-200 font-bold text-sm cursor-pointer whitespace-nowrap"
                            >
                              שתף שיא 🏆
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : enteredGame === 'minecraft' ? (
                <MinecraftHolikGame
                  activeHolik={activeHolik}
                  onEarnStageKlonks={(clearedLevel) => handleStageCleared('minecraft', clearedLevel)}
                  onScoreChange={(score, level) => recordExternalRun('minecraft', score, level, false)}
                  onRunFinished={(score, level) => recordExternalRun('minecraft', score, level, true)}
                />
              ) : TWO_PLAYER_ID_SET.has(enteredGame) ? (
                <TwoPlayerGames
                  gameId={enteredGame as TwoPlayerGameId}
                  activeHolik={activeHolik}
                  onEarnStageKlonks={(clearedLevel) => handleStageCleared(enteredGame, clearedLevel)}
                  onRunFinished={(score, level) => recordExternalRun(enteredGame, score, level, true)}
                  onScoreTick={(score, level) => recordExternalRun(enteredGame, score, level, false)}
                />
              ) : (
                <MiniArcadeGames
                  gameId={
                    enteredGame as Exclude<
                      HolikGameId,
                      'minecraft' | 'portal' | 'catcher' | 'slingshot' | TwoPlayerGameId
                    >
                  }
                  activeHolik={activeHolik}
                  onEarnStageKlonks={(clearedLevel) => handleStageCleared(enteredGame, clearedLevel)}
                  onRunFinished={(score, level) => recordExternalRun(enteredGame, score, level, true)}
                  onScoreTick={(score, level) => recordExternalRun(enteredGame, score, level, false)}
                />
              )}
            </div>

        {/* Right Side: "עוד משחקים" (4 games on the side) + Leaderboard */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          {/* 4-Game Side Switcher right beside the active game */}
          <div
            data-testid="side-more-games"
            className="game-arena-shell rounded-2xl p-4 border-indigo-400/35 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
              <h3 className="text-sm font-extrabold text-indigo-200 flex items-center gap-1.5">
                <span>✨ עוד משחקים</span>
              </h3>
              <span className="text-[11px] font-mono-tech text-slate-400">4 משחקים</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {getSideMoreGames(enteredGame, GAME_CATALOG, EXTRA_4_GAMES).map((item) => {
                const hasBoost = getHolikAbilitiesForGame(activeHolik, item.id).length > 0;
                const best = currentBoards[item.id]?.bestScore ?? 0;
                return (
                  <button
                    key={item.id}
                    id={`side-game-card-${item.id}`}
                    type="button"
                    onClick={() => handleEnterGame(item.id)}
                    className="group game-tile-side relative rounded-xl p-3 flex flex-col items-center text-center gap-2 cursor-pointer"
                  >
                    {hasBoost && (
                      <span
                        title="החוליק שלך נותן בונוס במשחק הזה!"
                        className="absolute top-2 right-2 text-[10px] font-bold text-emerald-300"
                      >
                        ⚡
                      </span>
                    )}
                    <div className="game-icon-pedestal p-2 rounded-xl">
                      <GameIcon
                        gameId={item.id}
                        className="w-9 h-9 transition-transform group-hover:scale-110"
                      />
                    </div>
                    <div className="w-full space-y-0.5">
                      <div className="text-xs font-extrabold text-white truncate">{item.title}</div>
                      <div className="text-[10px] font-mono-tech tabular-nums text-amber-300/90">
                        {best > 0 ? `שיא: ${best.toLocaleString('he-IL')}` : 'שחק ◀'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            data-testid={gameMode === 'daily' ? 'daily-leaderboard-panel' : 'classic-leaderboard-panel'}
            className="leaderboard-panel rounded-2xl p-5 flex flex-col gap-4 flex-1"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-white">
                  {gameMode === 'daily'
                    ? `טבלת אתגר יומי — ${activeMeta.title}`
                    : `טבלת שיאים — ${activeMeta.title}`}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 font-mono-tech tabular-nums">
                  {gameMode === 'daily'
                    ? `תאריך האתגר: ${dailyDateKey}`
                    : 'נשמר אוטומטית בדפדפן שלך'}
                </p>
              </div>
              <button
                id="btn-share-leaderboard"
                type="button"
                onClick={() => void handleShareScore(selectedGame, activeBoard.bestScore, gameMode)}
                className="game-btn-tactile min-h-[36px] px-3.5 py-1.5 rounded-xl border-amber-500/45 text-amber-200 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                שתף שיא 🏆
              </button>
            </div>

            {gameMode === 'daily' && (
              <div className="space-y-1.5">
                <label htmlFor="daily-player-name" className="block text-xs text-slate-300 font-medium">
                  שם לתצוגה בטבלת היום
                </label>
                <input
                  id="daily-player-name"
                  type="text"
                  maxLength={24}
                  value={playerName}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setPlayerName(nextVal);
                    try {
                      window.localStorage.setItem(HOLIK_PLAYER_NAME_KEY, nextVal);
                    } catch {
                      // Ignore storage restrictions
                    }
                  }}
                  placeholder="חוקר חוליקים"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950/90 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 border-y border-slate-800/80 py-3">
              <div>
                <div className="text-xs text-slate-400">
                  {gameMode === 'daily' ? 'שיא יומי מוביל' : 'שיא אישי'}
                </div>
                <div
                  data-testid="leaderboard-best-score"
                  className="text-xl font-extrabold text-amber-300 font-mono-tech tabular-nums"
                >
                  {activeBoard.bestScore.toLocaleString('he-IL')}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">
                  {gameMode === 'daily' ? 'נסיונות היום' : 'סיבובים ששוחקו'}
                </div>
                <div className="text-xl font-extrabold text-slate-100 font-mono-tech tabular-nums">
                  {activeBoard.gamesPlayed.toLocaleString('he-IL')}
                </div>
              </div>
            </div>

            {activeBoard.topRuns.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 leading-relaxed">
                {gameMode === 'daily'
                  ? `עדיין לא נרשמו תוצאות לאתגר היומי (${dailyDateKey}). שחקו עכשיו כדי לעלות לראש הטבלה!`
                  : 'עדיין לא נרשמו שיאים במשחק הזה. התחילו לשחק כדי לקבוע את השיא הראשון!'}
              </div>
            ) : (
              <ol
                className="space-y-2"
                aria-label={`חמשת השיאים המובילים ב${activeMeta.title}`}
              >
                {activeBoard.topRuns.map((run, idx) => (
                  <li
                    key={`${run.score}-${run.level}-${run.playerName ?? idx}-${idx}`}
                    className={`leaderboard-row flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs ${
                      idx === 0 ? 'leaderboard-row-top' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`font-mono-tech tabular-nums font-extrabold w-5 shrink-0 ${
                          idx === 0
                            ? 'text-amber-300'
                            : idx === 1
                              ? 'text-slate-200'
                              : idx === 2
                                ? 'text-orange-300'
                                : 'text-slate-400'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      {run.playerName && (
                        <span className="text-slate-200 font-semibold truncate max-w-[100px]">
                          {run.playerName}
                        </span>
                      )}
                      <span className="font-mono-tech tabular-nums font-bold text-white shrink-0">
                        {run.score.toLocaleString('he-IL')} נק׳
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-400 font-mono-tech tabular-nums shrink-0">
                      <span>שלב {run.level}</span>
                    </div>
                  </li>
                ))}
              </ol>
            )}

            <div className="mt-auto pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
              <p className="text-xs text-slate-400">{activeMeta.controlsHint}</p>
              {activeBoard.gamesPlayed > 0 && !isDailySharedConnected && (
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
        </div>
      )}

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
