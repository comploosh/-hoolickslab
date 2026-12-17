import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canCraftRecipe,
  craftRecipe,
  createMinecraft3DWorld,
  createStageQuest,
  createStarterGearState,
  evaluateSwordSwing,
  findSurfaceY,
  getBlock,
  getBlockResourceDrops,
  getExposedBlocks,
  getLookDirection3D,
  MC3D_SX,
  MC3D_SY,
  MC3D_SZ,
  raycastVoxel,
  setBlock,
  stepPlayerPhysics3D,
} from './minecraft3dWorld';

test('createMinecraft3DWorld spawns valid terrain, cave grotto with rare ores, golden beacon, and hard stage quest', () => {
  const w1 = createMinecraft3DWorld(1);
  const w2 = createMinecraft3DWorld(2);
  const w3 = createMinecraft3DWorld(3);

  assert.equal(w1.blocks.length, MC3D_SX * MC3D_SY * MC3D_SZ);
  assert.equal(w1.stageTarget, 8);
  assert.equal(w3.stageTarget, 14);

  // Spawn must stand on solid ground with headroom
  assert.ok(getBlock(w1.blocks, w1.spawn.x, w1.spawn.y - 1, w1.spawn.z) !== 0);
  assert.equal(getBlock(w1.blocks, w1.spawn.x, w1.spawn.y, w1.spawn.z), 0);
  assert.equal(getBlock(w1.blocks, w1.spawn.x, w1.spawn.y + 1, w1.spawn.z), 0);

  // Golden Beacon Crystal (tile 10) sits at beacon coords with clear sky above
  assert.equal(getBlock(w1.blocks, w1.beacon.x, w1.beacon.y, w1.beacon.z), 10);
  assert.equal(getBlock(w1.blocks, w1.beacon.x, w1.beacon.y - 1, w1.beacon.z), 8);
  assert.equal(getBlock(w1.blocks, w1.beacon.x, w1.beacon.y + 1, w1.beacon.z), 0);

  // Cave rare ores exist (Emerald 11 & Imperial Ruby 12)
  assert.equal(getBlock(w1.blocks, 8, 2, 6), 11);
  assert.equal(getBlock(w1.blocks, 8, 1, 8), 12);

  // Stage quests cover all 3 hard quest categories
  assert.equal(w1.quest.kind, 'craft_item');
  assert.equal(w2.quest.kind, 'defeat_boss');
  assert.equal(w3.quest.kind, 'find_rare');
  assert.ok((w2.quest.bossMaxHp ?? 0) >= 18);
});

test('createStageQuest cycles through craft_item, defeat_boss, and find_rare with escalating difficulty', () => {
  const q1 = createStageQuest(1);
  const q2 = createStageQuest(2);
  const q3 = createStageQuest(3);
  const q4 = createStageQuest(4);
  const q5 = createStageQuest(5);
  const q6 = createStageQuest(6);

  assert.equal(q1.kind, 'craft_item');
  assert.equal(q2.kind, 'defeat_boss');
  assert.equal(q3.kind, 'find_rare');
  assert.equal(q4.kind, 'craft_item');
  assert.equal(q5.kind, 'find_rare');
  assert.equal(q6.kind, 'defeat_boss');
  assert.ok((q6.bossMaxHp ?? 0) > (q2.bossMaxHp ?? 0));
});

test('crafting system validates ingredients, consumes resources, and upgrades tools/swords/hearts', () => {
  let state = createStarterGearState(5);
  assert.equal(canCraftRecipe(state.inventory, 'stone_sword'), false);

  // Gather 4 wood + 6 stone -> craft wood sword and stone sword
  state.inventory.wood += 3; // total 4
  state.inventory.stone += 6;
  assert.equal(canCraftRecipe(state.inventory, 'wood_sword'), true);
  assert.equal(canCraftRecipe(state.inventory, 'stone_sword'), true);

  const woodRes = craftRecipe(state, 'wood_sword');
  assert.equal(woodRes.ok, true);
  state = woodRes.state;
  assert.equal(state.swordTier, 'wood_sword');
  assert.equal(state.inventory.wood, 2);

  const stoneSwordRes = craftRecipe(state, 'stone_sword');
  assert.equal(stoneSwordRes.ok, true);
  state = stoneSwordRes.state;
  assert.equal(state.swordTier, 'stone_sword');
  assert.equal(state.inventory.wood, 0);
  assert.equal(state.inventory.stone, 1);
  assert.equal(state.craftedCounts.stone_sword, 1);

  // Failed craft leaves inventory intact
  const failRes = craftRecipe(state, 'diamond_sword');
  assert.equal(failRes.ok, false);
  assert.equal(failRes.state.inventory.stone, 1);

  // Crystal shield boosts maxHearts & heals
  state.hearts = 2;
  state.inventory.stone += 4;
  state.inventory.coal += 2;
  state.inventory.diamond += 1;
  const shieldRes = craftRecipe(state, 'crystal_shield');
  assert.equal(shieldRes.ok, true);
  assert.equal(shieldRes.state.hasShield, true);
  assert.equal(shieldRes.state.maxHearts, 7);
  assert.equal(shieldRes.state.hearts, 4);
});

test('getBlockResourceDrops yields expected mining materials including rare ores', () => {
  assert.deepEqual(getBlockResourceDrops(4), { wood: 1 });
  assert.deepEqual(getBlockResourceDrops(3), { stone: 1 });
  assert.deepEqual(getBlockResourceDrops(7), { diamond: 1, stone: 1 });
  assert.deepEqual(getBlockResourceDrops(11), { emerald: 1, stone: 1 });
  assert.deepEqual(getBlockResourceDrops(12), { ruby: 1, stone: 1 });
  assert.deepEqual(getBlockResourceDrops(2), {});
});

test('evaluateSwordSwing hits enemies inside reach and forward cone with knockback', () => {
  // Player at (10, 5, 10) facing -Z (yaw = 0)
  const hitFront = evaluateSwordSwing(10, 5, 10, 0, 10, 5, 7.5, 3.5, 5, 1.4);
  assert.equal(hitFront.hit, true);
  assert.equal(hitFront.damage, 5);
  assert.ok(hitFront.knockbackZ < -1.0);

  // Enemy behind player should miss
  const missBehind = evaluateSwordSwing(10, 5, 10, 0, 10, 5, 12.2, 3.5, 5, 1.4);
  assert.equal(missBehind.hit, false);

  // Enemy out of sword reach should miss
  const missFar = evaluateSwordSwing(10, 5, 10, 0, 10, 5, 4.0, 3.5, 5, 1.4);
  assert.equal(missFar.hit, false);
});

test('getExposedBlocks skips completely occluded interior blocks', () => {
  const w = createMinecraft3DWorld(1);
  const exposed = getExposedBlocks(w.blocks);

  assert.ok(exposed.length > 400);
  assert.ok(exposed.length < w.blocks.length);

  // Interior bedrock/deep cell far from cave at (2, 1, 2) should be completely occluded
  const hasInterior = exposed.some((b) => b.x === 2 && b.y === 1 && b.z === 2);
  assert.equal(hasInterior, false);
});

test('raycastVoxel finds hit block, surface tile, and adjacent placePos normal', () => {
  const blocks = new Uint8Array(MC3D_SX * MC3D_SY * MC3D_SZ);
  setBlock(blocks, 10, 4, 10, 3);

  const hitDown = raycastVoxel(blocks, 10.5, 8.5, 10.5, 0, -1, 0, 10);
  assert.ok(hitDown);
  assert.deepEqual(hitDown.block, { x: 10, y: 4, z: 10 });
  assert.deepEqual(hitDown.normal, { x: 0, y: 1, z: 0 });
  assert.deepEqual(hitDown.placePos, { x: 10, y: 5, z: 10 });
  assert.equal(hitDown.tile, 3);

  const dir = getLookDirection3D(-Math.PI / 2, 0);
  const hitSide = raycastVoxel(blocks, 7.5, 4.5, 10.5, dir.x, dir.y, dir.z, 10);
  assert.ok(hitSide);
  assert.deepEqual(hitSide.block, { x: 10, y: 4, z: 10 });
  assert.deepEqual(hitSide.normal, { x: -1, y: 0, z: 0 });
  assert.deepEqual(hitSide.placePos, { x: 9, y: 4, z: 10 });
});

test('stepPlayerPhysics3D handles gravity, ground landing, jumping, and wall collision', () => {
  const w = createMinecraft3DWorld(1);
  const surf = findSurfaceY(w.blocks, 6, 12);

  let player = {
    x: 6.5,
    y: surf + 3,
    z: 12.5,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: -Math.PI / 2,
    pitch: 0,
    onGround: false,
  };

  for (let i = 0; i < 60; i++) {
    player = stepPlayerPhysics3D(w.blocks, player, { forward: 0, strafe: 0, jump: false }, 1 / 60);
  }
  assert.equal(player.onGround, true);
  assert.ok(Math.abs(player.y - (surf + 1)) < 0.05);

  player = stepPlayerPhysics3D(w.blocks, player, { forward: 1, strafe: 0, jump: true }, 1 / 60);
  assert.equal(player.onGround, false);
  assert.ok(player.vy > 7);
  assert.ok(player.x > 6.5);

  setBlock(w.blocks, 8, surf + 1, 12, 3);
  setBlock(w.blocks, 8, surf + 2, 12, 3);
  player.y = surf + 1.01;
  player.vy = 0;
  player.onGround = true;
  player.x = 7.4;
  for (let i = 0; i < 40; i++) {
    player = stepPlayerPhysics3D(w.blocks, player, { forward: 1, strafe: 0, jump: false }, 1 / 60);
  }
  assert.ok(player.x <= 8.0);
});
