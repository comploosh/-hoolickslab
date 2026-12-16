import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMinecraft3DWorld,
  findSurfaceY,
  getBlock,
  getExposedBlocks,
  getLookDirection3D,
  MC3D_SX,
  MC3D_SY,
  MC3D_SZ,
  raycastVoxel,
  setBlock,
  stepPlayerPhysics3D,
} from './minecraft3dWorld';

test('createMinecraft3DWorld spawns valid terrain, golden beacon crystal, and scaling stage target', () => {
  const w1 = createMinecraft3DWorld(1);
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
});

test('getExposedBlocks skips completely occluded interior blocks', () => {
  const w = createMinecraft3DWorld(1);
  const exposed = getExposedBlocks(w.blocks);

  assert.ok(exposed.length > 400);
  assert.ok(exposed.length < w.blocks.length);

  // Bedrock/Stone interior cell at (12, 1, 12) should be completely occluded
  const hasInterior = exposed.some((b) => b.x === 12 && b.y === 1 && b.z === 12);
  assert.equal(hasInterior, false);
});

test('raycastVoxel finds hit block, surface tile, and adjacent placePos normal', () => {
  const blocks = new Uint8Array(MC3D_SX * MC3D_SY * MC3D_SZ);
  setBlock(blocks, 10, 4, 10, 3);

  // Cast straight down from above (10.5, 8.5, 10.5)
  const hitDown = raycastVoxel(blocks, 10.5, 8.5, 10.5, 0, -1, 0, 10);
  assert.ok(hitDown);
  assert.deepEqual(hitDown.block, { x: 10, y: 4, z: 10 });
  assert.deepEqual(hitDown.normal, { x: 0, y: 1, z: 0 });
  assert.deepEqual(hitDown.placePos, { x: 10, y: 5, z: 10 });
  assert.equal(hitDown.tile, 3);

  // Cast from -X looking +X using getLookDirection3D(-Math.PI/2, 0)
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

  // Fall down until grounded
  for (let i = 0; i < 60; i++) {
    player = stepPlayerPhysics3D(w.blocks, player, { forward: 0, strafe: 0, jump: false }, 1 / 60);
  }
  assert.equal(player.onGround, true);
  assert.ok(Math.abs(player.y - (surf + 1)) < 0.05);

  // Jump upwards
  player = stepPlayerPhysics3D(w.blocks, player, { forward: 1, strafe: 0, jump: true }, 1 / 60);
  assert.equal(player.onGround, false);
  assert.ok(player.vy > 7);
  assert.ok(player.x > 6.5);

  // Wall collision stops X advance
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
