import test from 'node:test';
import assert from 'node:assert/strict';
import { EXTRA_4_GAMES, GAME_CATALOG } from './holikGames';
import {
  computeTowerSlice,
  enqueueSnakeTurn,
  generateMathQuestion,
  generateSolvableMaze,
  getScaledCanvasCoords,
  getSideMoreGames,
  isMazeSolvable,
  pickFreeSnakeFood,
  pickNonRepeatingSlot,
} from './miniGamesLogic';

test('getScaledCanvasCoords scales pointer coordinates accurately across responsive canvas sizes', () => {
  const pt = getScaledCanvasCoords(200, 150, { left: 20, top: 50, width: 360, height: 210 }, 720, 420);
  assert.equal(pt.x, 360);
  assert.equal(pt.y, 200);

  const clamped = getScaledCanvasCoords(-10, 999, { left: 0, top: 0, width: 360, height: 210 }, 720, 420);
  assert.deepEqual(clamped, { x: 0, y: 420 });
});

test('enqueueSnakeTurn prevents 180-degree self-reversal within a tick while queuing valid consecutive turns', () => {
  const initialDir = { dx: 1, dy: 0 };
  // Instant left while moving right must be ignored
  assert.deepEqual(enqueueSnakeTurn([], initialDir, { dx: -1, dy: 0 }), []);

  // Up followed quickly by Left should queue both turns so Up runs first and Left next tick
  const q1 = enqueueSnakeTurn([], initialDir, { dx: 0, dy: -1 });
  assert.deepEqual(q1, [{ dx: 0, dy: -1 }]);
  const q2 = enqueueSnakeTurn(q1, initialDir, { dx: -1, dy: 0 });
  assert.deepEqual(q2, [
    { dx: 0, dy: -1 },
    { dx: -1, dy: 0 },
  ]);
});

test('pickFreeSnakeFood never places food on top of any snake segment', () => {
  const snake = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
  ];
  const food = pickFreeSnakeFood(2, 2, snake, () => 0);
  assert.deepEqual(food, { x: 1, y: 1 });
});

test('generateSolvableMaze produces solvable mazes across levels', () => {
  for (let lvl = 1; lvl <= 8; lvl++) {
    const maze = generateSolvableMaze(lvl);
    assert.equal(isMazeSolvable(maze.walls, maze.start, maze.goal), true);
  }
});

test('generateMathQuestion always generates 4 unique non-negative options containing the exact answer', () => {
  for (let lvl = 1; lvl <= 10; lvl++) {
    for (let k = 0; k < 20; k++) {
      const q = generateMathQuestion(lvl);
      assert.equal(q.opts.length, 4);
      assert.equal(new Set(q.opts).size, 4);
      assert.ok(q.opts.includes(q.ans));
      assert.ok(q.opts.every((v) => v >= 0));
    }
  }
});

test('computeTowerSlice snaps near-exact drops as perfect and trims overhanging blocks cleanly', () => {
  const perfect = computeTowerSlice(100, 180, 104, 180);
  assert.equal(perfect.hit, true);
  assert.equal(perfect.perfect, true);
  assert.equal(perfect.w, 180);

  const trimmed = computeTowerSlice(100, 180, 140, 180);
  assert.equal(trimmed.hit, true);
  assert.equal(trimmed.perfect, false);
  assert.equal(trimmed.x, 140);
  assert.equal(trimmed.w, 140);

  const missed = computeTowerSlice(100, 180, 275, 180);
  assert.equal(missed.hit, false);
});

test('pickNonRepeatingSlot never picks the exact same hole consecutively', () => {
  for (let prev = 0; prev < 9; prev++) {
    const next = pickNonRepeatingSlot(9, prev, () => 0.42);
    assert.notEqual(next, prev);
    assert.ok(next >= 0 && next < 9);
  }
});

test('getSideMoreGames always returns exactly 4 distinct games excluding the currently entered game', () => {
  const sideForMinecraft = getSideMoreGames('minecraft', GAME_CATALOG, EXTRA_4_GAMES);
  assert.equal(sideForMinecraft.length, 4);
  assert.equal(sideForMinecraft.some((g) => g.id === 'minecraft'), false);
  assert.deepEqual(
    sideForMinecraft.map((g) => g.id),
    EXTRA_4_GAMES.map((g) => g.id)
  );

  const sideForSimon = getSideMoreGames('simon', GAME_CATALOG, EXTRA_4_GAMES);
  assert.equal(sideForSimon.length, 4);
  assert.equal(sideForSimon.some((g) => g.id === 'simon'), false);
  assert.equal(new Set(sideForSimon.map((g) => g.id)).size, 4);
});

test('all 23 games in GAME_CATALOG define an explicit stageGoalSummary and minecraft is marked 3D', () => {
  assert.equal(GAME_CATALOG.length, 23);
  for (const game of GAME_CATALOG) {
    assert.ok(game.stageGoalSummary.trim().length > 8, `Missing stageGoalSummary for ${game.id}`);
  }
  const mc = GAME_CATALOG.find((g) => g.id === 'minecraft');
  assert.ok(mc);
  assert.ok(mc.badgeText.includes('3D'));
});

