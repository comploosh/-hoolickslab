import type { HolikGameId } from '../types/holik';
import type { GameCatalogItem } from './holikGames';

export interface CanvasRectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function getScaledCanvasCoords(
  clientX: number,
  clientY: number,
  rect: CanvasRectLike,
  logicalWidth: number,
  logicalHeight: number
): { x: number; y: number } {
  const safeW = rect.width > 0 ? rect.width : logicalWidth;
  const safeH = rect.height > 0 ? rect.height : logicalHeight;
  const x = ((clientX - rect.left) / safeW) * logicalWidth;
  const y = ((clientY - rect.top) / safeH) * logicalHeight;
  return {
    x: Math.max(0, Math.min(logicalWidth, x)),
    y: Math.max(0, Math.min(logicalHeight, y)),
  };
}

export interface GridVec {
  dx: number;
  dy: number;
}

export function enqueueSnakeTurn(
  queue: GridVec[],
  currentDir: GridVec,
  nextDir: GridVec
): GridVec[] {
  const reference = queue.length > 0 ? queue[queue.length - 1] : currentDir;
  // Ignore same direction or exact 180-degree opposite turn
  if (reference.dx === nextDir.dx && reference.dy === nextDir.dy) {
    return queue;
  }
  if (reference.dx + nextDir.dx === 0 && reference.dy + nextDir.dy === 0) {
    return queue;
  }
  if (queue.length >= 2) {
    return queue;
  }
  return [...queue, nextDir];
}

export function pickFreeSnakeFood(
  cols: number,
  rows: number,
  snakeCells: { x: number; y: number }[],
  rng: () => number = Math.random
): { x: number; y: number } {
  const occupied = new Set(snakeCells.map((c) => `${c.x},${c.y}`));
  const free: { x: number; y: number }[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!occupied.has(`${x},${y}`)) {
        free.push({ x, y });
      }
    }
  }
  if (free.length === 0) {
    return { x: 0, y: 0 };
  }
  const idx = Math.min(free.length - 1, Math.floor(rng() * free.length));
  return free[idx];
}

export interface MazeGridData {
  cols: number;
  rows: number;
  walls: number[][]; // 1 = wall, 0 = open path
  start: { c: number; r: number };
  goal: { c: number; r: number };
}

export function isMazeSolvable(
  walls: number[][],
  start: { c: number; r: number },
  goal: { c: number; r: number }
): boolean {
  const rows = walls.length;
  const cols = rows > 0 ? walls[0].length : 0;
  if (rows === 0 || cols === 0) return false;
  if (walls[start.r]?.[start.c] !== 0 || walls[goal.r]?.[goal.c] !== 0) return false;

  const visited = new Set<string>([`${start.c},${start.r}`]);
  const queue: { c: number; r: number }[] = [start];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.c === goal.c && cur.r === goal.r) return true;
    for (const [dc, dr] of dirs) {
      const nc = cur.c + dc;
      const nr = cur.r + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      if (walls[nr][nc] !== 0) continue;
      const key = `${nc},${nr}`;
      if (!visited.has(key)) {
        visited.add(key);
        queue.push({ c: nc, r: nr });
      }
    }
  }
  return false;
}

export function generateSolvableMaze(
  level: number,
  rng: () => number = Math.random
): MazeGridData {
  // Odd dimensions scaling cleanly from 9x7 up to 17x11
  const tier = Math.min(4, Math.max(0, Math.floor((level - 1) / 2)));
  const cols = 9 + tier * 2;
  const rows = 7 + Math.min(2, tier) * 2;
  const walls: number[][] = Array.from({ length: rows }, () => Array<number>(cols).fill(1));

  const carve = (c: number, r: number) => {
    walls[r][c] = 0;
    const dirs = [
      [2, 0],
      [-2, 0],
      [0, 2],
      [0, -2],
    ];
    for (let i = dirs.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [dirs[i], dirs[j]] = [dirs[j], dirs[i]];
    }
    for (const [dc, dr] of dirs) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc > 0 && nc < cols - 1 && nr > 0 && nr < rows - 1 && walls[nr][nc] === 1) {
        walls[r + dr / 2][c + dc / 2] = 0;
        carve(nc, nr);
      }
    }
  };

  carve(1, 1);
  const start = { c: 1, r: 1 };
  const goal = { c: cols - 2, r: rows - 2 };
  walls[start.r][start.c] = 0;
  walls[goal.r][goal.c] = 0;

  // Open 1 extra loop at higher levels so navigation feels dynamic
  if (level >= 2) {
    const midR = Math.floor(rows / 2);
    const midC = Math.floor(cols / 2);
    if (midR > 0 && midR < rows - 1 && midC > 0 && midC < cols - 1) {
      walls[midR][midC] = 0;
    }
  }

  return { cols, rows, walls, start, goal };
}

export interface MathQuestion {
  text: string;
  ans: number;
  opts: number[];
}

export function generateMathQuestion(
  level: number,
  rng: () => number = Math.random
): MathQuestion {
  const safeLvl = Math.max(1, Math.floor(level));
  const opRoll = rng();
  let a: number;
  let b: number;
  let ans: number;
  let text: string;

  if (opRoll < 0.42) {
    a = 3 + Math.floor(rng() * (8 + safeLvl * 6));
    b = 2 + Math.floor(rng() * (7 + safeLvl * 5));
    ans = a + b;
    text = `${a} + ${b} = ?`;
  } else if (opRoll < 0.72) {
    const small = 2 + Math.floor(rng() * (6 + safeLvl * 4));
    const diff = 2 + Math.floor(rng() * (8 + safeLvl * 5));
    a = small + diff;
    b = small;
    ans = diff;
    text = `${a} - ${b} = ?`;
  } else {
    a = 2 + Math.floor(rng() * Math.min(12, 4 + safeLvl * 2));
    b = 2 + Math.floor(rng() * Math.min(12, 4 + safeLvl * 2));
    ans = a * b;
    text = `${a} × ${b} = ?`;
  }

  const optSet = new Set<number>([ans]);
  const deltas = [-4, -3, -2, -1, 1, 2, 3, 4, 5, 6, 8, 10];
  let guard = 0;
  while (optSet.size < 4 && guard < 40) {
    guard++;
    const delta = deltas[Math.floor(rng() * deltas.length)];
    const candidate = ans + delta;
    if (candidate >= 0 && candidate !== ans) {
      optSet.add(candidate);
    }
  }
  let fallback = 1;
  while (optSet.size < 4) {
    optSet.add(ans + fallback++);
  }

  const opts = Array.from(optSet);
  for (let i = opts.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [opts[i], opts[j]] = [opts[j], opts[i]];
  }

  return { text, ans, opts };
}

export interface TowerSliceResult {
  hit: boolean;
  perfect: boolean;
  x: number;
  w: number;
}

export function computeTowerSlice(
  prevX: number,
  prevW: number,
  moverX: number,
  moverW: number,
  minOverlap = 16
): TowerSliceResult {
  if (Math.abs(moverX - prevX) <= 6) {
    return { hit: true, perfect: true, x: prevX, w: prevW };
  }
  const overlapStart = Math.max(prevX, moverX);
  const overlapEnd = Math.min(prevX + prevW, moverX + moverW);
  const w = overlapEnd - overlapStart;
  if (w < minOverlap) {
    return { hit: false, perfect: false, x: overlapStart, w: Math.max(0, w) };
  }
  return { hit: true, perfect: false, x: overlapStart, w };
}

export function pickNonRepeatingSlot(
  totalSlots: number,
  prevIdx: number,
  rng: () => number = Math.random
): number {
  if (totalSlots <= 1) return 0;
  const candidate = Math.floor(rng() * (totalSlots - 1));
  return candidate >= prevIdx ? candidate + 1 : candidate;
}

export function getSideMoreGames(
  enteredGame: HolikGameId,
  allCatalog: GameCatalogItem[],
  extra4: GameCatalogItem[]
): GameCatalogItem[] {
  const result: GameCatalogItem[] = [];
  for (const g of extra4) {
    if (g.id !== enteredGame && result.length < 4) {
      result.push(g);
    }
  }
  if (result.length < 4) {
    for (const g of allCatalog) {
      if (g.id !== enteredGame && !result.some((item) => item.id === g.id)) {
        result.push(g);
        if (result.length === 4) break;
      }
    }
  }
  return result;
}
