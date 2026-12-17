import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SHOP_HOLIKS } from '../data/holikCatalog';
import type { HolikDef, HolikGameId } from '../types/holik';
import { getMuted, playTone, setMuted } from '../utils/audio';
import { aggregateGameBuffs } from '../utils/holikEconomy';
import { drawStyledHolik } from '../utils/holikRenderer';
import {
  computeTowerSlice,
  enqueueSnakeTurn,
  generateMathQuestion,
  generateSolvableMaze,
  getScaledCanvasCoords,
  pickFreeSnakeFood,
  pickNonRepeatingSlot,
  type GridVec,
} from '../utils/miniGamesLogic';
import { HolikAvatar } from './HolikAvatar';
import type { TwoPlayerGameId } from './TwoPlayerGames';

interface MiniArcadeGamesProps {
  gameId: Exclude<HolikGameId, 'minecraft' | 'portal' | 'catcher' | 'slingshot' | TwoPlayerGameId>;
  activeHolik: HolikDef;
  onEarnStageKlonks: (clearedLevel: number) => void;
  onRunFinished: (score: number, level: number) => void;
  onScoreTick: (score: number, level: number) => void;
}

export const MiniArcadeGames: React.FC<MiniArcadeGamesProps> = ({
  gameId,
  activeHolik,
  onEarnStageKlonks,
  onRunFinished,
  onScoreTick,
}) => {
  if (gameId === 'memory') {
    return (
      <MemoryHolikGame
        activeHolik={activeHolik}
        onEarnStageKlonks={onEarnStageKlonks}
        onScoreTick={onScoreTick}
      />
    );
  }
  if (gameId === 'whack') {
    return (
      <WhackHolikGame
        activeHolik={activeHolik}
        onEarnStageKlonks={onEarnStageKlonks}
        onRunFinished={onRunFinished}
        onScoreTick={onScoreTick}
      />
    );
  }
  if (gameId === 'simon') {
    return (
      <SimonHolikGame
        activeHolik={activeHolik}
        onEarnStageKlonks={onEarnStageKlonks}
        onRunFinished={onRunFinished}
        onScoreTick={onScoreTick}
      />
    );
  }
  if (gameId === 'math') {
    return (
      <MathHolikGame
        activeHolik={activeHolik}
        onEarnStageKlonks={onEarnStageKlonks}
        onRunFinished={onRunFinished}
        onScoreTick={onScoreTick}
      />
    );
  }
  if (gameId === 'clicker') {
    return (
      <ClickerHolikGame
        activeHolik={activeHolik}
        onEarnStageKlonks={onEarnStageKlonks}
        onScoreTick={onScoreTick}
      />
    );
  }

  return (
    <CanvasActionGame
      gameId={gameId}
      activeHolik={activeHolik}
      onEarnStageKlonks={onEarnStageKlonks}
      onRunFinished={onRunFinished}
      onScoreTick={onScoreTick}
    />
  );
};

// ---------------- 1. MEMORY GAME ----------------
const MemoryHolikGame: React.FC<{
  activeHolik: HolikDef;
  onEarnStageKlonks: (lvl: number) => void;
  onScoreTick: (score: number, level: number) => void;
}> = ({ activeHolik, onEarnStageKlonks, onScoreTick }) => {
  const buffs = aggregateGameBuffs(activeHolik, 'memory');
  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [moves, setMoves] = useState(0);
  const [cards, setCards] = useState<{ uid: number; holik: HolikDef; flipped: boolean; matched: boolean }[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  }, []);

  const setupBoard = useCallback(
    (lvl: number) => {
      clearTimers();
      const pairCount = Math.min(8, 3 + lvl);
      const pool = [...SHOP_HOLIKS].sort(() => Math.random() - 0.5).slice(0, pairCount);
      const deck = [...pool, ...pool]
        .map((h, i) => ({ uid: i, holik: h, flipped: false, matched: false }))
        .sort(() => Math.random() - 0.5);
      setCards(deck);
      setPicked([]);
    },
    [clearTimers]
  );

  useEffect(() => {
    setupBoard(1);
    return clearTimers;
  }, [setupBoard, clearTimers]);

  const restart = () => {
    setLevel(1);
    setScore(0);
    setMoves(0);
    onScoreTick(0, 1);
    setupBoard(1);
  };

  const handleCardClick = (uid: number) => {
    if (picked.length >= 2) return;
    const card = cards.find((c) => c.uid === uid);
    if (!card || card.flipped || card.matched) return;

    const nextCards = cards.map((c) => (c.uid === uid ? { ...c, flipped: true } : c));
    setCards(nextCards);
    const nextPicked = [...picked, uid];
    setPicked(nextPicked);
    playTone(540, 0.05, 'sine', 0.05);

    if (nextPicked.length === 2) {
      setMoves((m) => m + 1);
      const [idA, idB] = nextPicked;
      const cardA = nextCards.find((c) => c.uid === idA)!;
      const cardB = nextCards.find((c) => c.uid === idB)!;

      if (cardA.holik.id === cardB.holik.id) {
        const gained = Math.round(50 * buffs.scoreMult);
        const newScore = score + gained;
        setScore(newScore);
        onScoreTick(newScore, level);
        playTone(760, 0.1, 'triangle', 0.06);

        const matchedCards = nextCards.map((c) =>
          c.uid === idA || c.uid === idB ? { ...c, matched: true } : c
        );
        setCards(matchedCards);
        setPicked([]);

        if (matchedCards.every((c) => c.matched)) {
          const cleared = level;
          const nextLvl = level + 1;
          const tid = setTimeout(() => {
            onEarnStageKlonks(cleared);
            setLevel(nextLvl);
            setupBoard(nextLvl);
          }, 520);
          timersRef.current.push(tid);
        }
      } else {
        const tid = setTimeout(() => {
          setCards((prev) =>
            prev.map((c) => (c.uid === idA || c.uid === idB ? { ...c, flipped: false } : c))
          );
          setPicked([]);
        }, 620);
        timersRef.current.push(tid);
      }
    }
  };

  const matchedPairs = cards.filter((c) => c.matched).length / 2;
  const totalPairs = Math.max(1, cards.length / 2);
  const memPct = Math.min(100, Math.round((matchedPairs / totalPairs) * 100));

  return (
    <div className="game-arena-shell p-5 rounded-2xl border-pink-500/35 space-y-4">
      <div
        data-testid="game-goal-banner"
        className="game-goal-strip game-goal-strip-pink rounded-xl px-4 py-2.5 flex flex-col gap-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-extrabold text-pink-200">
            🎯 מטרת השלב: התאימו את כל {totalPairs} זוגות החוליקים
          </span>
          <span className="font-mono-tech tabular-nums font-bold text-amber-300">
            {matchedPairs}/{totalPairs} זוגות ({memPct}%)
          </span>
        </div>
        <div className="game-progress-track w-full h-2.5 rounded-full overflow-hidden">
          <div className="game-progress-fill h-full bg-gradient-to-l from-pink-400 to-amber-400 transition-all" style={{ width: `${memPct}%` }} />
        </div>
      </div>

      <div className="game-hud-strip rounded-xl px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
        <span>הפכו קלפים ומצאו זוגות תואמים</span>
        <div className="flex items-center gap-3">
          <span className="font-mono-tech tabular-nums font-bold text-amber-300">
            שלב {level} · {score} נק׳ · {moves} מהלכים
          </span>
          <button
            type="button"
            onClick={restart}
            className="game-btn-tactile min-h-[34px] px-3 rounded-lg text-slate-200 font-bold cursor-pointer whitespace-nowrap"
          >
            התחל מחדש
          </button>
        </div>
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-3.5">
        {cards.map((c) => {
          const visible = c.flipped || c.matched;
          return (
            <button
              key={c.uid}
              type="button"
              onClick={() => handleCardClick(c.uid)}
              className={`memory-card-tile h-24 sm:h-28 flex items-center justify-center cursor-pointer ${
                c.matched
                  ? 'memory-card-matched'
                  : visible
                    ? 'memory-card-revealed'
                    : 'memory-card-back'
              }`}
            >
              {visible ? (
                <HolikAvatar holik={c.holik} size={54} />
              ) : (
                <span className="text-2xl font-extrabold text-pink-300/70">?</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

// ---------------- 2. WHACK-A-HOLIK ----------------
const WhackHolikGame: React.FC<{
  activeHolik: HolikDef;
  onEarnStageKlonks: (lvl: number) => void;
  onRunFinished: (score: number, level: number) => void;
  onScoreTick: (score: number, level: number) => void;
}> = ({ activeHolik, onEarnStageKlonks, onRunFinished, onScoreTick }) => {
  const buffs = aggregateGameBuffs(activeHolik, 'whack');
  const [phase, setPhase] = useState<'PLAYING' | 'GAME_OVER'>('PLAYING');
  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [hitsInStage, setHitsInStage] = useState(0);
  const [timeLeft, setTimeLeft] = useState(25 + buffs.bonusTimeSec);
  const [activeSlot, setActiveSlot] = useState<{ idx: number; isBad: boolean }>({ idx: 2, isBad: false });
  const targetHits = 7 + level * 2;

  const latestRef = useRef({ score, level, phase });
  const timeLeftRef = useRef(timeLeft);
  const onRunFinishedRef = useRef(onRunFinished);
  useEffect(() => {
    latestRef.current = { score, level, phase };
    onRunFinishedRef.current = onRunFinished;
  }, [score, level, phase, onRunFinished]);

  useEffect(() => {
    timeLeftRef.current = timeLeft;
  }, [timeLeft]);

  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const t = setInterval(() => {
      setActiveSlot((prev) => ({
        idx: pickNonRepeatingSlot(9, prev.idx),
        isBad: Math.random() < 0.2,
      }));
    }, Math.max(460, 1020 - level * 70));
    return () => clearInterval(t);
  }, [level, phase]);

  // Countdown timer depends ONLY on phase and avoids side-effects inside setState updaters
  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const timer = setInterval(() => {
      const next = timeLeftRef.current - 1;
      timeLeftRef.current = Math.max(0, next);
      setTimeLeft(Math.max(0, next));
      if (next <= 0) {
        setPhase('GAME_OVER');
        onRunFinishedRef.current(latestRef.current.score, latestRef.current.level);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [phase]);

  const restart = () => {
    const startSec = 25 + buffs.bonusTimeSec;
    timeLeftRef.current = startSec;
    setLevel(1);
    setScore(0);
    setHitsInStage(0);
    setTimeLeft(startSec);
    setPhase('PLAYING');
    onScoreTick(0, 1);
  };

  const handleWhack = (idx: number) => {
    if (phase !== 'PLAYING' || idx !== activeSlot.idx) return;
    if (activeSlot.isBad) {
      playTone(170, 0.14, 'sawtooth', 0.06);
      setScore((s) => Math.max(0, s - 20));
    } else {
      playTone(680, 0.08, 'triangle', 0.06);
      const nextScore = score + Math.round(25 * buffs.scoreMult);
      setScore(nextScore);
      const nextHits = hitsInStage + 1;
      onScoreTick(nextScore, level);
      if (nextHits >= targetHits) {
        onEarnStageKlonks(level);
        setLevel((l) => l + 1);
        setHitsInStage(0);
        const resetSec = 25 + buffs.bonusTimeSec;
        timeLeftRef.current = resetSec;
        setTimeLeft(resetSec);
      } else {
        setHitsInStage(nextHits);
      }
    }
    setActiveSlot((prev) => ({
      idx: pickNonRepeatingSlot(9, prev.idx),
      isBad: Math.random() < 0.15,
    }));
  };

  const whackPct = Math.min(100, Math.round((hitsInStage / Math.max(1, targetHits)) * 100));

  return (
    <div className="game-arena-shell relative p-5 rounded-2xl border-amber-500/35 space-y-4">
      <div
        data-testid="game-goal-banner"
        className="game-goal-strip rounded-xl px-4 py-2.5 flex flex-col gap-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-extrabold text-amber-200">
            🎯 מטרת השלב: פגעו ב־{targetHits} חוליקים לפני שהזמן נגמר (הימנעו מפצצות)
          </span>
          <span className="font-mono-tech tabular-nums font-bold text-emerald-300">
            {hitsInStage}/{targetHits} ({whackPct}%)
          </span>
        </div>
        <div className="game-progress-track w-full h-2.5 rounded-full overflow-hidden">
          <div className="game-progress-fill h-full bg-gradient-to-l from-amber-400 to-emerald-400 transition-all" style={{ width: `${whackPct}%` }} />
        </div>
      </div>

      <div className="game-hud-strip rounded-xl px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 font-mono-tech">
        <span>הקליקו על החוליק הזהוב והיזהרו מפצצות</span>
        <div className="flex items-center gap-3">
          <span className="text-amber-300 font-bold tabular-nums">שלב {level} · ניקוד: {score} · ⏱️ {timeLeft} שנ׳</span>
          <button
            type="button"
            onClick={restart}
            className="game-btn-tactile min-h-[34px] px-3 rounded-lg text-slate-200 font-bold cursor-pointer whitespace-nowrap"
          >
            איפוס
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3.5 max-w-md mx-auto pt-1">
        {Array.from({ length: 9 }, (_, i) => {
          const isUp = phase === 'PLAYING' && activeSlot.idx === i;
          return (
            <button
              key={i}
              type="button"
              onClick={() => handleWhack(i)}
              className={`whack-pit-hole h-24 sm:h-28 flex items-center justify-center cursor-pointer ${
                isUp ? (activeSlot.isBad ? 'whack-pit-hole-bomb' : 'whack-pit-hole-active') : ''
              }`}
            >
              {isUp ? (
                activeSlot.isBad ? (
                  <span className="text-3xl" aria-label="פצצת רשת">💣</span>
                ) : (
                  <HolikAvatar holik={activeHolik} size={54} />
                )
              ) : (
                <span className="w-12 h-2.5 rounded-full bg-slate-950/90 border border-slate-800/80" />
              )}
            </button>
          );
        })}
      </div>

      {phase === 'GAME_OVER' && (
        <div className="game-overlay-dialog rounded-xl p-5 text-center space-y-2.5 border-amber-500/40">
          <div className="text-lg font-extrabold text-amber-300">נגמר הזמן!</div>
          <div className="text-xs text-slate-300 font-mono-tech tabular-nums">
            הגעת לשלב {level} · ניקוד סופי: {score}
          </div>
          <button
            type="button"
            onClick={restart}
            className="game-btn-amber px-6 py-2 rounded-xl font-extrabold text-xs cursor-pointer whitespace-nowrap"
          >
            שחק שוב
          </button>
        </div>
      )}
    </div>
  );
};

// ---------------- 3. SIMON GLOW ----------------
const SIMON_PADS = [
  { id: 0, label: 'אדום', freq: 330, cls: 'bg-gradient-to-b from-rose-500/35 to-rose-900/45 border-rose-400/70 text-rose-200', litCls: 'simon-pad-lit bg-gradient-to-b from-rose-400 to-rose-600 border-rose-200 text-white' },
  { id: 1, label: 'כחול', freq: 440, cls: 'bg-gradient-to-b from-sky-500/35 to-sky-900/45 border-sky-400/70 text-sky-200', litCls: 'simon-pad-lit bg-gradient-to-b from-sky-300 to-sky-500 border-sky-100 text-slate-950' },
  { id: 2, label: 'זהב', freq: 554, cls: 'bg-gradient-to-b from-amber-500/35 to-amber-900/45 border-amber-400/70 text-amber-200', litCls: 'simon-pad-lit bg-gradient-to-b from-amber-300 to-amber-500 border-amber-100 text-slate-950' },
  { id: 3, label: 'ירוק', freq: 659, cls: 'bg-gradient-to-b from-emerald-500/35 to-emerald-900/45 border-emerald-400/70 text-emerald-200', litCls: 'simon-pad-lit bg-gradient-to-b from-emerald-300 to-emerald-500 border-emerald-100 text-slate-950' },
];

const SimonHolikGame: React.FC<{
  activeHolik: HolikDef;
  onEarnStageKlonks: (lvl: number) => void;
  onRunFinished: (score: number, level: number) => void;
  onScoreTick: (score: number, level: number) => void;
}> = ({ activeHolik, onEarnStageKlonks, onRunFinished, onScoreTick }) => {
  const buffs = aggregateGameBuffs(activeHolik, 'simon');
  const [phase, setPhase] = useState<'PLAYING' | 'GAME_OVER'>('PLAYING');
  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [seq, setSeq] = useState<number[]>([0, 2]);
  const [userIdx, setUserIdx] = useState(0);
  const [litPad, setLitPad] = useState<number | null>(null);
  const [showing, setShowing] = useState(true);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  }, []);

  const playSequence = useCallback(
    (targetSeq: number[]) => {
      clearTimers();
      setShowing(true);
      setUserIdx(0);
      targetSeq.forEach((padId, step) => {
        const t1 = setTimeout(() => {
          setLitPad(padId);
          playTone(SIMON_PADS[padId].freq, 0.16, 'sine', 0.07);
          const t2 = setTimeout(() => setLitPad(null), 280);
          timersRef.current.push(t2);
          if (step === targetSeq.length - 1) {
            const t3 = setTimeout(() => setShowing(false), 360);
            timersRef.current.push(t3);
          }
        }, step * 470 + 250);
        timersRef.current.push(t1);
      });
    },
    [clearTimers]
  );

  useEffect(() => {
    playSequence([0, 2]);
    return clearTimers;
  }, [playSequence, clearTimers]);

  const restart = () => {
    const freshSeq = [Math.floor(Math.random() * 4), Math.floor(Math.random() * 4)];
    setPhase('PLAYING');
    setLevel(1);
    setScore(0);
    setSeq(freshSeq);
    onScoreTick(0, 1);
    playSequence(freshSeq);
  };

  const handlePadClick = (padId: number) => {
    if (showing || phase !== 'PLAYING') return;
    setLitPad(padId);
    playTone(SIMON_PADS[padId].freq, 0.12, 'sine', 0.06);
    const tid = setTimeout(() => setLitPad(null), 180);
    timersRef.current.push(tid);

    if (padId !== seq[userIdx]) {
      clearTimers();
      setLitPad(null);
      playTone(160, 0.22, 'sawtooth', 0.07);
      setPhase('GAME_OVER');
      onRunFinished(score, level);
      return;
    }

    const nextIdx = userIdx + 1;
    if (nextIdx >= seq.length) {
      const gained = Math.round(45 * level * buffs.scoreMult);
      const newScore = score + gained;
      setScore(newScore);
      onScoreTick(newScore, level);
      onEarnStageKlonks(level);
      const nextLvl = level + 1;
      setLevel(nextLvl);
      const nextSeq = [...seq, Math.floor(Math.random() * 4)];
      setSeq(nextSeq);
      const tNext = setTimeout(() => playSequence(nextSeq), 460);
      timersRef.current.push(tNext);
    } else {
      setUserIdx(nextIdx);
    }
  };

  const simonPct = Math.min(100, Math.round((userIdx / Math.max(1, seq.length)) * 100));

  return (
    <div className="game-arena-shell p-5 rounded-2xl border-sky-500/35 space-y-4 text-center">
      <div
        data-testid="game-goal-banner"
        className="game-goal-strip game-goal-strip-cyan rounded-xl px-4 py-2.5 flex flex-col gap-2 text-right"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-extrabold text-sky-200">
            🎯 מטרת השלב: זכרו וחזרו על רצף של {seq.length} גבישים זוהרים
          </span>
          <span className="font-mono-tech tabular-nums font-bold text-amber-300">
            {userIdx}/{seq.length} ({simonPct}%)
          </span>
        </div>
        <div className="game-progress-track w-full h-2.5 rounded-full overflow-hidden">
          <div className="h-full bg-gradient-to-l from-sky-400 to-amber-400 transition-all" style={{ width: `${simonPct}%` }} />
        </div>
      </div>

      <div className="game-hud-strip rounded-xl px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 font-mono-tech">
        <span className={showing ? 'text-sky-300 font-bold' : 'text-emerald-300 font-bold'}>
          {phase === 'GAME_OVER'
            ? 'טעות ברצף!'
            : showing
              ? 'צפו ברצף...'
              : `התור שלך! (${userIdx}/${seq.length})`}
        </span>
        <span className="text-amber-300 font-bold tabular-nums">שלב {level} · {score} נק׳</span>
      </div>
      <div className="grid grid-cols-2 gap-3.5 max-w-xs mx-auto py-1">
        {SIMON_PADS.map((pad) => (
          <button
            key={pad.id}
            type="button"
            disabled={showing || phase !== 'PLAYING'}
            onClick={() => handlePadClick(pad.id)}
            className={`simon-crystal-pad h-24 sm:h-28 border-2 font-extrabold text-sm cursor-pointer disabled:cursor-default ${
              litPad === pad.id ? pad.litCls : pad.cls
            }`}
          >
            {pad.label}
          </button>
        ))}
      </div>
      {phase === 'GAME_OVER' && (
        <div className="game-overlay-dialog rounded-xl p-5 space-y-2.5 border-rose-500/40">
          <div className="text-base font-extrabold text-rose-300">סיום סיבוב סיימון</div>
          <div className="text-xs text-slate-300 font-mono-tech tabular-nums">
            זכרת רצף עד שלב {level} · ניקוד: {score}
          </div>
          <button
            type="button"
            onClick={restart}
            className="game-btn-tactile border-sky-400/60 bg-sky-500/20 px-5 py-2 rounded-xl text-sky-200 font-extrabold text-xs cursor-pointer whitespace-nowrap"
          >
            שחק שוב
          </button>
        </div>
      )}
    </div>
  );
};

// ---------------- 4. MATH RACE ----------------
const MathHolikGame: React.FC<{
  activeHolik: HolikDef;
  onEarnStageKlonks: (lvl: number) => void;
  onRunFinished: (score: number, level: number) => void;
  onScoreTick: (score: number, level: number) => void;
}> = ({ activeHolik, onEarnStageKlonks, onRunFinished, onScoreTick }) => {
  const buffs = aggregateGameBuffs(activeHolik, 'math');
  const maxLives = 3 + buffs.extraLives;
  const [phase, setPhase] = useState<'PLAYING' | 'GAME_OVER'>('PLAYING');
  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [solved, setSolved] = useState(0);
  const [lives, setLives] = useState(maxLives);
  const [streak, setStreak] = useState(0);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [q, setQ] = useState(() => generateMathQuestion(1));

  const restart = () => {
    setPhase('PLAYING');
    setLevel(1);
    setScore(0);
    setSolved(0);
    setLives(maxLives);
    setStreak(0);
    setFeedback(null);
    setQ(generateMathQuestion(1));
    onScoreTick(0, 1);
  };

  const answer = (val: number) => {
    if (phase !== 'PLAYING') return;
    if (val === q.ans) {
      playTone(700, 0.08, 'triangle', 0.06);
      const nextStreak = streak + 1;
      const bonus = nextStreak >= 3 ? 10 : 0;
      const nextScore = score + Math.round((35 + bonus) * buffs.scoreMult);
      setScore(nextScore);
      setStreak(nextStreak);
      setFeedback({ ok: true, text: nextStreak >= 3 ? `נכון! רצף ×${nextStreak}` : 'תשובה נכונה!' });
      const nextSolved = solved + 1;
      onScoreTick(nextScore, level);
      if (nextSolved >= 5) {
        onEarnStageKlonks(level);
        const nl = level + 1;
        setLevel(nl);
        setSolved(0);
        setQ(generateMathQuestion(nl));
      } else {
        setSolved(nextSolved);
        setQ(generateMathQuestion(level));
      }
    } else {
      playTone(180, 0.16, 'sawtooth', 0.06);
      setStreak(0);
      const nextLives = lives - 1;
      setLives(nextLives);
      setFeedback({ ok: false, text: `טעות! התשובה הייתה ${q.ans}` });
      if (nextLives <= 0) {
        setPhase('GAME_OVER');
        onRunFinished(score, level);
      } else {
        setQ(generateMathQuestion(level));
      }
    }
  };

  const mathPct = Math.min(100, Math.round((solved / 5) * 100));

  return (
    <div className="game-arena-shell p-5 sm:p-6 rounded-2xl border-lime-500/35 space-y-5 text-center">
      <div
        data-testid="game-goal-banner"
        className="game-goal-strip game-goal-strip-lime rounded-xl px-4 py-2.5 flex flex-col gap-2 text-right"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-extrabold text-lime-200">
            🎯 מטרת השלב: פתרו 5 תרגילי חשבון נכונים בלי לאבד את כל הלבבות
          </span>
          <span className="font-mono-tech tabular-nums font-bold text-amber-300">
            {solved}/5 ({mathPct}%)
          </span>
        </div>
        <div className="game-progress-track w-full h-2.5 rounded-full overflow-hidden">
          <div className="h-full bg-gradient-to-l from-lime-400 to-amber-400 transition-all" style={{ width: `${mathPct}%` }} />
        </div>
      </div>

      <div className="game-hud-strip rounded-xl px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 font-mono-tech">
        <span>בחרו את התשובה הנכונה ({solved}/5)</span>
        <div className="flex items-center gap-3 tabular-nums">
          <span className="text-rose-300 font-bold">❤️ {lives}/{maxLives}</span>
          <span className="text-amber-300 font-bold">שלב {level} · {score} נק׳</span>
        </div>
      </div>

      {phase === 'PLAYING' ? (
        <>
          <div className="flex items-center justify-center gap-4 py-1">
            <div className="game-icon-pedestal p-2 rounded-2xl">
              <HolikAvatar holik={activeHolik} size={56} />
            </div>
            <div dir="ltr" className="math-display-screen text-3xl sm:text-4xl font-extrabold text-white font-mono-tech px-7 py-4 rounded-2xl">
              {q.text}
            </div>
          </div>

          {feedback && (
            <div
              className={`text-xs font-extrabold ${
                feedback.ok ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 max-w-lg mx-auto">
            {q.opts.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => answer(opt)}
                className="math-option-key rounded-xl text-lg font-extrabold text-white font-mono-tech cursor-pointer"
              >
                {opt}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="game-overlay-dialog rounded-xl p-5 space-y-3 border-rose-500/40">
          <div className="text-xl font-extrabold text-rose-300">נגמרו החיים!</div>
          <div className="text-xs text-slate-300 font-mono-tech tabular-nums">
            הגעת לשלב {level} · ניקוד סופי: {score}
          </div>
          <button
            type="button"
            onClick={restart}
            className="game-btn-emerald px-6 py-2.5 rounded-xl font-extrabold text-xs cursor-pointer whitespace-nowrap"
          >
            שחק שוב
          </button>
        </div>
      )}
    </div>
  );
};

// ---------------- 5. HOLIK CLICKER ----------------
const ClickerHolikGame: React.FC<{
  activeHolik: HolikDef;
  onEarnStageKlonks: (lvl: number) => void;
  onScoreTick: (score: number, level: number) => void;
}> = ({ activeHolik, onEarnStageKlonks, onScoreTick }) => {
  const buffs = aggregateGameBuffs(activeHolik, 'clicker');
  const [level, setLevel] = useState(1);
  const [energy, setEnergy] = useState(0);
  const [sparks, setSparks] = useState(0);
  const [clickPower, setClickPower] = useState(1);
  const [autoRate, setAutoRate] = useState(0);
  const [score, setScore] = useState(0);
  const goal = 20 + (level - 1) * 18;
  const powerCost = 12 * clickPower;
  const autoCost = 20 * (autoRate + 1);

  const levelRef = useRef(level);
  const energyRef = useRef(energy);
  const scoreRef = useRef(score);
  const onEarnStageKlonksRef = useRef(onEarnStageKlonks);
  const onScoreTickRef = useRef(onScoreTick);
  useEffect(() => {
    onEarnStageKlonksRef.current = onEarnStageKlonks;
    onScoreTickRef.current = onScoreTick;
  }, [onEarnStageKlonks, onScoreTick]);

  const applyEnergyGain = useCallback(
    (gain: number) => {
      const curLevel = levelRef.current;
      const curGoal = 20 + (curLevel - 1) * 18;
      const gainedPts = Math.round(gain * 5 * buffs.scoreMult);
      const nextScore = scoreRef.current + gainedPts;
      scoreRef.current = nextScore;
      setScore(nextScore);
      setSparks((sp) => sp + gain);

      let nextEnergy = energyRef.current + gain;
      if (nextEnergy >= curGoal) {
        const cleared = curLevel;
        const nextLevel = curLevel + 1;
        levelRef.current = nextLevel;
        energyRef.current = 0;
        setLevel(nextLevel);
        setEnergy(0);
        onScoreTickRef.current(nextScore, nextLevel);
        onEarnStageKlonksRef.current(cleared);
      } else {
        energyRef.current = nextEnergy;
        setEnergy(nextEnergy);
        onScoreTickRef.current(nextScore, curLevel);
      }
    },
    [buffs.scoreMult]
  );

  useEffect(() => {
    if (autoRate <= 0) return;
    const t = setInterval(() => {
      applyEnergyGain(autoRate);
    }, 1000);
    return () => clearInterval(t);
  }, [autoRate, applyEnergyGain]);

  const handleTap = () => {
    const gain = Math.max(1, Math.round(clickPower * buffs.powerMult));
    applyEnergyGain(gain);
    playTone(460 + Math.min(400, energyRef.current * 5), 0.05, 'sine', 0.05);
  };

  const buyPowerUpgrade = () => {
    if (sparks < powerCost) return;
    setSparks((s) => s - powerCost);
    setClickPower((p) => p + 1);
    playTone(720, 0.09, 'triangle', 0.06);
  };

  const buyAutoUpgrade = () => {
    if (sparks < autoCost) return;
    setSparks((s) => s - autoCost);
    setAutoRate((r) => r + 1);
    playTone(820, 0.09, 'sine', 0.06);
  };

  const pct = Math.min(100, Math.round((energy / goal) * 100));

  return (
    <div className="game-arena-shell p-5 sm:p-6 rounded-2xl border-amber-500/35 space-y-5 text-center">
      <div
        data-testid="game-goal-banner"
        className="game-goal-strip rounded-xl px-4 py-2.5 flex flex-col gap-2 text-right"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-extrabold text-amber-200">
            🎯 מטרת השלב: טענו את ליבת החוליק עד 100% ({goal} אנרגיה) לקבלת קלונקים
          </span>
          <span className="font-mono-tech tabular-nums font-bold text-emerald-300">
            {energy}/{goal} ({pct}%)
          </span>
        </div>
        <div className="game-progress-track w-full h-2.5 rounded-full overflow-hidden">
          <div className="game-progress-fill h-full bg-gradient-to-l from-amber-400 to-emerald-400 transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="game-hud-strip rounded-xl px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 font-mono-tech">
        <span>הקליקו על הליבה ושדרגו אוטומציה</span>
        <span className="text-amber-300 font-bold tabular-nums">
          שלב {level} · ניקוד {score} · ⚡ {sparks} ניצוצות
        </span>
      </div>

      <button
        type="button"
        onClick={handleTap}
        className="clicker-core-orb mx-auto w-40 h-40 rounded-full flex flex-col items-center justify-center gap-1 cursor-pointer"
      >
        <HolikAvatar holik={activeHolik} size={78} />
        <span className="text-xs font-extrabold text-amber-300">
          +{Math.max(1, Math.round(clickPower * buffs.powerMult))} לחיצה!
        </span>
      </button>

      <div className="max-w-md mx-auto space-y-1.5">
        <div className="game-progress-track w-full h-4 rounded-full overflow-hidden">
          <div className="game-progress-fill h-full bg-gradient-to-l from-amber-400 to-orange-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <div className="text-xs font-mono-tech tabular-nums text-slate-400">
          {energy} / {goal} ({pct}%) · אוטומטי: +{autoRate}/שנ׳
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg mx-auto">
        <button
          type="button"
          disabled={sparks < powerCost}
          onClick={buyPowerUpgrade}
          className="game-btn-tactile px-4 py-2.5 rounded-xl border-amber-500/40 disabled:opacity-45 text-xs font-bold text-amber-200 cursor-pointer"
        >
          ⚡ שדרוג כוח לחיצה (+1) · מחיר: {powerCost}
        </button>
        <button
          type="button"
          disabled={sparks < autoCost}
          onClick={buyAutoUpgrade}
          className="game-btn-tactile px-4 py-2.5 rounded-xl border-cyan-500/40 disabled:opacity-45 text-xs font-bold text-cyan-200 cursor-pointer"
        >
          ⚙️ מחולל טעינה אוטומטית (+1/שנ׳) · מחיר: {autoCost}
        </button>
      </div>
    </div>
  );
};

// ---------------- 6. UNIFIED 60FPS CANVAS ACTION GAMES ----------------
type CanvasGameId =
  | 'snake'
  | 'breakout'
  | 'space'
  | 'flappy'
  | 'dodge'
  | 'platformer'
  | 'maze'
  | 'tower'
  | 'survivor'
  | 'dino';

const ACTION_GUIDE: Record<CanvasGameId, { title: string; controls: string; goal: string }> = {
  snake: {
    title: 'נחש החוליקים',
    controls: 'חצים / WASD או כפתורי הכיוון למטה',
    goal: 'אספו אנרגיה זהובה מבלי להתנגש בעצמכם',
  },
  breakout: {
    title: 'שובר הלבנים',
    controls: 'הזזת עכבר/אצבע או חצים/A/D',
    goal: 'שברו את כל הלבנים בלי שהכדור יפול',
  },
  space: {
    title: 'פולשי החוליקים',
    controls: 'עכבר/אצבע או חצים/A/D · ירי אוטומטי ורווח',
    goal: 'חסלו את פולשי החלל לפני שיפגעו בכם',
  },
  flappy: {
    title: 'מעופף חוליק',
    controls: 'קליק / נגיעה / רווח / חץ למעלה',
    goal: 'עברו דרך שערי הצינורות בלי לגעת בהם',
  },
  dodge: {
    title: 'גשם המטאורים',
    controls: 'חצים / WASD או הזזה עם העכבר/אצבע',
    goal: 'שרדו את המטאורים הלוהטים עד סוף מד השלב',
  },
  platformer: {
    title: 'מטפס הפלטפורמות',
    controls: 'חצים/A/D או לחיצה ימין/שמאל על המסך',
    goal: 'קפצו מעל הפלטפורמות והגיעו לראש המסך',
  },
  maze: {
    title: 'מבוך האנרגיה',
    controls: 'חצים / WASD / גרירה או כפתורי הכיוון',
    goal: 'נווטו את החוליק אל עיגול היציאה הירוק',
  },
  tower: {
    title: 'מגדל החוליקים',
    controls: 'קליק / נגיעה / רווח להפלת קומה',
    goal: 'הניחו כל קומה בדיוק מעל הקודמת',
  },
  survivor: {
    title: 'שורד הזירה',
    controls: 'חצים / WASD / הזזה · ירי לייזר אוטומטי',
    goal: 'התחמקו מהאויבים בזמן שהחוליק תוקף את הקרובים',
  },
  dino: {
    title: 'דינו חוליק',
    controls: 'רווח/חץ למעלה/קליק לקפיצה · חץ למטה להתכופפות',
    goal: 'דלגו מעל קקטוסים והתכופפו מתחת לרחפנים',
  },
};

interface FxParticle {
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

interface FxPopup {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  alpha: number;
}

const FX_PARTICLE_CAP = 88;
const FX_POPUP_CAP = 14;

const CanvasActionGame: React.FC<{
  gameId: CanvasGameId;
  activeHolik: HolikDef;
  onEarnStageKlonks: (lvl: number) => void;
  onRunFinished: (score: number, level: number) => void;
  onScoreTick: (score: number, level: number) => void;
}> = ({ gameId, activeHolik, onEarnStageKlonks, onRunFinished, onScoreTick }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const buffs = aggregateGameBuffs(activeHolik, gameId);
  const pointerRef = useRef({ x: 360, y: 210, down: false, hover: false });
  const keysRef = useRef<Record<string, boolean>>({});
  const touchDirRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const stateRef = useRef<Record<string, any>>({});

  const [phase, setPhase] = useState<'READY' | 'PLAYING' | 'PAUSED' | 'GAME_OVER'>('READY');
  const [mutedUi, setMutedUi] = useState<boolean>(() => getMuted());
  const phaseRef = useRef<'READY' | 'PLAYING' | 'PAUSED' | 'GAME_OVER'>('READY');
  const [hud, setHud] = useState({
    score: 0,
    level: 1,
    lives: 1,
    shield: buffs.shieldCharges,
    progressText: '0/5',
    progressPct: 0,
  });

  const fxParticlesRef = useRef<FxParticle[]>(
    Array.from({ length: FX_PARTICLE_CAP }, () => ({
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
  const fxParticleCursorRef = useRef(0);

  const fxPopupsRef = useRef<FxPopup[]>(
    Array.from({ length: FX_POPUP_CAP }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -0.9,
      text: '',
      color: '#fbbf24',
      alpha: 0,
    }))
  );
  const fxPopupCursorRef = useRef(0);
  const shakeRef = useRef(0);

  const spawnBurst = useCallback((x: number, y: number, color: string, count = 12) => {
    const pool = fxParticlesRef.current;
    for (let i = 0; i < count; i++) {
      const idx = fxParticleCursorRef.current % FX_PARTICLE_CAP;
      fxParticleCursorRef.current += 1;
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = 1.4 + Math.random() * 3.8;
      const p = pool[idx];
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.r = 2 + Math.random() * 2.8;
      p.color = color;
      p.alpha = 1;
      p.decay = 0.025 + Math.random() * 0.02;
    }
  }, []);

  const pushPopup = useCallback((x: number, y: number, text: string, color: string) => {
    const pool = fxPopupsRef.current;
    const idx = fxPopupCursorRef.current % FX_POPUP_CAP;
    fxPopupCursorRef.current += 1;
    const pop = pool[idx];
    pop.active = true;
    pop.x = x;
    pop.y = y;
    pop.vy = -0.95;
    pop.text = text;
    pop.color = color;
    pop.alpha = 1;
  }, []);

  const W = 720;
  const H = 420;

  const buildLevelState = useCallback(
    (lvl: number, prevScore: number, keepShield?: number, keepLives?: number) => {
      const shield = keepShield ?? buffs.shieldCharges;
      if (gameId === 'snake') {
        const initCells = [
          { x: 10, y: 8 },
          { x: 9, y: 8 },
          { x: 8, y: 8 },
        ];
        return {
          level: lvl,
          score: prevScore,
          stageProgress: 0,
          stageGoal: 4 + lvl,
          cells: initCells,
          dx: 1,
          dy: 0,
          turnQueue: [] as GridVec[],
          food: pickFreeSnakeFood(30, 17, initCells),
          stepMsAcc: 0,
          shield,
          lives: 1 + buffs.extraLives,
          invulnUntil: 0,
        };
      }
      if (gameId === 'breakout') {
        const bricks: { x: number; y: number; w: number; h: number; color: string; alive: boolean }[] = [];
        const rows = Math.min(5, 2 + lvl);
        const colors = ['#f43f5e', '#f59e0b', '#22d3ee', '#a855f7', '#10b981'];
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < 8; c++) {
            bricks.push({ x: 46 + c * 80, y: 42 + r * 28, w: 70, h: 18, color: colors[r % colors.length], alive: true });
          }
        }
        return {
          level: lvl,
          score: prevScore,
          paddleX: W / 2,
          ballX: W / 2,
          ballY: H - 64,
          vx: 3.7 * (Math.random() > 0.5 ? 1 : -1),
          vy: -4.2,
          bricks,
          gems: [] as { x: number; y: number; vy: number; color: string }[],
          lives: keepLives ?? 3 + buffs.extraLives,
          shield,
        };
      }
      if (gameId === 'space') {
        const enemies: { x: number; y: number; dx: number; alive: boolean }[] = [];
        for (let r = 0; r < Math.min(4, 1 + lvl); r++) {
          for (let c = 0; c < 7; c++) {
            enemies.push({ x: 120 + c * 75, y: 46 + r * 40, dx: 1.3 + lvl * 0.22, alive: true });
          }
        }
        return {
          level: lvl,
          score: prevScore,
          shipX: W / 2,
          bullets: [] as { x: number; y: number }[],
          enemyBolts: [] as { x: number; y: number }[],
          enemies,
          cooldownFrames: 0,
          enemyShotFrames: 0,
          lives: keepLives ?? 2 + buffs.extraLives,
          shield,
          invulnUntil: 0,
        };
      }
      if (gameId === 'flappy') {
        return {
          level: lvl,
          score: prevScore,
          y: H / 2,
          vy: 0,
          flapReq: false,
          pipes: [
            { x: 460, gapY: 185, passed: false },
            { x: 720, gapY: 225, passed: false },
          ],
          passedInStage: 0,
          stageGoal: 4 + lvl,
          shield,
          lives: 1 + buffs.extraLives,
          invulnUntil: 0,
        };
      }
      if (gameId === 'dodge' || gameId === 'survivor') {
        const foeCount = 5 + lvl * 2;
        return {
          level: lvl,
          score: prevScore,
          px: W / 2,
          py: H / 2,
          timer: 0,
          stageFrames: 680,
          foes: Array.from({ length: foeCount }, (_, i) => {
            if (gameId === 'dodge') {
              return {
                x: ((i + 0.5) / foeCount) * (W - 40) + 20,
                y: -30 - (i % 4) * 90,
                vx: (Math.random() - 0.5) * 0.9,
                vy: 2.3 + lvl * 0.34,
                dash: false,
              };
            }
            const onLeft = i % 2 === 0;
            return {
              x: onLeft ? 22 : W - 22,
              y: 40 + ((i * 79) % (H - 80)),
              vx: 0,
              vy: 0,
              dash: i % 4 === 0 && lvl >= 2,
            };
          }),
          beam: null as { x1: number; y1: number; x2: number; y2: number; ttl: number } | null,
          pulseTimer: 0,
          lives: keepLives ?? 1 + buffs.extraLives,
          shield,
          invulnUntil: 0,
        };
      }
      if (gameId === 'platformer') {
        // Guaranteed reachable staggered platforms from bottom (y=365) upward (step <= 54px)
        const plats: { x: number; y: number; w: number; spring?: boolean }[] = [
          { x: W / 2 - 65, y: H - 46, w: 130 },
        ];
        for (let i = 1; i <= 6; i++) {
          const prevX = plats[i - 1].x;
          const offset = (i % 2 === 0 ? 1 : -1) * (110 + ((i * 37) % 70));
          const x = Math.max(40, Math.min(W - 155, prevX + offset));
          plats.push({
            x,
            y: H - 46 - i * 52,
            w: 112,
            spring: i === 3,
          });
        }
        return {
          level: lvl,
          score: prevScore,
          px: W / 2,
          py: H - 62,
          vx: 0,
          vy: -8.6,
          plats,
          shield,
          lives: 1 + buffs.extraLives,
        };
      }
      if (gameId === 'maze') {
        const maze = generateSolvableMaze(lvl);
        const cellW = (W - 40) / maze.cols;
        const cellH = (H - 40) / maze.rows;
        return {
          level: lvl,
          score: prevScore,
          maze,
          cellW,
          cellH,
          px: 20 + (maze.start.c + 0.5) * cellW,
          py: 20 + (maze.start.r + 0.5) * cellH,
          goalX: 20 + (maze.goal.c + 0.5) * cellW,
          goalY: 20 + (maze.goal.r + 0.5) * cellH,
          shield,
          lives: 1,
        };
      }
      if (gameId === 'tower') {
        return {
          level: lvl,
          score: prevScore,
          stack: [{ x: W / 2 - 90, w: 180, y: H - 36 }],
          mover: { x: 40, w: 180, vx: 4.1 + lvl * 0.55 },
          dropReq: false,
          perfectStreak: 0,
          cameraOffset: 0,
          shield,
          lives: 1,
        };
      }
      // dino
      return {
        level: lvl,
        score: prevScore,
        y: H - 56,
        vy: 0,
        ducking: false,
        jumpReq: false,
        obstacles: [{ x: 650, w: 24, h: 42, flying: false, passed: false }],
        passedInStage: 0,
        stageGoal: 4 + lvl,
        shield,
        lives: keepLives ?? 1 + buffs.extraLives,
        invulnUntil: 0,
      };
    },
    [buffs.extraLives, buffs.shieldCharges, gameId]
  );

  const syncHudFromState = useCallback(
    (s: Record<string, any>) => {
      let progressText = '';
      let progressPct = 0;
      if (gameId === 'snake') {
        progressText = `${s.stageProgress}/${s.stageGoal}`;
        progressPct = Math.round((s.stageProgress / Math.max(1, s.stageGoal)) * 100);
      } else if (gameId === 'breakout') {
        const broken = s.bricks.filter((b: any) => !b.alive).length;
        progressText = `${broken}/${s.bricks.length}`;
        progressPct = Math.round((broken / Math.max(1, s.bricks.length)) * 100);
      } else if (gameId === 'space') {
        const downed = s.enemies.filter((e: any) => !e.alive).length;
        progressText = `${downed}/${s.enemies.length}`;
        progressPct = Math.round((downed / Math.max(1, s.enemies.length)) * 100);
      } else if (gameId === 'flappy' || gameId === 'dino') {
        progressText = `${s.passedInStage}/${s.stageGoal}`;
        progressPct = Math.round((s.passedInStage / Math.max(1, s.stageGoal)) * 100);
      } else if (gameId === 'dodge' || gameId === 'survivor') {
        progressPct = Math.min(100, Math.round((s.timer / Math.max(1, s.stageFrames)) * 100));
        progressText = `${progressPct}%`;
      } else if (gameId === 'tower') {
        const floors = Math.max(0, s.stack.length - 1);
        progressText = `${floors}/8`;
        progressPct = Math.round((floors / 8) * 100);
      } else if (gameId === 'maze') {
        const dist = Math.hypot(s.goalX - s.px, s.goalY - s.py);
        const startDist = Math.max(1, Math.hypot(s.goalX - (20 + (s.maze.start.c + 0.5) * s.cellW), s.goalY - (20 + (s.maze.start.r + 0.5) * s.cellH)));
        progressPct = Math.max(0, Math.min(99, Math.round((1 - dist / startDist) * 100)));
        progressText = `${progressPct}% אל הפורטל`;
      } else if (gameId === 'platformer') {
        progressPct = Math.max(0, Math.min(100, Math.round(((H - s.py) / (H - 26)) * 100)));
        progressText = `${progressPct}% גובה`;
      }

      setHud((prev) => {
        const nextLives = s.lives ?? 1;
        const nextShield = s.shield ?? 0;
        if (
          prev.score === s.score &&
          prev.level === s.level &&
          prev.lives === nextLives &&
          prev.shield === nextShield &&
          prev.progressText === progressText &&
          prev.progressPct === progressPct
        ) {
          return prev;
        }
        return {
          score: s.score,
          level: s.level,
          lives: nextLives,
          shield: nextShield,
          progressText,
          progressPct,
        };
      });
    },
    [gameId]
  );

  const activeHolikRef = useRef(activeHolik);
  const buffsRef = useRef(buffs);
  const onEarnStageKlonksRef = useRef(onEarnStageKlonks);
  const onRunFinishedRef = useRef(onRunFinished);
  const onScoreTickRef = useRef(onScoreTick);
  useEffect(() => {
    activeHolikRef.current = activeHolik;
    buffsRef.current = buffs;
    onEarnStageKlonksRef.current = onEarnStageKlonks;
    onRunFinishedRef.current = onRunFinished;
    onScoreTickRef.current = onScoreTick;
  }, [activeHolik, buffs, onEarnStageKlonks, onRunFinished, onScoreTick]);

  const resetAndStart = useCallback(
    (nextPhase: 'READY' | 'PLAYING') => {
      const fresh = buildLevelState(1, 0);
      stateRef.current = fresh;
      phaseRef.current = nextPhase;
      setPhase(nextPhase);
      syncHudFromState(fresh);
      onScoreTickRef.current(0, 1);
    },
    [buildLevelState, syncHudFromState]
  );

  const buildLevelStateRef = useRef(buildLevelState);
  const syncHudFromStateRef = useRef(syncHudFromState);
  const resetAndStartRef = useRef(resetAndStart);
  useEffect(() => {
    buildLevelStateRef.current = buildLevelState;
    syncHudFromStateRef.current = syncHudFromState;
    resetAndStartRef.current = resetAndStart;
  }, [buildLevelState, syncHudFromState, resetAndStart]);

  useEffect(() => {
    resetAndStartRef.current('READY');
  }, [gameId]);

  useEffect(() => {
    const queueSnake = (dx: number, dy: number) => {
      const st = stateRef.current;
      st.turnQueue = enqueueSnakeTurn(st.turnQueue || [], { dx: st.dx, dy: st.dy }, { dx, dy });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      keysRef.current[e.code] = true;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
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

      if (phaseRef.current === 'READY' && (e.code === 'Space' || e.code === 'Enter')) {
        phaseRef.current = 'PLAYING';
        setPhase('PLAYING');
        return;
      }
      if (phaseRef.current === 'GAME_OVER' && (e.code === 'Space' || e.code === 'Enter')) {
        resetAndStartRef.current('PLAYING');
        return;
      }

      if (gameId === 'flappy' && (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW')) {
        stateRef.current.flapReq = true;
      }
      if (gameId === 'dino' && (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW')) {
        stateRef.current.jumpReq = true;
      }
      if (gameId === 'tower' && (e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        stateRef.current.dropReq = true;
      }
      if (gameId === 'snake') {
        if (e.code === 'ArrowUp' || e.code === 'KeyW') queueSnake(0, -1);
        else if (e.code === 'ArrowDown' || e.code === 'KeyS') queueSnake(0, 1);
        else if (e.code === 'ArrowLeft' || e.code === 'KeyA') queueSnake(-1, 0);
        else if (e.code === 'ArrowRight' || e.code === 'KeyD') queueSnake(1, 0);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    const onBlur = () => {
      keysRef.current = {};
      touchDirRef.current = { dx: 0, dy: 0 };
      pointerRef.current.down = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [gameId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);

    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = W;
    bgCanvas.height = H;
    const bgCtx = bgCanvas.getContext('2d');
    if (bgCtx) {
      const bg = bgCtx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#030712');
      bg.addColorStop(1, '#091124');
      bgCtx.fillStyle = bg;
      bgCtx.fillRect(0, 0, W, H);
      bgCtx.strokeStyle = 'rgba(148,163,184,0.06)';
      bgCtx.lineWidth = 1;
      bgCtx.beginPath();
      for (let gx = 0; gx < W; gx += 36) {
        bgCtx.moveTo(gx, 0);
        bgCtx.lineTo(gx, H);
      }
      bgCtx.stroke();
    }

    let animId = 0;
    let idleTimerId: number | null = null;
    let disposed = false;
    let lastTime = performance.now();
    let hudFrames = 0;

    const triggerGameOver = (s: Record<string, any>) => {
      if (phaseRef.current === 'GAME_OVER') return;
      shakeRef.current = 12;
      phaseRef.current = 'GAME_OVER';
      setPhase('GAME_OVER');
      syncHudFromStateRef.current(s);
      playTone(165, 0.22, 'sawtooth', 0.07);
      onRunFinishedRef.current(s.score, s.level);
    };

    const absorbOrLoseLife = (s: Record<string, any>, now: number): boolean => {
      if (now < (s.invulnUntil || 0)) return false;
      if (s.shield > 0) {
        s.shield -= 1;
        s.invulnUntil = now + 1100;
        playTone(620, 0.12, 'triangle', 0.06);
        return false;
      }
      if ((s.lives ?? 1) > 1) {
        s.lives -= 1;
        s.invulnUntil = now + 1100;
        playTone(230, 0.14, 'sawtooth', 0.06);
        return false;
      }
      s.lives = 0;
      triggerGameOver(s);
      return true;
    };

    const frame = (now: number) => {
      if (disposed) return;
      const dtMs = Math.min(40, Math.max(4, now - lastTime));
      const dt = dtMs / 16.667;
      lastTime = now;

      const s = stateRef.current;
      const curHolik = activeHolikRef.current;
      const curBuffs = buffsRef.current;
      const ptr = pointerRef.current;
      const keys = keysRef.current;
      const touch = touchDirRef.current;
      const playing = phaseRef.current === 'PLAYING';

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.save();
      if (shakeRef.current > 0) {
        shakeRef.current = Math.max(0, shakeRef.current - dt);
        const mag = Math.min(6, shakeRef.current * 0.85);
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      if (bgCtx) {
        ctx.drawImage(bgCanvas, 0, 0, W, H);
      } else {
        ctx.fillStyle = '#030712';
        ctx.fillRect(0, 0, W, H);
      }

      // Parallax cosmic stars
      ctx.fillStyle = 'rgba(226, 232, 240, 0.28)';
      for (let st = 0; st < 26; st++) {
        const sx = (st * 139 + Math.floor(now * 0.015 * ((st % 3) + 1))) % W;
        const sy = (st * 73 + 19) % H;
        ctx.fillRect(sx, sy, st % 3 === 0 ? 2 : 1.2, st % 3 === 0 ? 2 : 1.2);
      }

      if (gameId === 'snake') {
        if (playing) {
          s.stepMsAcc += dtMs;
          const stepDelay = Math.max(75, 145 - s.level * 10);
          if (s.stepMsAcc >= stepDelay) {
            s.stepMsAcc = 0;
            if (Array.isArray(s.turnQueue) && s.turnQueue.length > 0) {
              const nextDir = s.turnQueue.shift() as GridVec;
              s.dx = nextDir.dx;
              s.dy = nextDir.dy;
            }
            const head = s.cells[0];
            const nx = (head.x + s.dx + 30) % 30;
            const ny = (head.y + s.dy + 17) % 17;
            const willEat = nx === s.food.x && ny === s.food.y;
            const bodyToCheck = willEat ? s.cells : s.cells.slice(0, -1);
            if (bodyToCheck.some((c: any) => c.x === nx && c.y === ny)) {
              if (s.shield > 0) {
                s.shield -= 1;
                shakeRef.current = 7;
                playTone(620, 0.1, 'triangle', 0.06);
              } else {
                triggerGameOver(s);
              }
            } else {
              const nextCells = [{ x: nx, y: ny }, ...s.cells];
              if (willEat) {
                const pts = Math.round(30 * curBuffs.scoreMult);
                s.score += pts;
                s.stageProgress += 1;
                spawnBurst(nx * 24 + 12, ny * 24 + 12, '#fbbf24', 14);
                pushPopup(nx * 24 + 12, ny * 24, `+${pts}`, '#fde047');
                onScoreTickRef.current(s.score, s.level);
                playTone(720, 0.07, 'triangle', 0.05);
                s.food = pickFreeSnakeFood(30, 17, nextCells);
                if (s.stageProgress >= s.stageGoal) {
                  const cleared = s.level;
                  s.level += 1;
                  s.stageProgress = 0;
                  s.stageGoal = 4 + s.level;
                  pushPopup(W / 2, H * 0.35, `שלב ${s.level}! +קלונקים`, '#34d399');
                  onEarnStageKlonksRef.current(cleared);
                }
              } else {
                nextCells.pop();
              }
              s.cells = nextCells;
            }
          }
        }
        const fx = s.food.x * 24 + 12;
        const fy = s.food.y * 24 + 12;
        ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
        ctx.beginPath();
        ctx.arc(fx, fy, 13 + Math.sin(now * 0.008) * 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(fx, fy, 8, 0, Math.PI * 2);
        ctx.fill();
        s.cells.forEach((c: any, idx: number) => {
          drawStyledHolik(
            ctx,
            { x: c.x * 24 + 12, y: c.y * 24 + 12, r: idx === 0 ? 11 : 9, seed: idx },
            curHolik,
            now,
            idx === 0
          );
        });
      } else if (gameId === 'breakout') {
        const paddleW = 110 + Math.min(44, curBuffs.magnetBonusPx * 0.5);
        const halfPad = paddleW / 2;
        if (playing) {
          if (keys.ArrowLeft || keys.KeyA) s.paddleX -= 7.6 * curBuffs.speedMult * dt;
          if (keys.ArrowRight || keys.KeyD) s.paddleX += 7.6 * curBuffs.speedMult * dt;
          if (ptr.down || ptr.hover) s.paddleX = ptr.x;
          s.paddleX = Math.max(halfPad + 4, Math.min(W - halfPad - 4, s.paddleX));

          s.ballX += s.vx * dt;
          s.ballY += s.vy * dt;
          if (s.ballX < 10) {
            s.ballX = 10;
            s.vx = Math.abs(s.vx);
          } else if (s.ballX > W - 10) {
            s.ballX = W - 10;
            s.vx = -Math.abs(s.vx);
          }
          if (s.ballY < 10) {
            s.ballY = 10;
            s.vy = Math.abs(s.vy);
          }
          if (s.vy > 0 && s.ballY > H - 44 && s.ballY < H - 18 && Math.abs(s.ballX - s.paddleX) < halfPad + 8) {
            s.vy = -Math.max(4.0, Math.abs(s.vy));
            s.vx = Math.max(-6.2, Math.min(6.2, ((s.ballX - s.paddleX) / halfPad) * 5.8));
            spawnBurst(s.ballX, H - 36, '#38bdf8', 7);
            playTone(540, 0.05, 'sine', 0.05);
          }
          if (s.ballY > H + 15) {
            s.lives -= 1;
            shakeRef.current = 8;
            if (s.lives <= 0) {
              triggerGameOver(s);
            } else {
              s.ballX = s.paddleX;
              s.ballY = H - 64;
              s.vy = -4.2;
              playTone(220, 0.12, 'sawtooth', 0.05);
            }
          }

          if (Array.isArray(s.gems)) {
            for (let gi = s.gems.length - 1; gi >= 0; gi--) {
              const g = s.gems[gi];
              g.y += g.vy * dt;
              if (Math.abs(g.x - s.paddleX) < halfPad + 10 && g.y > H - 44 && g.y < H - 16) {
                const bonus = Math.round(50 * curBuffs.scoreMult);
                s.score += bonus;
                spawnBurst(g.x, g.y, '#fde047', 12);
                pushPopup(g.x, g.y - 12, `+${bonus}!`, '#fde047');
                playTone(860, 0.08, 'triangle', 0.06);
                s.gems.splice(gi, 1);
                continue;
              }
              if (g.y > H + 16) s.gems.splice(gi, 1);
            }
          }
        }
        let aliveCount = 0;
        let hitBrickThisFrame = false;
        for (const b of s.bricks) {
          if (!b.alive) continue;
          if (
            playing &&
            !hitBrickThisFrame &&
            s.ballX + 9 > b.x &&
            s.ballX - 9 < b.x + b.w &&
            s.ballY + 9 > b.y &&
            s.ballY - 9 < b.y + b.h
          ) {
            b.alive = false;
            hitBrickThisFrame = true;
            const overlapX = Math.min(Math.abs(s.ballX - b.x), Math.abs(s.ballX - (b.x + b.w)));
            const overlapY = Math.min(Math.abs(s.ballY - b.y), Math.abs(s.ballY - (b.y + b.h)));
            if (overlapX < overlapY) s.vx *= -1;
            else s.vy *= -1;
            const pts = Math.round(25 * curBuffs.scoreMult);
            s.score += pts;
            spawnBurst(b.x + b.w / 2, b.y + b.h / 2, b.color, 10);
            if (Math.random() < 0.16 && Array.isArray(s.gems)) {
              s.gems.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, vy: 2.4, color: '#fde047' });
            }
            onScoreTickRef.current(s.score, s.level);
            playTone(680, 0.05, 'triangle', 0.05);
          } else {
            aliveCount++;
            ctx.fillStyle = b.color;
            ctx.beginPath();
            ctx.roundRect(b.x, b.y, b.w, b.h, 5);
            ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.22)';
            ctx.fillRect(b.x + 4, b.y + 2, b.w - 8, 3);
          }
        }
        if (Array.isArray(s.gems)) {
          for (const g of s.gems) {
            ctx.fillStyle = '#fde047';
            ctx.beginPath();
            ctx.arc(g.x, g.y, 7, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        if (playing && aliveCount === 0) {
          const cleared = s.level;
          onEarnStageKlonksRef.current(cleared);
          pushPopup(W / 2, H * 0.4, `שלב ${cleared + 1}!`, '#34d399');
          stateRef.current = buildLevelStateRef.current(cleared + 1, s.score, s.shield, s.lives);
        }
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.roundRect(s.paddleX - halfPad, H - 36, paddleW, 13, 6.5);
        ctx.fill();
        drawStyledHolik(ctx, { x: s.ballX, y: s.ballY, r: 10, vx: s.vx, vy: s.vy }, curHolik, now, true);
      } else if (gameId === 'space') {
        if (playing) {
          if (keys.ArrowLeft || keys.KeyA) s.shipX -= 6.4 * curBuffs.speedMult * dt;
          if (keys.ArrowRight || keys.KeyD) s.shipX += 6.4 * curBuffs.speedMult * dt;
          if (ptr.down || ptr.hover) s.shipX = ptr.x;
          s.shipX = Math.max(30, Math.min(W - 30, s.shipX));

          s.cooldownFrames += dt;
          if (s.cooldownFrames >= 14 || (keys.Space && s.cooldownFrames >= 8)) {
            s.cooldownFrames = 0;
            if (curBuffs.powerMult > 1.15) {
              s.bullets.push({ x: s.shipX - 8, y: H - 46 }, { x: s.shipX + 8, y: H - 46 });
            } else {
              s.bullets.push({ x: s.shipX, y: H - 46 });
            }
          }

          s.enemyShotFrames += dt;
          const aliveEnemies = s.enemies.filter((e: any) => e.alive);
          if (aliveEnemies.length > 0 && s.enemyShotFrames >= Math.max(36, 76 - s.level * 7)) {
            s.enemyShotFrames = 0;
            const shooter = aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)];
            s.enemyBolts.push({ x: shooter.x, y: shooter.y + 12 });
          }

          s.bullets = s.bullets.filter((b: any) => b.y > -12);
          s.enemyBolts = s.enemyBolts.filter((b: any) => b.y < H + 12);

          for (const b of s.bullets) b.y -= 8.8 * dt;
          for (const eb of s.enemyBolts) {
            eb.y += (3.8 + s.level * 0.25) * dt;
            if (Math.hypot(eb.x - s.shipX, eb.y - (H - 32)) < 18) {
              eb.y = H + 50;
              shakeRef.current = 9;
              spawnBurst(s.shipX, H - 32, '#fb7185', 14);
              absorbOrLoseLife(s, now);
            }
          }

          let hitEdge = false;
          let breached = false;
          for (const en of s.enemies) {
            if (!en.alive) continue;
            en.x += en.dx * dt;
            if (en.x < 28 || en.x > W - 28) hitEdge = true;
            if (en.y >= H - 56) breached = true;
            for (const b of s.bullets) {
              if (Math.hypot(b.x - en.x, b.y - en.y) < 18) {
                en.alive = false;
                b.y = -100;
                const pts = Math.round(30 * curBuffs.scoreMult);
                s.score += pts;
                spawnBurst(en.x, en.y, '#fb7185', 12);
                onScoreTickRef.current(s.score, s.level);
                playTone(620, 0.05, 'triangle', 0.04);
                break;
              }
            }
          }
          if (hitEdge) {
            s.enemies.forEach((en: any) => {
              en.dx *= -1;
              en.y += 16;
            });
          }
          if (breached) {
            triggerGameOver(s);
          } else if (s.enemies.every((en: any) => !en.alive)) {
            const cleared = s.level;
            onEarnStageKlonksRef.current(cleared);
            pushPopup(W / 2, H * 0.4, `גל ${cleared + 1}!`, '#34d399');
            stateRef.current = buildLevelStateRef.current(cleared + 1, s.score, s.shield, s.lives);
          }
        }

        ctx.fillStyle = '#22d3ee';
        for (const b of s.bullets) {
          ctx.beginPath();
          ctx.roundRect(b.x - 2, b.y - 9, 4, 14, 2);
          ctx.fill();
        }
        ctx.fillStyle = '#fb7185';
        for (const eb of s.enemyBolts) {
          ctx.beginPath();
          ctx.roundRect(eb.x - 2.5, eb.y - 6, 5, 11, 2.5);
          ctx.fill();
        }
        for (const en of s.enemies) {
          if (!en.alive) continue;
          ctx.fillStyle = '#e11d48';
          ctx.beginPath();
          ctx.roundRect(en.x - 14, en.y - 10, 28, 20, 5);
          ctx.fill();
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(en.x - 7, en.y - 3, 4, 4);
          ctx.fillRect(en.x + 3, en.y - 3, 4, 4);
        }
        if (now >= (s.invulnUntil || 0) || Math.floor(now / 90) % 2 === 0) {
          drawStyledHolik(ctx, { x: s.shipX, y: H - 32, r: 15 }, curHolik, now, true);
        }
      } else if (gameId === 'flappy') {
        if (playing) {
          if (s.flapReq || ptr.down) {
            s.vy = -7.0;
            s.flapReq = false;
            ptr.down = false;
            spawnBurst(170, s.y + 8, '#38bdf8', 5);
            playTone(540, 0.05, 'sine', 0.04);
          }
          s.vy += 0.35 * dt;
          s.y += s.vy * dt;
          if (s.y < 14 || s.y > H - 14) {
            triggerGameOver(s);
          }
          for (const pipe of s.pipes) {
            pipe.x -= (3.1 + s.level * 0.25) * dt;
            if (pipe.x < -50) {
              pipe.x = W + 60;
              pipe.gapY = 100 + Math.random() * (H - 220);
              pipe.passed = false;
            }
            if (Math.abs(180 - (pipe.x + 22)) < 28 && Math.abs(s.y - pipe.gapY) > 56) {
              shakeRef.current = 8;
              if (absorbOrLoseLife(s, now)) break;
            }
            if (!pipe.passed && pipe.x + 44 < 180) {
              pipe.passed = true;
              const pts = Math.round(40 * curBuffs.scoreMult);
              s.score += pts;
              s.passedInStage += 1;
              pushPopup(180, s.y - 22, `+${pts}`, '#34d399');
              onScoreTickRef.current(s.score, s.level);
              if (s.passedInStage >= s.stageGoal) {
                const cleared = s.level;
                s.level += 1;
                s.passedInStage = 0;
                s.stageGoal = 4 + s.level;
                pushPopup(W / 2, H * 0.3, `שלב ${s.level}!`, '#fbbf24');
                onEarnStageKlonksRef.current(cleared);
              }
            }
          }
        }
        for (const pipe of s.pipes) {
          ctx.fillStyle = '#16a34a';
          ctx.fillRect(pipe.x, 0, 44, pipe.gapY - 68);
          ctx.fillRect(pipe.x, pipe.gapY + 68, 44, H - (pipe.gapY + 68));
          ctx.fillStyle = '#4ade80';
          ctx.beginPath();
          ctx.roundRect(pipe.x - 4, pipe.gapY - 82, 52, 14, 4);
          ctx.roundRect(pipe.x - 4, pipe.gapY + 68, 52, 14, 4);
          ctx.fill();
        }
        drawStyledHolik(ctx, { x: 180, y: s.y, r: 14, vy: s.vy }, curHolik, now, true);
      } else if (gameId === 'dodge' || gameId === 'survivor') {
        if (playing) {
          const sp = 4.6 * curBuffs.speedMult * dt;
          if (keys.ArrowLeft || keys.KeyA) s.px -= sp;
          if (keys.ArrowRight || keys.KeyD) s.px += sp;
          if (keys.ArrowUp || keys.KeyW) s.py -= sp;
          if (keys.ArrowDown || keys.KeyS) s.py += sp;
          if (touch.dx !== 0 || touch.dy !== 0) {
            s.px += touch.dx * sp;
            s.py += touch.dy * sp;
          } else if (ptr.down) {
            s.px += (ptr.x - s.px) * 0.14 * dt;
            s.py += (ptr.y - s.py) * 0.14 * dt;
          }
          s.px = Math.max(18, Math.min(W - 18, s.px));
          s.py = Math.max(18, Math.min(H - 18, s.py));
          s.timer += dt;

          for (const f of s.foes) {
            if (gameId === 'dodge') {
              f.y += f.vy * dt;
              f.x = Math.max(16, Math.min(W - 16, f.x + (f.vx || 0) * dt));
              if (f.y > H + 20) {
                f.y = -20;
                f.x = 20 + Math.random() * (W - 40);
                s.score += Math.round(5 * curBuffs.scoreMult);
                onScoreTickRef.current(s.score, s.level);
              }
            } else {
              const ang = Math.atan2(s.py - f.y, s.px - f.x);
              const foeSpeed = (f.dash ? 2.15 : 1.45) + s.level * 0.22;
              f.x += Math.cos(ang) * foeSpeed * dt;
              f.y += Math.sin(ang) * foeSpeed * dt;
            }
            if (Math.hypot(f.x - s.px, f.y - s.py) < 22) {
              if (absorbOrLoseLife(s, now)) break;
              // Push collided foe safely away if shield absorbed
              f.y = -30;
            }
          }

          if (gameId === 'survivor' && phaseRef.current === 'PLAYING') {
            s.pulseTimer += dt;
            if (s.pulseTimer >= 36) {
              s.pulseTimer = 0;
              let nearest = s.foes[0];
              let bestD = Infinity;
              for (const f of s.foes) {
                const d = Math.hypot(f.x - s.px, f.y - s.py);
                if (d < bestD) {
                  bestD = d;
                  nearest = f;
                }
              }
              if (nearest) {
                s.beam = { x1: s.px, y1: s.py, x2: nearest.x, y2: nearest.y, ttl: 10 };
                spawnBurst(nearest.x, nearest.y, '#22d3ee', 10);
                const pts = Math.round(20 * curBuffs.scoreMult);
                pushPopup(nearest.x, nearest.y - 10, `+${pts}`, '#67e8f9');
                // Respawn safely along perimeter well away from player (>=180px)
                let rx = s.px < W / 2 ? W - 20 : 20;
                let ry = Math.random() * (H - 40) + 20;
                if (Math.hypot(rx - s.px, ry - s.py) < 180) {
                  ry = s.py < H / 2 ? H - 20 : 20;
                }
                nearest.x = rx;
                nearest.y = ry;
                s.score += pts;
                onScoreTickRef.current(s.score, s.level);
                playTone(760, 0.05, 'triangle', 0.04);
              }
            }
          }

          if (s.beam) {
            s.beam.ttl -= dt;
            if (s.beam.ttl <= 0) s.beam = null;
          }

          if (phaseRef.current === 'PLAYING' && s.timer >= s.stageFrames) {
            const cleared = s.level;
            spawnBurst(s.px, s.py, '#fde047', 20);
            pushPopup(W / 2, H / 2 - 20, `שלב ${cleared} הושלם!`, '#fde047');
            onEarnStageKlonksRef.current(cleared);
            stateRef.current = buildLevelStateRef.current(cleared + 1, s.score + 50, s.shield, s.lives);
          }
        }

        if (s.beam) {
          ctx.save();
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.4)';
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(s.beam.x1, s.beam.y1);
          ctx.lineTo(s.beam.x2, s.beam.y2);
          ctx.stroke();
          ctx.strokeStyle = '#67e8f9';
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.restore();
        }
        for (const f of s.foes) {
          const grad = ctx.createRadialGradient(f.x - 3, f.y - 3, 2, f.x, f.y, 12);
          grad.addColorStop(0, f.dash ? '#fdba74' : '#fda4af');
          grad.addColorStop(1, f.dash ? '#ea580c' : '#be123c');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(f.x, f.y, 11.5, 0, Math.PI * 2);
          ctx.fill();
        }
        if (now >= (s.invulnUntil || 0) || Math.floor(now / 90) % 2 === 0) {
          drawStyledHolik(ctx, { x: s.px, y: s.py, r: 14 }, curHolik, now, true);
        }
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.beginPath();
        ctx.roundRect(16, 10, W - 32, 7, 4);
        ctx.fill();
        ctx.fillStyle = '#22d3ee';
        ctx.beginPath();
        ctx.roundRect(16, 10, Math.max(8, ((W - 32) * Math.min(s.timer, s.stageFrames)) / s.stageFrames), 7, 4);
        ctx.fill();
      } else if (gameId === 'platformer') {
        if (playing) {
          if (keys.ArrowLeft || keys.KeyA || touch.dx < 0) s.vx = -4.6 * curBuffs.speedMult;
          else if (keys.ArrowRight || keys.KeyD || touch.dx > 0) s.vx = 4.6 * curBuffs.speedMult;
          else if (ptr.down) s.vx = (ptr.x > s.px ? 1 : -1) * 4.6 * curBuffs.speedMult;
          else s.vx *= Math.pow(0.84, dt);

          const prevPy = s.py;
          s.vy += 0.34 * dt;
          s.px = (s.px + s.vx * dt + W) % W;
          s.py += s.vy * dt;

          // Continuous swept landing collision prevents falling through platforms at high speed
          if (s.vy > 0) {
            for (const pl of s.plats) {
              if (
                s.px >= pl.x - 10 &&
                s.px <= pl.x + pl.w + 10 &&
                prevPy + 12 <= pl.y + 6 &&
                s.py + 12 >= pl.y
              ) {
                s.py = pl.y - 12;
                s.vy = pl.spring ? -12.2 : -9.4;
                spawnBurst(s.px, pl.y, pl.spring ? '#fde047' : '#2dd4bf', pl.spring ? 12 : 6);
                if (pl.spring) pushPopup(s.px, pl.y - 12, 'ספרינג!', '#fde047');
                playTone(pl.spring ? 740 : 580, 0.05, 'triangle', 0.04);
                break;
              }
            }
          }
          if (s.py <= 26) {
            const cleared = s.level;
            const pts = Math.round(120 * curBuffs.scoreMult);
            s.score += pts;
            spawnBurst(s.px, 26, '#fbbf24', 18);
            pushPopup(s.px, 42, `+${pts} שלב!`, '#fde047');
            onScoreTickRef.current(s.score, cleared);
            onEarnStageKlonksRef.current(cleared);
            stateRef.current = buildLevelStateRef.current(cleared + 1, s.score, s.shield, s.lives);
          } else if (s.py > H + 20) {
            triggerGameOver(s);
          }
        }
        // Glowing finish portal zone at the top of the tower
        ctx.save();
        const goalGrad = ctx.createLinearGradient(0, 0, 0, 30);
        goalGrad.addColorStop(0, 'rgba(251, 191, 36, 0.55)');
        goalGrad.addColorStop(1, 'rgba(251, 191, 36, 0.0)');
        ctx.fillStyle = goalGrad;
        ctx.fillRect(0, 0, W, 30);
        ctx.strokeStyle = '#fbbf24';
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(0, 26);
        ctx.lineTo(W, 26);
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = '#fde68a';
        ctx.font = 'bold 12px "Heebo", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('★ שער הניצחון ★', W / 2, 18);

        for (const pl of s.plats) {
          ctx.fillStyle = pl.spring ? '#f59e0b' : '#0f766e';
          ctx.beginPath();
          ctx.roundRect(pl.x, pl.y, pl.w, 11, 5);
          ctx.fill();
          ctx.fillStyle = pl.spring ? '#fde047' : '#2dd4bf';
          ctx.beginPath();
          ctx.roundRect(pl.x, pl.y, pl.w, 5, [5, 5, 0, 0]);
          ctx.fill();
        }
        drawStyledHolik(ctx, { x: s.px, y: s.py, r: 13 }, curHolik, now, true);
      } else if (gameId === 'maze') {
        const { maze, cellW, cellH } = s;
        if (playing) {
          const sp = 3.8 * curBuffs.speedMult * dt;
          let dx = 0;
          let dy = 0;
          if (keys.ArrowLeft || keys.KeyA || touch.dx < 0) dx -= sp;
          if (keys.ArrowRight || keys.KeyD || touch.dx > 0) dx += sp;
          if (keys.ArrowUp || keys.KeyW || touch.dy < 0) dy -= sp;
          if (keys.ArrowDown || keys.KeyS || touch.dy > 0) dy += sp;
          if (dx === 0 && dy === 0 && ptr.down) {
            const ang = Math.atan2(ptr.y - s.py, ptr.x - s.px);
            if (Math.hypot(ptr.x - s.px, ptr.y - s.py) > 6) {
              dx = Math.cos(ang) * sp;
              dy = Math.sin(ang) * sp;
            }
          }

          const hitsWall = (cx: number, cy: number) => {
            const r = Math.min(10, cellW * 0.28, cellH * 0.28);
            for (let row = 0; row < maze.rows; row++) {
              for (let col = 0; col < maze.cols; col++) {
                if (maze.walls[row][col] !== 1) continue;
                const wx = 20 + col * cellW;
                const wy = 20 + row * cellH;
                if (cx + r > wx && cx - r < wx + cellW && cy + r > wy && cy - r < wy + cellH) {
                  return true;
                }
              }
            }
            return false;
          };

          // Axis-separated wall sliding prevents diagonal snagging
          const tryX = Math.max(24, Math.min(W - 24, s.px + dx));
          if (!hitsWall(tryX, s.py)) s.px = tryX;
          const tryY = Math.max(24, Math.min(H - 24, s.py + dy));
          if (!hitsWall(s.px, tryY)) s.py = tryY;

          if (Math.hypot(s.px - s.goalX, s.py - s.goalY) < Math.min(cellW, cellH) * 0.45) {
            const cleared = s.level;
            const pts = Math.round(110 * curBuffs.scoreMult);
            s.score += pts;
            spawnBurst(s.goalX, s.goalY, '#4ade80', 18);
            pushPopup(s.goalX, s.goalY - 12, `+${pts}`, '#86efac');
            onScoreTickRef.current(s.score, cleared);
            onEarnStageKlonksRef.current(cleared);
            stateRef.current = buildLevelStateRef.current(cleared + 1, s.score, s.shield, s.lives);
          }
        }

        for (let row = 0; row < maze.rows; row++) {
          for (let col = 0; col < maze.cols; col++) {
            if (maze.walls[row][col] === 1) {
              const wx = 20 + col * cellW;
              const wy = 20 + row * cellH;
              ctx.fillStyle = '#6d28d9';
              ctx.beginPath();
              ctx.roundRect(wx + 0.5, wy + 0.5, Math.ceil(cellW) - 1, Math.ceil(cellH) - 1, 4);
              ctx.fill();
              ctx.fillStyle = 'rgba(167, 139, 250, 0.25)';
              ctx.fillRect(wx + 2, wy + 2, Math.max(2, cellW - 4), 3);
            }
          }
        }
        const goalPulse = Math.min(18, cellW * 0.36) + Math.sin(now * 0.007) * 3;
        ctx.strokeStyle = '#86efac';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(s.goalX, s.goalY, goalPulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(s.goalX, s.goalY, Math.min(14, cellW * 0.3), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 10px "Heebo", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('יציאה', s.goalX, s.goalY + 3);
        drawStyledHolik(ctx, { x: s.px, y: s.py, r: Math.min(11, cellW * 0.24) }, curHolik, now, true);
      } else if (gameId === 'tower') {
        if (playing) {
          s.mover.x += s.mover.vx * dt;
          if (s.mover.x < 20) {
            s.mover.x = 20;
            s.mover.vx = Math.abs(s.mover.vx);
          } else if (s.mover.x + s.mover.w > W - 20) {
            s.mover.x = W - 20 - s.mover.w;
            s.mover.vx = -Math.abs(s.mover.vx);
          }
          if (s.dropReq || ptr.down) {
            s.dropReq = false;
            ptr.down = false;
            const top = s.stack[s.stack.length - 1];
            const slice = computeTowerSlice(top.x, top.w, s.mover.x, s.mover.w, 16);
            if (!slice.hit) {
              shakeRef.current = 10;
              spawnBurst(s.mover.x + s.mover.w / 2, top.y - 26, '#f43f5e', 16);
              triggerGameOver(s);
            } else {
              const nextY = top.y - 26;
              s.stack.push({ x: slice.x, w: slice.w, y: nextY });
              s.mover.w = slice.w;
              s.mover.x = slice.x > W / 2 ? 24 : W - slice.w - 24;
              s.perfectStreak = slice.perfect ? s.perfectStreak + 1 : 0;
              const pts = Math.round((slice.perfect ? 55 + s.perfectStreak * 10 : 35) * curBuffs.scoreMult);
              s.score += pts;
              spawnBurst(slice.x + slice.w / 2, nextY, slice.perfect ? '#fde047' : '#38bdf8', slice.perfect ? 16 : 9);
              pushPopup(slice.x + slice.w / 2, nextY - 8, slice.perfect ? `מושלם! +${pts}` : `+${pts}`, slice.perfect ? '#fde047' : '#7dd3fc');
              onScoreTickRef.current(s.score, s.level);
              playTone(slice.perfect ? 780 : 540 + s.stack.length * 28, 0.07, 'triangle', 0.05);
              if (s.stack.length >= 9) {
                const cleared = s.level;
                onEarnStageKlonksRef.current(cleared);
                stateRef.current = buildLevelStateRef.current(cleared + 1, s.score, s.shield, s.lives);
              }
            }
          }
        }
        const topY = s.stack[s.stack.length - 1].y;
        const camOffset = Math.max(0, 120 - topY);
        ctx.save();
        ctx.translate(0, camOffset);
        s.stack.forEach((b: any, idx: number) => {
          ctx.fillStyle = idx % 2 === 0 ? '#ea580c' : '#d97706';
          ctx.beginPath();
          ctx.roundRect(b.x, b.y, b.w, 22, 5);
          ctx.fill();
          ctx.fillStyle = idx % 2 === 0 ? '#fb923c' : '#fbbf24';
          ctx.beginPath();
          ctx.roundRect(b.x + 2, b.y + 2, Math.max(4, b.w - 4), 7, 3);
          ctx.fill();
        });
        const moverY = topY - 28;
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.roundRect(s.mover.x, moverY, s.mover.w, 22, 5);
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.roundRect(s.mover.x + 2, moverY + 2, Math.max(4, s.mover.w - 4), 7, 3);
        ctx.fill();
        drawStyledHolik(ctx, { x: s.mover.x + s.mover.w / 2, y: moverY - 14, r: 12 }, curHolik, now, true);
        ctx.restore();
      } else {
        // dino
        if (playing) {
          s.ducking = Boolean(keys.ArrowDown || keys.KeyS || touch.dy > 0);
          if ((s.jumpReq || ptr.down) && s.y >= H - 58) {
            s.vy = -10.5;
            s.jumpReq = false;
            ptr.down = false;
            spawnBurst(110, H - 42, '#fbbf24', 6);
            playTone(520, 0.06, 'triangle', 0.04);
          }
          s.vy += 0.48 * dt;
          s.y = Math.min(H - 56, s.y + s.vy * dt);

          for (const obs of s.obstacles) {
            obs.x -= (5.2 + s.level * 0.4) * dt;
            if (obs.x < -40) {
              obs.x = W + 60 + Math.random() * 140;
              obs.flying = s.level >= 2 && Math.random() < 0.35;
              obs.h = obs.flying ? 22 : 34 + Math.floor(Math.random() * 14);
              obs.passed = false;
            }
            const obsY = obs.flying ? H - 92 : H - 40 - obs.h;
            const playerTop = s.ducking && s.y >= H - 62 ? s.y + 4 : s.y - 13;
            const playerBottom = s.y + 13;
            if (
              Math.abs(110 - (obs.x + obs.w / 2)) < 20 &&
              playerBottom > obsY + 2 &&
              playerTop < obsY + obs.h
            ) {
              if (absorbOrLoseLife(s, now)) break;
              obs.x = W + 120;
            }
            if (!obs.passed && obs.x + obs.w < 110) {
              obs.passed = true;
              const pts = Math.round(35 * curBuffs.scoreMult);
              s.score += pts;
              s.passedInStage += 1;
              pushPopup(110, s.y - 24, `+${pts}`, '#fde047');
              onScoreTickRef.current(s.score, s.level);
              if (s.passedInStage >= s.stageGoal) {
                const cleared = s.level;
                s.level += 1;
                s.passedInStage = 0;
                s.stageGoal = 4 + s.level;
                spawnBurst(110, s.y, '#4ade80', 16);
                pushPopup(W / 2, H / 2 - 20, `שלב ${cleared} הושלם!`, '#4ade80');
                onEarnStageKlonksRef.current(cleared);
              }
            }
          }
        }
        ctx.fillStyle = '#d97706';
        ctx.fillRect(0, H - 40, W, 6);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.3)';
        ctx.fillRect(0, H - 34, W, 34);
        for (const obs of s.obstacles) {
          const obsY = obs.flying ? H - 92 : H - 40 - obs.h;
          ctx.fillStyle = obs.flying ? '#9333ea' : '#16a34a';
          ctx.beginPath();
          ctx.roundRect(obs.x, obsY, obs.w, obs.h, 6);
          ctx.fill();
          ctx.fillStyle = obs.flying ? '#c084fc' : '#4ade80';
          ctx.beginPath();
          ctx.roundRect(obs.x + 2, obsY + 2, Math.max(4, obs.w - 4), 6, 3);
          ctx.fill();
        }
        const drawR = s.ducking && s.y >= H - 62 ? 11 : 15;
        drawStyledHolik(ctx, { x: 110, y: s.y + (15 - drawR), r: drawR }, curHolik, now, true);
      }

      // Draw Pooled FX Particles & Floating Score Popups
      for (const p of fxParticlesRef.current) {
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

      for (const pop of fxPopupsRef.current) {
        if (!pop.active) continue;
        pop.y += pop.vy * dt;
        pop.alpha -= 0.02 * dt;
        if (pop.alpha <= 0) {
          pop.active = false;
          continue;
        }
        ctx.globalAlpha = pop.alpha;
        ctx.fillStyle = pop.color;
        ctx.font = 'bold 14px "Heebo", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.globalAlpha = 1;

      ctx.restore();

      hudFrames++;
      if (hudFrames % 10 === 0 && playing) {
        syncHudFromStateRef.current(stateRef.current);
      }

      if (playing) {
        animId = requestAnimationFrame(frame);
      } else {
        idleTimerId = window.setTimeout(() => {
          if (!disposed) animId = requestAnimationFrame(frame);
        }, 140);
      }
    };

    animId = requestAnimationFrame(frame);
    return () => {
      disposed = true;
      cancelAnimationFrame(animId);
      if (idleTimerId !== null) window.clearTimeout(idleTimerId);
    };
  }, [gameId, pushPopup, spawnBurst]);

  const guide = ACTION_GUIDE[gameId];
  const needsDpad = gameId === 'snake' || gameId === 'maze';

  const setSnakeOrMazeTouch = (dx: number, dy: number) => {
    touchDirRef.current = { dx, dy };
    if (gameId === 'snake') {
      const st = stateRef.current;
      st.turnQueue = enqueueSnakeTurn(st.turnQueue || [], { dx: st.dx, dy: st.dy }, { dx, dy });
    }
  };

  return (
    <div className="space-y-3">
      {/* Explicit Stage Goal Banner */}
      <div
        data-testid="game-goal-banner"
        className="game-goal-strip game-goal-strip-cyan rounded-xl px-4 py-2.5 flex flex-col gap-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-extrabold text-sky-200">
            🎯 מטרת השלב: {guide.goal}
          </span>
          <span className="font-mono-tech tabular-nums font-bold text-amber-300">
            התקדמות: {hud.progressText}
          </span>
        </div>
        <div className="game-progress-track w-full h-2.5 rounded-full overflow-hidden">
          <div
            className="game-progress-fill h-full bg-gradient-to-l from-sky-400 via-amber-400 to-emerald-400 transition-all"
            style={{ width: `${Math.min(100, Math.max(0, hud.progressPct))}%` }}
          />
        </div>
      </div>

      {/* Live Canvas Action HUD */}
      <div className="game-hud-strip rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tech">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-extrabold text-white">{guide.title}</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="text-sky-300 font-bold">שלב {hud.level}</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="text-amber-300 font-bold tabular-nums">ניקוד: {hud.score}</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="text-slate-300 tabular-nums">יעד: {hud.progressText}</span>
          {hud.lives > 1 && <span className="text-rose-300 font-bold">· ❤️ {hud.lives}</span>}
          {hud.shield > 0 && <span className="text-cyan-300 font-bold">· 🛡️ {hud.shield}</span>}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const nextMuted = !getMuted();
              setMuted(nextMuted);
              setMutedUi(nextMuted);
            }}
            aria-label={mutedUi ? 'הפעל צלילים' : 'השתק צלילים'}
            className="game-btn-tactile min-h-[36px] min-w-[38px] px-2.5 rounded-xl text-slate-200 font-bold cursor-pointer"
          >
            {mutedUi ? '🔇' : '🔊'}
          </button>
          {(phase === 'PLAYING' || phase === 'PAUSED') && (
            <button
              type="button"
              data-testid={`btn-pause-${gameId}`}
              onClick={() => {
                const next = phase === 'PAUSED' ? 'PLAYING' : 'PAUSED';
                phaseRef.current = next;
                setPhase(next);
              }}
              className="game-btn-tactile min-h-[36px] px-3.5 rounded-xl text-white font-bold cursor-pointer whitespace-nowrap"
            >
              {phase === 'PAUSED' ? 'המשך ▶' : 'השהה ⏸'}
            </button>
          )}
          <button
            type="button"
            onClick={() => resetAndStart('PLAYING')}
            className="game-btn-tactile min-h-[36px] px-3.5 rounded-xl border-amber-500/40 text-amber-300 font-bold cursor-pointer whitespace-nowrap"
          >
            התחל מחדש
          </button>
        </div>
      </div>

      {/* Canvas Container */}
      <div className="game-canvas-bezel relative rounded-2xl overflow-hidden">
        <canvas
          ref={canvasRef}
          data-testid={`canvas-game-${gameId}`}
          onPointerDown={(e) => {
            if (phaseRef.current !== 'PLAYING') return;
            const pos = getScaledCanvasCoords(
              e.clientX,
              e.clientY,
              e.currentTarget.getBoundingClientRect(),
              W,
              H
            );
            pointerRef.current.x = pos.x;
            pointerRef.current.y = pos.y;
            pointerRef.current.down = true;
          }}
          onPointerMove={(e) => {
            const pos = getScaledCanvasCoords(
              e.clientX,
              e.clientY,
              e.currentTarget.getBoundingClientRect(),
              W,
              H
            );
            pointerRef.current.x = pos.x;
            pointerRef.current.y = pos.y;
            pointerRef.current.hover = true;
          }}
          onPointerUp={() => {
            pointerRef.current.down = false;
          }}
          onPointerLeave={() => {
            pointerRef.current.down = false;
            pointerRef.current.hover = false;
          }}
          onPointerCancel={() => {
            pointerRef.current.down = false;
            pointerRef.current.hover = false;
          }}
          className="w-full aspect-[12/7] min-h-[268px] sm:min-h-[300px] max-h-[430px] block touch-none cursor-crosshair"
        />

        {/* READY Overlay (solid dark scrim, no backdrop-blur) */}
        {phase === 'READY' && (
          <div className="game-overlay-backdrop absolute inset-0 flex flex-col items-center justify-center p-3.5 sm:p-5 text-center">
            <div className="game-overlay-dialog w-full max-w-md rounded-2xl p-4 sm:p-6 space-y-2.5 sm:space-y-3.5">
              <h4 className="text-xl sm:text-2xl font-extrabold text-white">{guide.title}</h4>
              <p className="text-xs sm:text-sm text-amber-300 font-bold">{guide.goal}</p>
              <p className="text-xs text-slate-300 border-y border-slate-800 py-2 sm:py-2.5">{guide.controls}</p>
              <button
                type="button"
                data-start="true"
                data-testid={`btn-start-${gameId}`}
                onClick={() => {
                  phaseRef.current = 'PLAYING';
                  setPhase('PLAYING');
                }}
                className="game-btn-amber mt-1 px-7 py-2.5 rounded-xl font-extrabold text-sm cursor-pointer whitespace-nowrap"
              >
                התחל משחק
              </button>
            </div>
          </div>
        )}

        {/* PAUSED Overlay */}
        {phase === 'PAUSED' && (
          <div className="game-overlay-backdrop absolute inset-0 flex flex-col items-center justify-center p-3.5 sm:p-5 text-center">
            <div className="game-overlay-dialog w-full max-w-sm rounded-2xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 border-sky-400/35">
              <div className="text-xl sm:text-2xl font-extrabold text-sky-300">המשחק מושהה</div>
              <p className="text-xs text-slate-300">לחצו P או על המשך כדי להמשיך</p>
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
                  onClick={() => resetAndStart('PLAYING')}
                  className="game-btn-tactile px-4 sm:px-5 py-2.5 rounded-xl text-white font-bold text-sm cursor-pointer whitespace-nowrap"
                >
                  התחל מחדש 🔄
                </button>
              </div>
            </div>
          </div>
        )}

        {/* GAME OVER Overlay (solid dark scrim, no backdrop-blur) */}
        {phase === 'GAME_OVER' && (
          <div className="game-overlay-backdrop absolute inset-0 flex flex-col items-center justify-center p-3.5 sm:p-5 text-center">
            <div className="game-overlay-dialog w-full max-w-sm rounded-2xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 border-rose-500/40">
              <div className="text-xl sm:text-2xl font-extrabold text-rose-400">המשחק הסתיים</div>
              <div className="text-sm text-slate-200 font-mono-tech tabular-nums">
                הגעת לשלב <strong className="text-sky-300">{hud.level}</strong> · ניקוד:{' '}
                <strong className="text-amber-300">{hud.score}</strong>
              </div>
              <button
                type="button"
                data-start="true"
                data-testid={`btn-retry-${gameId}`}
                onClick={() => resetAndStart('PLAYING')}
                className="game-btn-emerald mt-1 px-6 py-2.5 rounded-xl font-extrabold text-sm cursor-pointer whitespace-nowrap"
              >
                שחק שוב
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Touch/Mobile Controls for directional / duck games */}
      {needsDpad && (
        <div dir="ltr" className="flex items-center justify-center gap-2.5 select-none">
          <button
            type="button"
            onPointerDown={() => setSnakeOrMazeTouch(-1, 0)}
            onPointerUp={() => (touchDirRef.current = { dx: 0, dy: 0 })}
            onPointerLeave={() => (touchDirRef.current = { dx: 0, dy: 0 })}
            onPointerCancel={() => (touchDirRef.current = { dx: 0, dy: 0 })}
            className="game-btn-tactile min-w-[48px] min-h-[44px] rounded-xl text-white font-bold text-sm cursor-pointer"
            aria-label="שמאלה"
          >
            ◀
          </button>
          <button
            type="button"
            onPointerDown={() => setSnakeOrMazeTouch(0, -1)}
            onPointerUp={() => (touchDirRef.current = { dx: 0, dy: 0 })}
            onPointerLeave={() => (touchDirRef.current = { dx: 0, dy: 0 })}
            onPointerCancel={() => (touchDirRef.current = { dx: 0, dy: 0 })}
            className="game-btn-tactile min-w-[48px] min-h-[44px] rounded-xl text-white font-bold text-sm cursor-pointer"
            aria-label="למעלה"
          >
            ▲
          </button>
          <button
            type="button"
            onPointerDown={() => setSnakeOrMazeTouch(0, 1)}
            onPointerUp={() => (touchDirRef.current = { dx: 0, dy: 0 })}
            onPointerLeave={() => (touchDirRef.current = { dx: 0, dy: 0 })}
            onPointerCancel={() => (touchDirRef.current = { dx: 0, dy: 0 })}
            className="game-btn-tactile min-w-[48px] min-h-[44px] rounded-xl text-white font-bold text-sm cursor-pointer"
            aria-label="למטה"
          >
            ▼
          </button>
          <button
            type="button"
            onPointerDown={() => setSnakeOrMazeTouch(1, 0)}
            onPointerUp={() => (touchDirRef.current = { dx: 0, dy: 0 })}
            onPointerLeave={() => (touchDirRef.current = { dx: 0, dy: 0 })}
            onPointerCancel={() => (touchDirRef.current = { dx: 0, dy: 0 })}
            className="game-btn-tactile min-w-[48px] min-h-[44px] rounded-xl text-white font-bold text-sm cursor-pointer"
            aria-label="ימינה"
          >
            ▶
          </button>
        </div>
      )}

      {gameId === 'dino' && (
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onPointerDown={() => {
              stateRef.current.jumpReq = true;
            }}
            className="game-btn-amber px-6 py-2 rounded-xl font-extrabold text-xs cursor-pointer whitespace-nowrap"
          >
            קפוץ ⬆
          </button>
          <button
            type="button"
            onPointerDown={() => (touchDirRef.current.dy = 1)}
            onPointerUp={() => (touchDirRef.current.dy = 0)}
            onPointerLeave={() => (touchDirRef.current.dy = 0)}
            onPointerCancel={() => (touchDirRef.current.dy = 0)}
            className="game-btn-tactile px-6 py-2 rounded-xl text-white font-bold text-xs cursor-pointer whitespace-nowrap"
          >
            התכופף ⬇
          </button>
        </div>
      )}
    </div>
  );
};
