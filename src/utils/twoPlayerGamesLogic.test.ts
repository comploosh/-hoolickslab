import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkHockeyGoal,
  computeHockeyBotTarget,
  computePongPaddleBounce,
  evaluateTwoPlayerMatchResult,
  resolveMalletPuckCollision,
  stepRicochetProjectile,
} from './twoPlayerGamesLogic';

test('resolveMalletPuckCollision transfers momentum and clamps excessive speed', () => {
  const puck = { x: 200, y: 200, vx: 0, vy: 0, r: 14 };
  const mallet = { x: 175, y: 200, vx: 18, vy: 2, r: 20 }; // distance 25 < 34
  const res = resolveMalletPuckCollision(puck, mallet, 14);
  assert.equal(res.hit, true);
  assert.ok(res.puck.vx > 5);
  assert.ok(Math.hypot(res.puck.vx, res.puck.vy) <= 14.01);
  // Overlap must be separated
  assert.ok(Math.hypot(res.puck.x - mallet.x, res.puck.y - mallet.y) >= puck.r + mallet.r);
});

test('checkHockeyGoal distinguishes left goal (P2 scores), right goal (P1 scores), and wall bounce', () => {
  const bounds = { width: 760, height: 440 };
  // Middle height, right edge -> P1 scores
  assert.deepEqual(
    checkHockeyGoal({ x: 750, y: 220, vx: 4, vy: 0, r: 14 }, bounds),
    { scorer: 1, inGoalY: true }
  );
  // Middle height, left edge -> P2 scores
  assert.deepEqual(
    checkHockeyGoal({ x: 10, y: 220, vx: -4, vy: 0, r: 14 }, bounds),
    { scorer: 2, inGoalY: true }
  );
  // Near top corner -> NOT in goal
  assert.deepEqual(
    checkHockeyGoal({ x: 750, y: 40, vx: 4, vy: 0, r: 14 }, bounds),
    { scorer: null, inGoalY: false }
  );
});

test('computeHockeyBotTarget stays on defensive right half and tracks approaching puck', () => {
  const bounds = { width: 760, height: 440 };
  const target = computeHockeyBotTarget(
    { x: 560, y: 120, vx: 3, vy: 0, r: 14 },
    680,
    220,
    bounds
  );
  assert.ok(target.x >= bounds.width * 0.54);
  assert.ok(target.y < 200);
});

test('computePongPaddleBounce produces outward direction and steeper angle on paddle edges', () => {
  const center = computePongPaddleBounce(200, 200, 42, -6, true);
  assert.ok(center.vx > 0);
  assert.ok(Math.abs(center.vy) < 0.05);

  const edge = computePongPaddleBounce(240, 200, 42, 6, false);
  assert.ok(edge.vx < 0);
  assert.ok(edge.vy > 3.5);
});

test('stepRicochetProjectile bounces cleanly off walls and obstacles and expires after max bounces', () => {
  const bounds = { width: 720, height: 420 };
  const obs = [{ x: 340, y: 160, w: 40, h: 100 }];

  const hitWall = stepRicochetProjectile(14, 100, -6, 0, 5, 2, bounds, obs, 1);
  assert.equal(hitWall.bounced, true);
  assert.ok(hitWall.vx > 0);
  assert.equal(hitWall.bouncesLeft, 1);
  assert.equal(hitWall.expired, false);

  const expiredHit = stepRicochetProjectile(14, 100, -6, 0, 5, 0, bounds, obs, 1);
  assert.equal(expiredHit.expired, true);

  const hitObstacle = stepRicochetProjectile(336, 210, 6, 0, 5, 2, bounds, obs, 1);
  assert.equal(hitObstacle.bounced, true);
  assert.ok(hitObstacle.vx < 0);
});

test('evaluateTwoPlayerMatchResult detects winner accurately at target score', () => {
  assert.deepEqual(evaluateTwoPlayerMatchResult(4, 3, 5), { finished: false, winner: null });
  assert.deepEqual(evaluateTwoPlayerMatchResult(5, 3, 5), { finished: true, winner: 1 });
  assert.deepEqual(evaluateTwoPlayerMatchResult(2, 5, 5), { finished: true, winner: 2 });
  assert.deepEqual(evaluateTwoPlayerMatchResult(5, 5, 5), { finished: true, winner: 'tie' });
});
