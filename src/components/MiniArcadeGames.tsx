import React, { useEffect, useRef, useState } from 'react';
import { SHOP_HOLIKS } from '../data/holikCatalog';
import type { HolikDef, HolikGameId } from '../types/holik';
import { playTone } from '../utils/audio';
import { aggregateGameBuffs } from '../utils/holikEconomy';
import { drawStyledHolik } from '../utils/holikRenderer';
import { HolikAvatar } from './HolikAvatar';

interface MiniArcadeGamesProps {
  gameId: Exclude<HolikGameId, 'minecraft' | 'portal' | 'catcher' | 'slingshot'>;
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
  // Interactive DOM-based puzzle/reflex games: memory, whack, simon, math, clicker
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
  const [cards, setCards] = useState<{ uid: number; holik: HolikDef; flipped: boolean; matched: boolean }[]>([]);
  const [picked, setPicked] = useState<number[]>([]);

  const setupBoard = (lvl: number) => {
    const pairCount = Math.min(8, 3 + lvl);
    const chosen = SHOP_HOLIKS.slice(0, pairCount);
    const deck = [...chosen, ...chosen]
      .map((h, i) => ({ uid: i, holik: h, flipped: false, matched: false }))
      .sort(() => Math.random() - 0.5);
    setCards(deck);
    setPicked([]);
  };

  useEffect(() => {
    setupBoard(1);
  }, []);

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
          setTimeout(() => {
            onEarnStageKlonks(cleared);
            setLevel(nextLvl);
            setupBoard(nextLvl);
          }, 500);
        }
      } else {
        setTimeout(() => {
          setCards((prev) =>
            prev.map((c) => (c.uid === idA || c.uid === idB ? { ...c, flipped: false } : c))
          );
          setPicked([]);
        }, 620);
      }
    }
  };

  return (
    <div className="p-5 rounded-2xl bg-slate-950/85 border border-pink-500/30 space-y-4">
      <div className="flex items-center justify-between text-xs text-slate-300">
        <span>חשפו זוגות חוליקים תואמים כדי לעבור שלב ולהרוויח קלונקים</span>
        <span className="font-mono-tech font-bold text-amber-300">שלב {level} · {score} נק׳</span>
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
        {cards.map((c) => {
          const visible = c.flipped || c.matched;
          return (
            <button
              key={c.uid}
              type="button"
              onClick={() => handleCardClick(c.uid)}
              className={`h-24 rounded-2xl border flex items-center justify-center transition cursor-pointer ${
                c.matched
                  ? 'bg-emerald-950/60 border-emerald-400/60'
                  : visible
                    ? 'bg-slate-800 border-amber-400'
                    : 'bg-slate-900 border-slate-700 hover:border-pink-400/50'
              }`}
            >
              {visible ? (
                <HolikAvatar holik={c.holik} size={52} />
              ) : (
                <span className="text-2xl font-extrabold text-pink-300/60">?</span>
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
  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [hitsInStage, setHitsInStage] = useState(0);
  const [timeLeft, setTimeLeft] = useState(25 + buffs.bonusTimeSec);
  const [activeSlot, setActiveSlot] = useState<{ idx: number; isBad: boolean }>({ idx: 2, isBad: false });
  const targetHits = 7 + level * 2;

  useEffect(() => {
    const t = setInterval(() => {
      setActiveSlot({
        idx: Math.floor(Math.random() * 9),
        isBad: Math.random() < 0.2,
      });
    }, Math.max(460, 1050 - level * 75));
    return () => clearInterval(t);
  }, [level]);

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          onRunFinished(score, level);
          return 25 + buffs.bonusTimeSec;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [score, level, buffs.bonusTimeSec, onRunFinished]);

  const handleWhack = (idx: number) => {
    if (idx !== activeSlot.idx) return;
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
        setTimeLeft(25 + buffs.bonusTimeSec);
      } else {
        setHitsInStage(nextHits);
      }
    }
    setActiveSlot({ idx: Math.floor(Math.random() * 9), isBad: false });
  };

  return (
    <div className="p-5 rounded-2xl bg-slate-950/85 border border-yellow-500/30 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 font-mono-tech">
        <span>הקליקו על החוליק ({hitsInStage}/{targetHits} לשלב {level})</span>
        <span className="text-amber-300 font-bold">ניקוד: {score} · ⏱️ {timeLeft} שנ׳</span>
      </div>
      <div className="grid grid-cols-3 gap-3 max-w-md mx-auto">
        {Array.from({ length: 9 }, (_, i) => {
          const isUp = activeSlot.idx === i;
          return (
            <button
              key={i}
              type="button"
              onClick={() => handleWhack(i)}
              className="h-24 rounded-2xl bg-slate-900 border border-slate-700 hover:border-amber-400 flex items-center justify-center transition cursor-pointer"
            >
              {isUp ? (
                activeSlot.isBad ? (
                  <span className="text-3xl" aria-label="פצצת רשת">💣</span>
                ) : (
                  <HolikAvatar holik={activeHolik} size={52} />
                )
              ) : (
                <span className="w-12 h-3 rounded-full bg-slate-800" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

// ---------------- 3. SIMON GLOW ----------------
const SimonHolikGame: React.FC<{
  activeHolik: HolikDef;
  onEarnStageKlonks: (lvl: number) => void;
  onRunFinished: (score: number, level: number) => void;
  onScoreTick: (score: number, level: number) => void;
}> = ({ activeHolik, onEarnStageKlonks, onRunFinished, onScoreTick }) => {
  const buffs = aggregateGameBuffs(activeHolik, 'simon');
  const PADS = [
    { id: 0, label: 'אדום', freq: 330, cls: 'bg-rose-500/30 border-rose-400 text-rose-200', litCls: 'bg-rose-500 text-white scale-105' },
    { id: 1, label: 'כחול', freq: 440, cls: 'bg-sky-500/30 border-sky-400 text-sky-200', litCls: 'bg-sky-500 text-white scale-105' },
    { id: 2, label: 'זהב', freq: 554, cls: 'bg-amber-500/30 border-amber-400 text-amber-200', litCls: 'bg-amber-400 text-slate-950 scale-105' },
    { id: 3, label: 'ירוק', freq: 659, cls: 'bg-emerald-500/30 border-emerald-400 text-emerald-200', litCls: 'bg-emerald-500 text-slate-950 scale-105' },
  ];

  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [seq, setSeq] = useState<number[]>([0, 2]);
  const [userIdx, setUserIdx] = useState(0);
  const [litPad, setLitPad] = useState<number | null>(null);
  const [showing, setShowing] = useState(true);

  const playSequence = (targetSeq: number[]) => {
    setShowing(true);
    setUserIdx(0);
    targetSeq.forEach((padId, step) => {
      setTimeout(() => {
        setLitPad(padId);
        playTone(PADS[padId].freq, 0.16, 'sine', 0.07);
        setTimeout(() => setLitPad(null), 300);
        if (step === targetSeq.length - 1) {
          setTimeout(() => setShowing(false), 380);
        }
      }, step * 480 + 250);
    });
  };

  useEffect(() => {
    playSequence([0, 2]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePadClick = (padId: number) => {
    if (showing) return;
    setLitPad(padId);
    playTone(PADS[padId].freq, 0.12, 'sine', 0.06);
    setTimeout(() => setLitPad(null), 180);

    if (padId !== seq[userIdx]) {
      playTone(160, 0.2, 'sawtooth', 0.07);
      onRunFinished(score, level);
      const resetSeq = [Math.floor(Math.random() * 4), Math.floor(Math.random() * 4)];
      setLevel(1);
      setScore(0);
      setSeq(resetSeq);
      playSequence(resetSeq);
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
      setTimeout(() => playSequence(nextSeq), 450);
    } else {
      setUserIdx(nextIdx);
    }
  };

  return (
    <div className="p-5 rounded-2xl bg-slate-950/85 border border-sky-500/30 space-y-4 text-center">
      <div className="flex items-center justify-between text-xs text-slate-300 font-mono-tech">
        <span>{showing ? 'צפו ברצף...' : `התור שלך! (${userIdx}/${seq.length})`}</span>
        <span className="text-amber-300 font-bold">שלב {level} · {score} נק׳</span>
      </div>
      <div className="grid grid-cols-2 gap-3 max-w-xs mx-auto">
        {PADS.map((pad) => (
          <button
            key={pad.id}
            type="button"
            disabled={showing}
            onClick={() => handlePadClick(pad.id)}
            className={`h-24 rounded-2xl border-2 font-extrabold text-sm transition cursor-pointer ${
              litPad === pad.id ? pad.litCls : pad.cls
            }`}
          >
            {pad.label}
          </button>
        ))}
      </div>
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
  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [solved, setSolved] = useState(0);
  const makeQ = (lvl: number) => {
    const a = 3 + Math.floor(Math.random() * (8 + lvl * 5));
    const b = 2 + Math.floor(Math.random() * (6 + lvl * 4));
    const isAdd = Math.random() > 0.35;
    const ans = isAdd ? a + b : a * b;
    const text = isAdd ? `${a} + ${b} = ?` : `${a} × ${b} = ?`;
    const opts = Array.from(
      new Set([ans, ans + 2, Math.max(1, ans - 3), ans + 5, ans + 1])
    )
      .slice(0, 4)
      .sort(() => Math.random() - 0.5);
    return { text, ans, opts };
  };
  const [q, setQ] = useState(() => makeQ(1));

  const answer = (val: number) => {
    if (val === q.ans) {
      playTone(700, 0.08, 'triangle', 0.06);
      const nextScore = score + Math.round(35 * buffs.scoreMult);
      setScore(nextScore);
      const nextSolved = solved + 1;
      onScoreTick(nextScore, level);
      if (nextSolved >= 5) {
        onEarnStageKlonks(level);
        const nl = level + 1;
        setLevel(nl);
        setSolved(0);
        setQ(makeQ(nl));
      } else {
        setSolved(nextSolved);
        setQ(makeQ(level));
      }
    } else {
      playTone(180, 0.14, 'sawtooth', 0.06);
      onRunFinished(score, level);
      setQ(makeQ(level));
    }
  };

  return (
    <div className="p-6 rounded-2xl bg-slate-950/85 border border-lime-500/30 space-y-5 text-center">
      <div className="flex items-center justify-between text-xs text-slate-300 font-mono-tech">
        <span>פתרו 5 תרגילים למעבר שלב ({solved}/5)</span>
        <span className="text-amber-300 font-bold">שלב {level} · {score} נק׳</span>
      </div>
      <div className="flex items-center justify-center gap-4">
        <HolikAvatar holik={activeHolik} size={56} />
        <div dir="ltr" className="text-3xl font-extrabold text-white font-mono-tech bg-slate-900 px-6 py-4 rounded-2xl border border-slate-700">
          {q.text}
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-lg mx-auto">
        {q.opts.map((opt) => (
          <button
            key={opt}
            type="button"
            onClick={() => answer(opt)}
            className="py-3.5 rounded-xl bg-slate-900 hover:bg-lime-500 hover:text-slate-950 border border-slate-700 text-lg font-extrabold text-white font-mono-tech transition cursor-pointer"
          >
            {opt}
          </button>
        ))}
      </div>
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
  const [clickPower, setClickPower] = useState(1);
  const [score, setScore] = useState(0);
  const goal = 20 + (level - 1) * 18;

  const handleTap = () => {
    const gain = Math.max(1, Math.round(clickPower * buffs.powerMult));
    const nextScore = score + Math.round(gain * 5 * buffs.scoreMult);
    const nextEnergy = energy + gain;
    setScore(nextScore);
    onScoreTick(nextScore, level);
    playTone(460 + Math.min(400, nextEnergy * 5), 0.05, 'sine', 0.05);

    if (nextEnergy >= goal) {
      onEarnStageKlonks(level);
      setLevel((l) => l + 1);
      setEnergy(0);
      setClickPower((p) => p + 1);
    } else {
      setEnergy(nextEnergy);
    }
  };

  const pct = Math.min(100, Math.round((energy / goal) * 100));

  return (
    <div className="p-6 rounded-2xl bg-slate-950/85 border border-amber-500/35 space-y-5 text-center">
      <div className="flex items-center justify-between text-xs text-slate-300 font-mono-tech">
        <span>טענו את הליבה עד 100% למעבר שלב וקבלת קלונקים</span>
        <span className="text-amber-300 font-bold">שלב {level} · עוצמת לחיצה ×{Math.round(clickPower * buffs.powerMult)}</span>
      </div>
      <button
        type="button"
        onClick={handleTap}
        className="mx-auto w-36 h-36 rounded-full bg-slate-900 border-4 border-amber-400/60 hover:scale-105 active:scale-95 transition flex flex-col items-center justify-center gap-1 cursor-pointer shadow-2xl shadow-amber-500/20"
      >
        <HolikAvatar holik={activeHolik} size={76} />
        <span className="text-xs font-extrabold text-amber-300">לחץ!</span>
      </button>
      <div className="max-w-md mx-auto space-y-1.5">
        <div className="w-full h-4 rounded-full bg-slate-900 border border-slate-700 overflow-hidden">
          <div className="h-full bg-gradient-to-l from-amber-400 to-orange-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <div className="text-xs font-mono-tech text-slate-400">{energy} / {goal} ({pct}%)</div>
      </div>
    </div>
  );
};

// ---------------- 6. UNIFIED 60FPS CANVAS ACTION GAMES ----------------
// Supports: snake, breakout, space, flappy, dodge, platformer, maze, tower, survivor, dino
type CanvasGameId = 'snake' | 'breakout' | 'space' | 'flappy' | 'dodge' | 'platformer' | 'maze' | 'tower' | 'survivor' | 'dino';

const CanvasActionGame: React.FC<{
  gameId: CanvasGameId;
  activeHolik: HolikDef;
  onEarnStageKlonks: (lvl: number) => void;
  onRunFinished: (score: number, level: number) => void;
  onScoreTick: (score: number, level: number) => void;
}> = ({ gameId, activeHolik, onEarnStageKlonks, onRunFinished, onScoreTick }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const buffs = aggregateGameBuffs(activeHolik, gameId);
  const pointerRef = useRef({ x: 350, y: 220, down: false });
  const keysRef = useRef<Record<string, boolean>>({});
  const stateRef = useRef<Record<string, unknown>>({});

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        const tag = (document.activeElement as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') e.preventDefault();
      }
      if (gameId === 'flappy' && (e.code === 'Space' || e.code === 'ArrowUp')) {
        (stateRef.current as { flapReq?: boolean }).flapReq = true;
      }
      if (gameId === 'dino' && (e.code === 'Space' || e.code === 'ArrowUp')) {
        (stateRef.current as { jumpReq?: boolean }).jumpReq = true;
      }
      if (gameId === 'tower' && e.code === 'Space') {
        (stateRef.current as { dropReq?: boolean }).dropReq = true;
      }
      if (gameId === 'snake') {
        const st = stateRef.current as { dx: number; dy: number };
        if (e.code === 'ArrowUp' && st.dy === 0) { st.dx = 0; st.dy = -1; }
        else if (e.code === 'ArrowDown' && st.dy === 0) { st.dx = 0; st.dy = 1; }
        else if (e.code === 'ArrowLeft' && st.dx === 0) { st.dx = -1; st.dy = 0; }
        else if (e.code === 'ArrowRight' && st.dx === 0) { st.dx = 1; st.dy = 0; }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [gameId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 720;
    const H = 420;
    canvas.width = W;
    canvas.height = H;

    const initLevel = (lvl: number, prevScore: number) => {
      if (gameId === 'snake') {
        return {
          level: lvl, score: prevScore, stageProgress: 0, stageGoal: 4 + lvl,
          cells: [{ x: 10, y: 10 }, { x: 9, y: 10 }, { x: 8, y: 10 }],
          dx: 1, dy: 0, food: { x: 18, y: 10 }, tick: 0,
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
          level: lvl, score: prevScore, paddleX: W / 2, ballX: W / 2, ballY: H - 60,
          vx: 3.6 * (Math.random() > 0.5 ? 1 : -1), vy: -4.1, bricks, lives: 3 + buffs.extraLives,
        };
      }
      if (gameId === 'space') {
        const enemies: { x: number; y: number; dx: number; alive: boolean }[] = [];
        for (let r = 0; r < Math.min(4, 1 + lvl); r++) {
          for (let c = 0; c < 7; c++) {
            enemies.push({ x: 120 + c * 75, y: 46 + r * 42, dx: 1.4 + lvl * 0.25, alive: true });
          }
        }
        return {
          level: lvl, score: prevScore, shipX: W / 2, bullets: [] as { x: number; y: number }[],
          enemies, cooldown: 0,
        };
      }
      if (gameId === 'flappy') {
        return {
          level: lvl, score: prevScore, y: H / 2, vy: 0, flapReq: false,
          pipes: [{ x: 440, gapY: 180, passed: false }, { x: 690, gapY: 220, passed: false }],
          passedInStage: 0, stageGoal: 4 + lvl,
        };
      }
      if (gameId === 'dodge' || gameId === 'survivor') {
        return {
          level: lvl, score: prevScore, px: W / 2, py: H / 2, timer: 0, stageFrames: 720,
          foes: Array.from({ length: 5 + lvl * 2 }, (_, i) => ({
            x: (i * 117) % W, y: gameId === 'dodge' ? -20 - i * 35 : (i % 2 === 0 ? 15 : H - 15),
            vx: (Math.random() - 0.5) * 3, vy: 2.4 + lvl * 0.35, hp: 1,
          })),
          pulseTick: 0,
        };
      }
      if (gameId === 'platformer') {
        return {
          level: lvl, score: prevScore, px: W / 2, py: H - 45, vx: 0, vy: -8,
          plats: Array.from({ length: 7 }, (_, i) => ({
            x: 80 + ((i * 157) % (W - 200)), y: H - 55 - i * 54, w: 110,
          })),
          highestY: H - 45,
        };
      }
      if (gameId === 'maze') {
        return {
          level: lvl, score: prevScore, px: 42, py: 42,
          walls: [
            { x: 140, y: 0, w: 22, h: 310 },
            { x: 290, y: 110, w: 22, h: 310 },
            { x: 440, y: 0, w: 22, h: 300 },
            { x: 580, y: 120, w: 22, h: 300 },
          ],
          goalX: W - 46, goalY: H - 46,
        };
      }
      if (gameId === 'tower') {
        return {
          level: lvl, score: prevScore,
          stack: [{ x: W / 2 - 90, w: 180, y: H - 36 }],
          mover: { x: 40, w: 180, vx: 4.2 + lvl * 0.6 },
          dropReq: false,
        };
      }
      // dino
      return {
        level: lvl, score: prevScore, y: H - 56, vy: 0, jumpReq: false,
        cacti: [{ x: 640, w: 24, h: 42, passed: false }],
        passedInStage: 0, stageGoal: 4 + lvl,
      };
    };

    stateRef.current = initLevel(1, 0);
    let animId = 0;

    const frame = (now: number) => {
      const s = stateRef.current as Record<string, any>;
      const ptr = pointerRef.current;
      const keys = keysRef.current;

      ctx.fillStyle = '#020617';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(148,163,184,0.08)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < W; gx += 36) {
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
      }

      if (gameId === 'snake') {
        s.tick += 1;
        if (s.tick % Math.max(4, 8 - Math.floor(s.level / 2)) === 0) {
          const head = s.cells[0];
          const nx = (head.x + s.dx + 30) % 30;
          const ny = (head.y + s.dy + 17) % 17;
          if (s.cells.some((c: any) => c.x === nx && c.y === ny)) {
            onRunFinished(s.score, s.level);
            stateRef.current = initLevel(1, 0);
            animId = requestAnimationFrame(frame);
            return;
          }
          const nextCells = [{ x: nx, y: ny }, ...s.cells];
          if (nx === s.food.x && ny === s.food.y) {
            s.score += Math.round(30 * buffs.scoreMult);
            s.stageProgress += 1;
            onScoreTick(s.score, s.level);
            playTone(720, 0.07, 'triangle', 0.05);
            s.food = { x: Math.floor(Math.random() * 28) + 1, y: Math.floor(Math.random() * 15) + 1 };
            if (s.stageProgress >= s.stageGoal) {
              onEarnStageKlonks(s.level);
              s.level += 1;
              s.stageProgress = 0;
              s.stageGoal = 4 + s.level;
            }
          } else {
            nextCells.pop();
          }
          s.cells = nextCells;
        }
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(s.food.x * 24 + 12, s.food.y * 24 + 12, 8, 0, Math.PI * 2);
        ctx.fill();
        s.cells.forEach((c: any, idx: number) => {
          drawStyledHolik(ctx, { x: c.x * 24 + 12, y: c.y * 24 + 12, r: idx === 0 ? 11 : 9, seed: idx }, activeHolik, now, idx === 0);
        });
      } else if (gameId === 'breakout') {
        if (keys.ArrowLeft) s.paddleX -= 7 * buffs.speedMult;
        if (keys.ArrowRight) s.paddleX += 7 * buffs.speedMult;
        if (ptr.down) s.paddleX = ptr.x;
        s.paddleX = Math.max(60, Math.min(W - 60, s.paddleX));
        s.ballX += s.vx;
        s.ballY += s.vy;
        if (s.ballX < 10 || s.ballX > W - 10) s.vx *= -1;
        if (s.ballY < 10) s.vy = Math.abs(s.vy);
        if (s.ballY > H - 42 && s.ballY < H - 22 && Math.abs(s.ballX - s.paddleX) < 62) {
          s.vy = -Math.abs(s.vy);
          s.vx = ((s.ballX - s.paddleX) / 60) * 5.2;
          playTone(540, 0.05, 'sine', 0.05);
        }
        if (s.ballY > H + 15) {
          s.lives -= 1;
          if (s.lives <= 0) {
            onRunFinished(s.score, s.level);
            stateRef.current = initLevel(1, 0);
            animId = requestAnimationFrame(frame);
            return;
          }
          s.ballX = W / 2; s.ballY = H - 60; s.vy = -4.1;
        }
        let aliveCount = 0;
        for (const b of s.bricks) {
          if (!b.alive) continue;
          if (s.ballX > b.x && s.ballX < b.x + b.w && s.ballY > b.y && s.ballY < b.y + b.h) {
            b.alive = false;
            s.vy *= -1;
            s.score += Math.round(25 * buffs.scoreMult);
            onScoreTick(s.score, s.level);
            playTone(680, 0.05, 'triangle', 0.05);
          } else {
            aliveCount++;
            ctx.fillStyle = b.color;
            ctx.fillRect(b.x, b.y, b.w, b.h);
          }
        }
        if (aliveCount === 0) {
          onEarnStageKlonks(s.level);
          stateRef.current = initLevel(s.level + 1, s.score);
        }
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(s.paddleX - 55, H - 36, 110, 12);
        drawStyledHolik(ctx, { x: s.ballX, y: s.ballY, r: 10, vx: s.vx, vy: s.vy }, activeHolik, now, true);
      } else if (gameId === 'space') {
        if (keys.ArrowLeft) s.shipX -= 6 * buffs.speedMult;
        if (keys.ArrowRight) s.shipX += 6 * buffs.speedMult;
        if (ptr.down) s.shipX = ptr.x;
        s.shipX = Math.max(30, Math.min(W - 30, s.shipX));
        s.cooldown += 1;
        if (s.cooldown % 14 === 0) {
          s.bullets.push({ x: s.shipX, y: H - 46 });
        }
        s.bullets = s.bullets.filter((b: any) => b.y > -10);
        ctx.fillStyle = '#22d3ee';
        for (const b of s.bullets) {
          b.y -= 8;
          ctx.fillRect(b.x - 2, b.y - 8, 4, 12);
        }
        let hitEdge = false;
        let aliveCount = 0;
        for (const en of s.enemies) {
          if (!en.alive) continue;
          en.x += en.dx;
          if (en.x < 28 || en.x > W - 28) hitEdge = true;
          for (const b of s.bullets) {
            if (Math.hypot(b.x - en.x, b.y - en.y) < 18) {
              en.alive = false;
              b.y = -100;
              s.score += Math.round(30 * buffs.scoreMult);
              onScoreTick(s.score, s.level);
              playTone(620, 0.05, 'triangle', 0.04);
            }
          }
          if (en.alive) {
            aliveCount++;
            ctx.fillStyle = '#e11d48';
            ctx.fillRect(en.x - 13, en.y - 10, 26, 20);
          }
        }
        if (hitEdge) {
          s.enemies.forEach((en: any) => { en.dx *= -1; en.y += 18; });
        }
        if (aliveCount === 0) {
          onEarnStageKlonks(s.level);
          stateRef.current = initLevel(s.level + 1, s.score);
        }
        drawStyledHolik(ctx, { x: s.shipX, y: H - 32, r: 15 }, activeHolik, now, true);
      } else if (gameId === 'flappy') {
        if (s.flapReq || ptr.down) {
          s.vy = -7.2;
          s.flapReq = false;
          ptr.down = false;
          playTone(540, 0.05, 'sine', 0.04);
        }
        s.vy += 0.36;
        s.y += s.vy;
        if (s.y < 14 || s.y > H - 14) {
          onRunFinished(s.score, s.level);
          stateRef.current = initLevel(1, 0);
          animId = requestAnimationFrame(frame);
          return;
        }
        for (const pipe of s.pipes) {
          pipe.x -= 3.2 + s.level * 0.25;
          if (pipe.x < -50) {
            pipe.x = W + 60;
            pipe.gapY = 100 + Math.random() * (H - 220);
            pipe.passed = false;
          }
          ctx.fillStyle = '#22c55e';
          ctx.fillRect(pipe.x, 0, 44, pipe.gapY - 68);
          ctx.fillRect(pipe.x, pipe.gapY + 68, 44, H - (pipe.gapY + 68));
          if (Math.abs(180 - (pipe.x + 22)) < 32 && Math.abs(s.y - pipe.gapY) > 56) {
            onRunFinished(s.score, s.level);
            stateRef.current = initLevel(1, 0);
            animId = requestAnimationFrame(frame);
            return;
          }
          if (!pipe.passed && pipe.x + 44 < 180) {
            pipe.passed = true;
            s.score += Math.round(40 * buffs.scoreMult);
            s.passedInStage += 1;
            onScoreTick(s.score, s.level);
            if (s.passedInStage >= s.stageGoal) {
              onEarnStageKlonks(s.level);
              s.level += 1;
              s.passedInStage = 0;
              s.stageGoal = 4 + s.level;
            }
          }
        }
        drawStyledHolik(ctx, { x: 180, y: s.y, r: 14, vy: s.vy }, activeHolik, now, true);
      } else if (gameId === 'dodge' || gameId === 'survivor') {
        const sp = 4.6 * buffs.speedMult;
        if (keys.ArrowLeft || keys.KeyA) s.px -= sp;
        if (keys.ArrowRight || keys.KeyD) s.px += sp;
        if (keys.ArrowUp || keys.KeyW) s.py -= sp;
        if (keys.ArrowDown || keys.KeyS) s.py += sp;
        if (ptr.down) {
          s.px += (ptr.x - s.px) * 0.14;
          s.py += (ptr.y - s.py) * 0.14;
        }
        s.px = Math.max(18, Math.min(W - 18, s.px));
        s.py = Math.max(18, Math.min(H - 18, s.py));
        s.timer += 1;
        for (const f of s.foes) {
          if (gameId === 'dodge') {
            f.y += f.vy;
            if (f.y > H + 20) {
              f.y = -20;
              f.x = Math.random() * W;
              s.score += Math.round(5 * buffs.scoreMult);
              onScoreTick(s.score, s.level);
            }
          } else {
            const ang = Math.atan2(s.py - f.y, s.px - f.x);
            f.x += Math.cos(ang) * (1.5 + s.level * 0.25);
            f.y += Math.sin(ang) * (1.5 + s.level * 0.25);
          }
          if (Math.hypot(f.x - s.px, f.y - s.py) < 23) {
            onRunFinished(s.score, s.level);
            stateRef.current = initLevel(1, 0);
            animId = requestAnimationFrame(frame);
            return;
          }
          ctx.fillStyle = '#e11d48';
          ctx.beginPath();
          ctx.arc(f.x, f.y, 11, 0, Math.PI * 2);
          ctx.fill();
        }
        if (gameId === 'survivor' && s.timer % 45 === 0) {
          // Auto light pulse blasts closest foe
          const nearest = s.foes[0];
          if (nearest) {
            nearest.x = Math.random() > 0.5 ? 10 : W - 10;
            nearest.y = Math.random() * H;
            s.score += Math.round(20 * buffs.scoreMult);
            onScoreTick(s.score, s.level);
          }
        }
        if (s.timer >= s.stageFrames) {
          onEarnStageKlonks(s.level);
          stateRef.current = initLevel(s.level + 1, s.score + 50);
        }
        drawStyledHolik(ctx, { x: s.px, y: s.py, r: 14 }, activeHolik, now, true);
        // Progress bar at top
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(16, 10, ((W - 32) * s.timer) / s.stageFrames, 5);
      } else if (gameId === 'platformer') {
        if (keys.ArrowLeft || keys.KeyA) s.vx = -4.5 * buffs.speedMult;
        else if (keys.ArrowRight || keys.KeyD) s.vx = 4.5 * buffs.speedMult;
        else if (ptr.down) s.vx = (ptr.x > s.px ? 1 : -1) * 4.5 * buffs.speedMult;
        else s.vx *= 0.85;
        s.vy += 0.35;
        s.px = (s.px + s.vx + W) % W;
        s.py += s.vy;
        for (const pl of s.plats) {
          if (s.vy > 0 && s.px > pl.x && s.px < pl.x + pl.w && s.py + 12 >= pl.y && s.py + 12 <= pl.y + 14) {
            s.vy = -9.6;
            playTone(580, 0.05, 'triangle', 0.04);
          }
          ctx.fillStyle = '#14b8a6';
          ctx.fillRect(pl.x, pl.y, pl.w, 10);
        }
        if (s.py <= 28) {
          s.score += Math.round(120 * buffs.scoreMult);
          onScoreTick(s.score, s.level);
          onEarnStageKlonks(s.level);
          stateRef.current = initLevel(s.level + 1, s.score);
        }
        if (s.py > H + 20) {
          onRunFinished(s.score, s.level);
          stateRef.current = initLevel(1, 0);
        }
        drawStyledHolik(ctx, { x: s.px, y: s.py, r: 13 }, activeHolik, now, true);
      } else if (gameId === 'maze') {
        const sp = 4.2 * buffs.speedMult;
        let nx = s.px;
        let ny = s.py;
        if (keys.ArrowLeft || keys.KeyA) nx -= sp;
        if (keys.ArrowRight || keys.KeyD) nx += sp;
        if (keys.ArrowUp || keys.KeyW) ny -= sp;
        if (keys.ArrowDown || keys.KeyS) ny += sp;
        if (ptr.down) {
          nx += Math.sign(ptr.x - s.px) * sp * 0.85;
          ny += Math.sign(ptr.y - s.py) * sp * 0.85;
        }
        nx = Math.max(18, Math.min(W - 18, nx));
        ny = Math.max(18, Math.min(H - 18, ny));
        const collides = s.walls.some((w: any) => nx + 12 > w.x && nx - 12 < w.x + w.w && ny + 12 > w.y && ny - 12 < w.y + w.h);
        if (!collides) {
          s.px = nx;
          s.py = ny;
        }
        ctx.fillStyle = '#8b5cf6';
        s.walls.forEach((w: any) => ctx.fillRect(w.x, w.y, w.w, w.h));
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(s.goalX, s.goalY, 18, 0, Math.PI * 2);
        ctx.fill();
        if (Math.hypot(s.px - s.goalX, s.py - s.goalY) < 28) {
          s.score += Math.round(100 * buffs.scoreMult);
          onScoreTick(s.score, s.level);
          onEarnStageKlonks(s.level);
          stateRef.current = initLevel(s.level + 1, s.score);
        }
        drawStyledHolik(ctx, { x: s.px, y: s.py, r: 12 }, activeHolik, now, true);
      } else if (gameId === 'tower') {
        s.mover.x += s.mover.vx;
        if (s.mover.x < 20 || s.mover.x + s.mover.w > W - 20) s.mover.vx *= -1;
        if (s.dropReq || ptr.down) {
          s.dropReq = false;
          ptr.down = false;
          const top = s.stack[s.stack.length - 1];
          const overlapStart = Math.max(top.x, s.mover.x);
          const overlapEnd = Math.min(top.x + top.w, s.mover.x + s.mover.w);
          const newW = overlapEnd - overlapStart;
          if (newW < 18) {
            onRunFinished(s.score, s.level);
            stateRef.current = initLevel(1, 0);
            animId = requestAnimationFrame(frame);
            return;
          }
          const nextY = top.y - 26;
          s.stack.push({ x: overlapStart, w: newW, y: nextY });
          s.mover.w = newW;
          s.score += Math.round(35 * buffs.scoreMult);
          onScoreTick(s.score, s.level);
          playTone(540 + s.stack.length * 30, 0.06, 'triangle', 0.05);
          if (s.stack.length >= 9) {
            onEarnStageKlonks(s.level);
            stateRef.current = initLevel(s.level + 1, s.score);
          }
        }
        s.stack.forEach((b: any, idx: number) => {
          ctx.fillStyle = idx % 2 === 0 ? '#f97316' : '#fbbf24';
          ctx.fillRect(b.x, b.y, b.w, 22);
        });
        const moverY = s.stack[s.stack.length - 1].y - 28;
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(s.mover.x, moverY, s.mover.w, 22);
        drawStyledHolik(ctx, { x: s.mover.x + s.mover.w / 2, y: moverY - 14, r: 12 }, activeHolik, now, true);
      } else {
        // dino
        if ((s.jumpReq || ptr.down) && s.y >= H - 58) {
          s.vy = -10.4;
          s.jumpReq = false;
          ptr.down = false;
          playTone(520, 0.06, 'triangle', 0.04);
        }
        s.vy += 0.48;
        s.y = Math.min(H - 56, s.y + s.vy);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(0, H - 40, W, 6);
        for (const c of s.cacti) {
          c.x -= 5.2 + s.level * 0.4;
          if (c.x < -30) {
            c.x = W + 60 + Math.random() * 140;
            c.passed = false;
          }
          ctx.fillStyle = '#22c55e';
          ctx.fillRect(c.x, H - 40 - c.h, c.w, c.h);
          if (Math.abs(110 - (c.x + c.w / 2)) < 20 && s.y + 12 > H - 40 - c.h) {
            onRunFinished(s.score, s.level);
            stateRef.current = initLevel(1, 0);
            animId = requestAnimationFrame(frame);
            return;
          }
          if (!c.passed && c.x + c.w < 110) {
            c.passed = true;
            s.score += Math.round(35 * buffs.scoreMult);
            s.passedInStage += 1;
            onScoreTick(s.score, s.level);
            if (s.passedInStage >= s.stageGoal) {
              onEarnStageKlonks(s.level);
              s.level += 1;
              s.passedInStage = 0;
              s.stageGoal = 4 + s.level;
            }
          }
        }
        drawStyledHolik(ctx, { x: 110, y: s.y, r: 15 }, activeHolik, now, true);
      }

      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(animId);
  }, [gameId, activeHolik, buffs.extraLives, buffs.scoreMult, buffs.speedMult, onEarnStageKlonks, onRunFinished, onScoreTick]);

  return (
    <div className="relative rounded-2xl overflow-hidden border border-slate-700/70 bg-slate-950 shadow-2xl">
      <canvas
        ref={canvasRef}
        data-testid={`canvas-game-${gameId}`}
        onPointerDown={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          pointerRef.current.x = ((e.clientX - rect.left) / rect.width) * 720;
          pointerRef.current.y = ((e.clientY - rect.top) / rect.height) * 420;
          pointerRef.current.down = true;
        }}
        onPointerMove={(e) => {
          if (!pointerRef.current.down) return;
          const rect = e.currentTarget.getBoundingClientRect();
          pointerRef.current.x = ((e.clientX - rect.left) / rect.width) * 720;
          pointerRef.current.y = ((e.clientY - rect.top) / rect.height) * 420;
        }}
        onPointerUp={() => {
          pointerRef.current.down = false;
        }}
        className="w-full h-[400px] block touch-none cursor-crosshair"
      />
    </div>
  );
};
