import React, { useEffect, useRef, useState } from 'react';
import type { HolikDef } from '../types/holik';
import { playTone } from '../utils/audio';
import { aggregateGameBuffs } from '../utils/holikEconomy';
import { drawStyledHolik } from '../utils/holikRenderer';

interface MinecraftHolikGameProps {
  activeHolik: HolikDef;
  onEarnStageKlonks: (clearedLevel: number) => void;
  onScoreChange?: (score: number, level: number) => void;
}

type TileType = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
// 0 Air, 1 Grass, 2 Dirt, 3 Stone, 4 Wood, 5 Leaves, 6 Coal/Iron, 7 Gold/Diamond Ore, 8 Glowing Holik Block, 9 Bedrock

const WORLD_COLS = 64;
const WORLD_ROWS = 26;
const TILE_PX = 28;

const TILE_INFO: Record<
  TileType,
  { name: string; color: string; topColor?: string; hardness: number; points: number }
> = {
  0: { name: 'אוויר', color: 'transparent', hardness: 0, points: 0 },
  1: { name: 'דשא', color: '#78350f', topColor: '#22c55e', hardness: 2, points: 8 },
  2: { name: 'אדמה', color: '#854d0e', hardness: 2, points: 6 },
  3: { name: 'אבן', color: '#64748b', hardness: 4, points: 12 },
  4: { name: 'עץ אלון', color: '#7c2d12', hardness: 3, points: 10 },
  5: { name: 'עלים', color: '#16a34a', hardness: 1, points: 5 },
  6: { name: 'עפרת פחם', color: '#334155', topColor: '#0f172a', hardness: 4, points: 18 },
  7: { name: 'יהלום חוליק', color: '#475569', topColor: '#22d3ee', hardness: 5, points: 35 },
  8: { name: 'בלוק חוליק זוהר', color: '#f59e0b', topColor: '#fef08a', hardness: 2, points: 20 },
  9: { name: 'סלע אם (Bedrock)', color: '#0f172a', hardness: 9999, points: 0 },
};

const HOTBAR_ITEMS: { tile: TileType; label: string; color: string }[] = [
  { tile: 0, label: 'מכוש (חציבה)', color: '#94a3b8' },
  { tile: 2, label: 'אדמה', color: '#854d0e' },
  { tile: 3, label: 'אבן', color: '#64748b' },
  { tile: 4, label: 'עץ', color: '#7c2d12' },
  { tile: 1, label: 'דשא', color: '#22c55e' },
  { tile: 8, label: 'בלוק זוהר', color: '#fbbf24' },
  { tile: 7, label: 'קוביות יהלום', color: '#22d3ee' },
];

function generateWorld(): TileType[][] {
  const grid: TileType[][] = Array.from({ length: WORLD_ROWS }, () =>
    Array<TileType>(WORLD_COLS).fill(0)
  );
  for (let c = 0; c < WORLD_COLS; c++) {
    const surface = Math.round(11 + Math.sin(c * 0.19) * 2.2 + Math.cos(c * 0.08) * 1.3);
    for (let r = 0; r < WORLD_ROWS; r++) {
      if (r === WORLD_ROWS - 1) {
        grid[r][c] = 9;
      } else if (r === surface) {
        grid[r][c] = 1;
      } else if (r > surface && r <= surface + 3) {
        grid[r][c] = 2;
      } else if (r > surface + 3) {
        const rand = ((c * 31 + r * 17) % 97) / 97;
        if (r >= WORLD_ROWS - 6 && rand < 0.14) {
          grid[r][c] = 7;
        } else if (rand < 0.18) {
          grid[r][c] = 6;
        } else {
          grid[r][c] = 3;
        }
      }
    }
    // Trees on some flat hills
    if (c > 4 && c < WORLD_COLS - 4 && c % 9 === 0) {
      grid[surface - 1][c] = 4;
      grid[surface - 2][c] = 4;
      grid[surface - 3][c] = 4;
      for (let lc = c - 1; lc <= c + 1; lc++) {
        grid[surface - 4][lc] = 5;
        grid[surface - 3][lc] = grid[surface - 3][lc] || 5;
      }
      grid[surface - 5][c] = 5;
    }
  }
  return grid;
}

const VILLAGER_HOLIK: HolikDef = {
  id: 'mc_villager',
  index: 0,
  name: 'חוליק כפרי',
  description: '',
  tier: 'common',
  isStarter: true,
  price: 0,
  baseColor: '#34d399',
  accentColor: '#059669',
  glowColor: '#a7f3d0',
  accessory: 'leaf_sprout',
  effect: 'solid',
  abilities: [],
};

const CREEPER_HOLIK: HolikDef = {
  id: 'mc_creeper',
  index: 0,
  name: 'חוליק קריפר',
  description: '',
  tier: 'epic',
  isStarter: false,
  price: 0,
  baseColor: '#16a34a',
  accentColor: '#052e16',
  glowColor: '#4ade80',
  accessory: 'pixel_glitch' as never,
  effect: 'pixel_glitch',
  abilities: [],
};

export const MinecraftHolikGame: React.FC<MinecraftHolikGameProps> = ({
  activeHolik,
  onEarnStageKlonks,
  onScoreChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const buffs = aggregateGameBuffs(activeHolik, 'minecraft');

  const [selectedSlot, setSelectedSlot] = useState(0);
  const [actionMode, setActionMode] = useState<'auto' | 'mine' | 'place'>('auto');
  const [hud, setHud] = useState({
    score: 0,
    level: 1,
    minedInStage: 0,
    stageTarget: 10,
    hp: 5 + buffs.shieldCharges,
    blocksBag: 18,
    timeLabel: 'צהריים',
  });

  const keysRef = useRef<Record<string, boolean>>({});
  const stateRef = useRef({
    world: generateWorld(),
    player: { x: 10 * TILE_PX, y: 7 * TILE_PX, vx: 0, vy: 0, onGround: false, facing: 1 },
    npcs: [
      { x: 18 * TILE_PX, y: 8 * TILE_PX, vx: 1.1, vy: 0, kind: 'villager' as 'villager' | 'creeper', hp: 3, seed: 11 },
      { x: 28 * TILE_PX, y: 8 * TILE_PX, vx: -1.0, vy: 0, kind: 'creeper' as 'villager' | 'creeper', hp: 2, seed: 22 },
      { x: 38 * TILE_PX, y: 8 * TILE_PX, vx: 1.1, vy: 0, kind: 'villager' as 'villager' | 'creeper', hp: 3, seed: 33 },
      { x: 46 * TILE_PX, y: 8 * TILE_PX, vx: -1.1, vy: 0, kind: 'creeper' as 'villager' | 'creeper', hp: 2, seed: 44 },
    ],
    mineTarget: null as { r: number; c: number; progress: number } | null,
    selectedSlot: 0,
    actionMode: 'auto' as 'auto' | 'mine' | 'place',
    score: 0,
    level: 1,
    minedInStage: 0,
    stageTarget: 10,
    hp: 5 + buffs.shieldCharges,
    blocksBag: 18,
    worldTick: 0,
    hitInvulnUntil: 0,
  });

  useEffect(() => {
    stateRef.current.selectedSlot = selectedSlot;
  }, [selectedSlot]);

  useEffect(() => {
    stateRef.current.actionMode = actionMode;
  }, [actionMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
      if (e.key >= '1' && e.key <= '7') {
        setSelectedSlot(Number(e.key) - 1);
      }
      if (e.code === 'Space' && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        const tag = (document.activeElement as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
        }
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
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' && canvas.parentElement ? new ResizeObserver(resize) : null;
    if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

    const isSolidAt = (px: number, py: number) => {
      const c = Math.floor(px / TILE_PX);
      const r = Math.floor(py / TILE_PX);
      if (c < 0 || c >= WORLD_COLS || r < 0 || r >= WORLD_ROWS) return true;
      return stateRef.current.world[r][c] !== 0;
    };

    let animId = 0;
    let hudSyncCounter = 0;

    const loop = (now: number) => {
      const s = stateRef.current;
      const rect = canvas.getBoundingClientRect();
      const viewW = Math.max(320, rect.width || 720);
      const viewH = Math.max(320, rect.height || 440);

      s.worldTick += 1;
      const keys = keysRef.current;
      const speedPx = 3.2 * buffs.speedMult;

      if (keys.ArrowLeft || keys.KeyA) {
        s.player.vx = -speedPx;
        s.player.facing = -1;
      } else if (keys.ArrowRight || keys.KeyD) {
        s.player.vx = speedPx;
        s.player.facing = 1;
      } else {
        s.player.vx *= 0.72;
      }

      if ((keys.Space || keys.ArrowUp || keys.KeyW) && s.player.onGround) {
        s.player.vy = -8.4;
        s.player.onGround = false;
        playTone(420, 0.05, 'triangle', 0.04);
      }

      s.player.vy = Math.min(11, s.player.vy + 0.44);

      // Horizontal move & collision
      const nextX = s.player.x + s.player.vx;
      const half = 9;
      if (!isSolidAt(nextX - half, s.player.y - 8) && !isSolidAt(nextX + half, s.player.y - 8) &&
          !isSolidAt(nextX - half, s.player.y + 8) && !isSolidAt(nextX + half, s.player.y + 8)) {
        s.player.x = nextX;
      } else {
        s.player.vx = 0;
      }

      // Vertical move & collision
      const nextY = s.player.y + s.player.vy;
      if (!isSolidAt(s.player.x - half, nextY + 10) && !isSolidAt(s.player.x + half, nextY + 10) &&
          !isSolidAt(s.player.x - half, nextY - 10) && !isSolidAt(s.player.x + half, nextY - 10)) {
        s.player.y = nextY;
        s.player.onGround = false;
      } else {
        if (s.player.vy > 0) {
          s.player.onGround = true;
        }
        s.player.vy = 0;
      }

      // Update NPC Holiks (Villagers & Pixel Creepers)
      for (const npc of s.npcs) {
        npc.vy = Math.min(10, npc.vy + 0.42);
        const targetDir = npc.kind === 'creeper' ? (s.player.x > npc.x ? 1 : -1) : Math.sign(npc.vx || 1);
        const stepX = npc.kind === 'creeper' ? targetDir * 1.15 : npc.vx;
        if (!isSolidAt(npc.x + stepX + Math.sign(stepX) * 11, npc.y)) {
          npc.x += stepX;
        } else {
          if (npc.kind === 'villager') {
            npc.vx = -npc.vx;
          } else if (isSolidAt(npc.x, npc.y + 13)) {
            npc.vy = -7.2; // Creeper Holik hops obstacles!
          }
        }
        if (!isSolidAt(npc.x, npc.y + npc.vy + 11) && !isSolidAt(npc.x, npc.y + npc.vy - 10)) {
          npc.y += npc.vy;
        } else {
          npc.vy = 0;
        }

        if (npc.kind === 'creeper' && Math.hypot(npc.x - s.player.x, npc.y - s.player.y) < 22 && now > s.hitInvulnUntil) {
          s.hitInvulnUntil = now + 1400;
          s.hp = Math.max(1, s.hp - 1);
          npc.x += (npc.x > s.player.x ? 1 : -1) * 42;
          playTone(190, 0.14, 'sawtooth', 0.06);
        }
      }

      // Camera centered on Holik player
      const camX = Math.max(0, Math.min(WORLD_COLS * TILE_PX - viewW, s.player.x - viewW / 2));
      const camY = Math.max(0, Math.min(WORLD_ROWS * TILE_PX - viewH, s.player.y - viewH / 2));

      // Sky gradient (gentle Day/Night cycle)
      const dayPhase = (Math.sin(s.worldTick * 0.002) + 1) / 2; // 0 night, 1 day
      const skyGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      skyGrad.addColorStop(0, dayPhase > 0.35 ? '#0c4a6e' : '#020617');
      skyGrad.addColorStop(1, dayPhase > 0.35 ? '#38bdf8' : '#1e1b4b');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, viewW, viewH);

      // Sun / Moon square (Minecraft style!)
      const orbX = viewW * (0.15 + 0.7 * ((s.worldTick * 0.0005) % 1));
      ctx.fillStyle = dayPhase > 0.35 ? '#fde047' : '#e2e8f0';
      ctx.fillRect(orbX, 24, 26, 26);

      // Draw visible world tiles
      const startCol = Math.max(0, Math.floor(camX / TILE_PX));
      const endCol = Math.min(WORLD_COLS - 1, Math.ceil((camX + viewW) / TILE_PX));
      const startRow = Math.max(0, Math.floor(camY / TILE_PX));
      const endRow = Math.min(WORLD_ROWS - 1, Math.ceil((camY + viewH) / TILE_PX));

      for (let r = startRow; r <= endRow; r++) {
        for (let c = startCol; c <= endCol; c++) {
          const t = s.world[r][c];
          if (t === 0) continue;
          const sx = Math.floor(c * TILE_PX - camX);
          const sy = Math.floor(r * TILE_PX - camY);
          const info = TILE_INFO[t];
          ctx.fillStyle = info.color;
          ctx.fillRect(sx, sy, TILE_PX, TILE_PX);

          if (info.topColor) {
            if (t === 1) {
              ctx.fillStyle = info.topColor;
              ctx.fillRect(sx, sy, TILE_PX, 7);
            } else {
              // Ore flecks
              ctx.fillStyle = info.topColor;
              ctx.fillRect(sx + 5, sy + 6, 5, 5);
              ctx.fillRect(sx + 16, sy + 14, 6, 6);
              ctx.fillRect(sx + 8, sy + 18, 4, 4);
            }
          }

          ctx.strokeStyle = 'rgba(0,0,0,0.18)';
          ctx.lineWidth = 1;
          ctx.strokeRect(sx, sy, TILE_PX, TILE_PX);
        }
      }

      // Draw NPC Holik characters
      for (const npc of s.npcs) {
        const nx = npc.x - camX;
        const ny = npc.y - camY;
        if (nx < -40 || nx > viewW + 40) continue;
        drawStyledHolik(
          ctx,
          { x: nx, y: ny, r: 11, vx: npc.vx, vy: npc.vy, seed: npc.seed },
          npc.kind === 'villager' ? VILLAGER_HOLIK : CREEPER_HOLIK,
          now,
          true
        );
      }

      // Draw Player Holik character!
      const px = s.player.x - camX;
      const py = s.player.y - camY;
      drawStyledHolik(
        ctx,
        {
          x: px,
          y: py,
          r: 12,
          vx: s.player.vx,
          vy: s.player.vy,
          seed: 1,
        },
        activeHolik,
        now,
        true
      );
      // Little blocky pickaxe held by Holik
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(px + s.player.facing * 9, py + 2);
      ctx.lineTo(px + s.player.facing * 17, py - 6);
      ctx.stroke();

      hudSyncCounter++;
      if (hudSyncCounter % 12 === 0) {
        setHud({
          score: s.score,
          level: s.level,
          minedInStage: s.minedInStage,
          stageTarget: s.stageTarget,
          hp: s.hp,
          blocksBag: s.blocksBag,
          timeLabel: dayPhase > 0.35 ? 'יום שמשי' : 'ליל קריפרים',
        });
        onScoreChange?.(s.score, s.level);
      }

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(animId);
      ro?.disconnect();
    };
  }, [activeHolik, buffs.speedMult, onScoreChange]);

  const interactTileAt = (clientX: number, clientY: number, isRightClick: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const viewW = rect.width;
    const viewH = rect.height;
    const s = stateRef.current;
    const camX = Math.max(0, Math.min(WORLD_COLS * TILE_PX - viewW, s.player.x - viewW / 2));
    const camY = Math.max(0, Math.min(WORLD_ROWS * TILE_PX - viewH, s.player.y - viewH / 2));

    const worldX = clientX - rect.left + camX;
    const worldY = clientY - rect.top + camY;

    // Check if clicking near a Creeper Holik to knock it away for points
    for (const npc of s.npcs) {
      if (npc.kind === 'creeper' && Math.hypot(worldX - npc.x, worldY - npc.y) < 30) {
        npc.x += (npc.x > s.player.x ? 1 : -1) * 75;
        npc.vy = -5;
        const pts = Math.round(25 * buffs.scoreMult);
        s.score += pts;
        playTone(620, 0.08, 'triangle', 0.06);
        return;
      }
    }

    const col = Math.floor(worldX / TILE_PX);
    const row = Math.floor(worldY / TILE_PX);
    if (col < 0 || col >= WORLD_COLS || row < 0 || row >= WORLD_ROWS) return;

    const distTiles = Math.hypot(col - s.player.x / TILE_PX, row - s.player.y / TILE_PX);
    if (distTiles > 5.8) return;

    const tile = s.world[row][col];
    const selectedTile = HOTBAR_ITEMS[s.selectedSlot]?.tile ?? 0;
    const wantsPlace = s.actionMode === 'place' || (s.actionMode === 'auto' && (isRightClick || (selectedTile !== 0 && tile === 0)));

    if (wantsPlace && selectedTile !== 0 && tile === 0 && s.blocksBag > 0) {
      // Prevent placing directly inside player hitbox
      if (Math.abs(col * TILE_PX + 14 - s.player.x) < 16 && Math.abs(row * TILE_PX + 14 - s.player.y) < 16) {
        return;
      }
      s.world[row][col] = selectedTile;
      s.blocksBag -= 1;
      s.score += Math.round(6 * buffs.scoreMult);
      playTone(340, 0.05, 'square', 0.04);
      return;
    }

    if (tile !== 0 && tile !== 9) {
      s.world[row][col] = 0;
      const yieldBonus = buffs.miningYieldBonus > 0 ? Math.round(1 + buffs.miningYieldBonus) : 1;
      s.blocksBag += yieldBonus;
      s.score += Math.round(TILE_INFO[tile].points * buffs.scoreMult);
      s.minedInStage += 1;
      playTone(260 + tile * 45, 0.06, 'triangle', 0.05);

      if (s.minedInStage >= s.stageTarget) {
        const cleared = s.level;
        s.level += 1;
        s.minedInStage = 0;
        s.stageTarget = 10 + s.level * 3;
        onEarnStageKlonks(cleared);
      }
    }
  };

  const nudgeMove = (dx: number, jump = false) => {
    const s = stateRef.current;
    s.player.vx = dx * 5.2 * buffs.speedMult;
    s.player.facing = dx >= 0 ? 1 : -1;
    if (jump && s.player.onGround) {
      s.player.vy = -8.4;
      s.player.onGround = false;
    }
  };

  return (
    <div className="space-y-3" data-testid="minecraft-holik-game">
      {/* Top Minecraft HUD */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-slate-900/90 border border-emerald-500/35 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-extrabold text-emerald-300">⛏️ מיינקראפט חוליקים</span>
          <span className="text-slate-300 font-mono-tech tabular-nums">
            שלב <strong className="text-sky-300">{hud.level}</strong> ({hud.minedInStage}/{hud.stageTarget} כרייה לשלב)
          </span>
          <span className="text-slate-300 font-mono-tech tabular-nums">
            ניקוד: <strong className="text-amber-300">{hud.score}</strong>
          </span>
          <span className="text-rose-300 font-bold font-mono-tech">❤️ {hud.hp}</span>
          <span className="text-cyan-300 font-mono-tech">🧱 {hud.blocksBag} בלוקים</span>
          <span className="text-slate-400">{hud.timeLabel}</span>
        </div>

        <div className="flex items-center gap-1.5">
          {(['auto', 'mine', 'place'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setActionMode(m)}
              className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition ${
                actionMode === m
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {m === 'auto' ? 'אוטומטי' : m === 'mine' ? 'כרייה' : 'בנייה'}
            </button>
          ))}
        </div>
      </div>

      {/* Canvas Viewport */}
      <div className="relative h-[420px] rounded-2xl overflow-hidden border border-emerald-500/40 shadow-2xl">
        <canvas
          ref={canvasRef}
          data-testid="minecraft-canvas"
          onContextMenu={(e) => {
            e.preventDefault();
            interactTileAt(e.clientX, e.clientY, true);
          }}
          onPointerDown={(e) => {
            interactTileAt(e.clientX, e.clientY, e.button === 2);
          }}
          className="w-full h-full block cursor-crosshair touch-none"
        />

        {/* Compact Touch/Click D-pad */}
        <div className="absolute bottom-3 right-3 flex items-center gap-1.5 bg-slate-950/75 p-1.5 rounded-xl border border-slate-700/70">
          <button
            type="button"
            onClick={() => nudgeMove(1, false)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
            aria-label="זוז ימינה"
          >
            ◀
          </button>
          <button
            type="button"
            onClick={() => nudgeMove(0, true)}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
            aria-label="קפוץ"
          >
            קפוץ ⬆
          </button>
          <button
            type="button"
            onClick={() => nudgeMove(-1, false)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
            aria-label="זוז שמאלה"
          >
            ▶
          </button>
        </div>
      </div>

      {/* Minecraft Hotbar */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 bg-slate-950/85 p-2 rounded-2xl border border-slate-800">
        {HOTBAR_ITEMS.map((item, idx) => {
          const active = selectedSlot === idx;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => setSelectedSlot(idx)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                active
                  ? 'bg-emerald-500/20 border-emerald-400 text-white'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              <span className="w-3.5 h-3.5 rounded-sm border border-white/30" style={{ backgroundColor: item.color }} />
              <span>{item.label}</span>
              <span className="text-[10px] font-mono opacity-60">{idx + 1}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
