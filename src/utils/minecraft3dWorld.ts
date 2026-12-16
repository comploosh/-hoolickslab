export type TileType = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export const MC3D_SX = 24;
export const MC3D_SZ = 24;
export const MC3D_SY = 16;

export const BEACON_CRYSTAL_PROGRESS = 4;

export interface TileMeta {
  name: string;
  color: string;
  topColor?: string;
  hardness: number;
  points: number;
  emissive?: string;
}

export const TILE_INFO: Record<TileType, TileMeta> = {
  0: { name: 'אוויר', color: 'transparent', hardness: 0, points: 0 },
  1: { name: 'דשא', color: '#78350f', topColor: '#22c55e', hardness: 2, points: 8 },
  2: { name: 'אדמה', color: '#854d0e', hardness: 2, points: 6 },
  3: { name: 'אבן', color: '#64748b', hardness: 4, points: 12 },
  4: { name: 'עץ אלון', color: '#7c2d12', topColor: '#a16207', hardness: 3, points: 10 },
  5: { name: 'עלים', color: '#16a34a', hardness: 1, points: 5 },
  6: { name: 'עפרת פחם', color: '#334155', topColor: '#0f172a', hardness: 4, points: 18 },
  7: { name: 'יהלום חוליק', color: '#475569', topColor: '#22d3ee', hardness: 5, points: 35, emissive: '#0891b2' },
  8: { name: 'בלוק חוליק זוהר', color: '#f59e0b', topColor: '#fef08a', hardness: 2, points: 22, emissive: '#d97706' },
  9: { name: 'סלע אם (Bedrock)', color: '#0f172a', hardness: 9999, points: 0 },
  10: { name: 'קריסטל המגדלור', color: '#fde047', topColor: '#ffffff', hardness: 2, points: 120, emissive: '#f59e0b' },
};

export const HOTBAR_ITEMS: { tile: TileType; label: string; color: string }[] = [
  { tile: 0, label: 'מכוש (חציבה)', color: '#94a3b8' },
  { tile: 2, label: 'אדמה', color: '#854d0e' },
  { tile: 3, label: 'אבן', color: '#64748b' },
  { tile: 4, label: 'עץ', color: '#7c2d12' },
  { tile: 1, label: 'דשא', color: '#22c55e' },
  { tile: 8, label: 'בלוק זוהר', color: '#fbbf24' },
  { tile: 7, label: 'קוביות יהלום', color: '#22d3ee' },
];

export interface VoxelCoord {
  x: number;
  y: number;
  z: number;
}

export interface ExposedVoxel extends VoxelCoord {
  tile: Exclude<TileType, 0>;
}

export interface Minecraft3DWorldData {
  blocks: Uint8Array;
  spawn: VoxelCoord;
  beacon: VoxelCoord;
  stageTarget: number;
}

export interface VoxelRaycastHit {
  hit: true;
  block: VoxelCoord;
  placePos: VoxelCoord;
  normal: VoxelCoord;
  tile: Exclude<TileType, 0>;
  distance: number;
}

export interface PlayerState3D {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  onGround: boolean;
}

export interface PlayerMoveInput3D {
  forward: number; // +1 forward, -1 backward
  strafe: number; // +1 right, -1 left
  jump: boolean;
  speedMult?: number;
}

export const PLAYER_HALF_W = 0.28;
export const PLAYER_HEIGHT = 1.65;
export const PLAYER_EYE_HEIGHT = 1.42;

export function inWorldBounds(x: number, y: number, z: number): boolean {
  return x >= 0 && x < MC3D_SX && y >= 0 && y < MC3D_SY && z >= 0 && z < MC3D_SZ;
}

export function worldIndex(x: number, y: number, z: number): number {
  return (y * MC3D_SZ + z) * MC3D_SX + x;
}

export function getBlock(blocks: Uint8Array, x: number, y: number, z: number): TileType {
  if (!inWorldBounds(x, y, z)) return 0;
  return blocks[worldIndex(x, y, z)] as TileType;
}

export function setBlock(blocks: Uint8Array, x: number, y: number, z: number, tile: TileType): boolean {
  if (!inWorldBounds(x, y, z)) return false;
  blocks[worldIndex(x, y, z)] = tile;
  return true;
}

export function isSolidAt(blocks: Uint8Array, bx: number, by: number, bz: number): boolean {
  if (by < 0) return true;
  if (!inWorldBounds(bx, by, bz)) return false;
  return blocks[worldIndex(bx, by, bz)] !== 0;
}

export function findSurfaceY(blocks: Uint8Array, x: number, z: number): number {
  const cx = Math.max(0, Math.min(MC3D_SX - 1, Math.floor(x)));
  const cz = Math.max(0, Math.min(MC3D_SZ - 1, Math.floor(z)));
  for (let y = MC3D_SY - 1; y >= 0; y--) {
    if (getBlock(blocks, cx, y, cz) !== 0) {
      return y;
    }
  }
  return 0;
}

export function getLookDirection3D(yaw: number, pitch: number): VoxelCoord {
  const cp = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cp,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cp,
  };
}

export function createMinecraft3DWorld(stageLevel = 1): Minecraft3DWorldData {
  const lvl = Math.max(1, Math.floor(stageLevel));
  const blocks = new Uint8Array(MC3D_SX * MC3D_SY * MC3D_SZ);

  const spawnX = 5;
  const spawnZ = 12;

  const beaconX = lvl % 2 === 1 ? 18 : 17;
  const beaconZ = lvl % 2 === 1 ? 12 : lvl % 4 === 0 ? 7 : 17;

  const phaseOffset = (lvl - 1) * 0.75;

  for (let x = 0; x < MC3D_SX; x++) {
    for (let z = 0; z < MC3D_SZ; z++) {
      let surf = Math.round(
        5 +
          Math.sin(x * 0.34 + phaseOffset) * 1.4 +
          Math.cos(z * 0.31 - phaseOffset * 0.6) * 1.3 +
          Math.sin((x + z) * 0.22) * 0.8
      );

      // Keep spawn area gentle and accessible
      const distSpawn = Math.hypot(x - spawnX, z - spawnZ);
      if (distSpawn <= 2.6) {
        surf = 5;
      }

      // Elevate the Beacon Shrine hill slightly
      const distBeacon = Math.max(Math.abs(x - beaconX), Math.abs(z - beaconZ));
      if (distBeacon <= 2) {
        surf = 7;
      }

      surf = Math.max(3, Math.min(9, surf));

      for (let y = 0; y <= surf; y++) {
        if (y === 0) {
          setBlock(blocks, x, y, z, 9);
        } else if (y === surf) {
          setBlock(blocks, x, y, z, 1);
        } else if (y >= surf - 2) {
          setBlock(blocks, x, y, z, 2);
        } else {
          const hash = ((x * 37 + y * 53 + z * 19 + lvl * 29) % 101) / 101;
          if (y <= 2 && hash < 0.16) {
            setBlock(blocks, x, y, z, 7);
          } else if (hash < 0.22) {
            setBlock(blocks, x, y, z, 6);
          } else {
            setBlock(blocks, x, y, z, 3);
          }
        }
      }
    }
  }

  // Place scenic oak trees away from spawn & beacon shrine
  const treeSpots: [number, number][] = [
    [4, 5],
    [10, 4],
    [15, 5],
    [9, 18],
    [14, 19],
    [20, 6],
    [20, 18],
    [4, 19],
  ];

  for (const [tx, tz] of treeSpots) {
    if (Math.hypot(tx - spawnX, tz - spawnZ) < 4) continue;
    if (Math.hypot(tx - beaconX, tz - beaconZ) < 4.5) continue;
    const base = findSurfaceY(blocks, tx, tz);
    if (base <= 0 || base + 5 >= MC3D_SY) continue;

    setBlock(blocks, tx, base + 1, tz, 4);
    setBlock(blocks, tx, base + 2, tz, 4);
    setBlock(blocks, tx, base + 3, tz, 4);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx !== 0 || dz !== 0) {
          setBlock(blocks, tx + dx, base + 3, tz + dz, 5);
        }
        setBlock(blocks, tx + dx, base + 4, tz + dz, 5);
      }
    }
    setBlock(blocks, tx, base + 5, tz, 5);
  }

  // Build Golden Beacon Shrine on top of hill at (beaconX, 7, beaconZ)
  const shrineBaseY = findSurfaceY(blocks, beaconX, beaconZ);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      setBlock(blocks, beaconX + dx, shrineBaseY, beaconZ + dz, 8);
    }
  }
  const beaconY = shrineBaseY + 1;
  setBlock(blocks, beaconX, beaconY, beaconZ, 10);
  // Ensure open sky above beacon crystal
  for (let cy = beaconY + 1; cy < MC3D_SY; cy++) {
    setBlock(blocks, beaconX, cy, beaconZ, 0);
  }

  // Add a tiny stepping-stone ore outcrop near spawn so Stage 1 has immediate mining variety
  const spawnGround = findSurfaceY(blocks, spawnX, spawnZ);
  setBlock(blocks, spawnX + 3, spawnGround + 1, spawnZ - 2, 8);
  setBlock(blocks, spawnX + 3, spawnGround + 1, spawnZ + 2, 7);

  return {
    blocks,
    spawn: { x: spawnX, y: spawnGround + 1, z: spawnZ },
    beacon: { x: beaconX, y: beaconY, z: beaconZ },
    stageTarget: 8 + (lvl - 1) * 3,
  };
}

export function getExposedBlocks(blocks: Uint8Array): ExposedVoxel[] {
  const exposed: ExposedVoxel[] = [];
  for (let y = 0; y < MC3D_SY; y++) {
    for (let z = 0; z < MC3D_SZ; z++) {
      for (let x = 0; x < MC3D_SX; x++) {
        const tile = getBlock(blocks, x, y, z);
        if (tile === 0) continue;

        const isVisible =
          x === 0 ||
          x === MC3D_SX - 1 ||
          z === 0 ||
          z === MC3D_SZ - 1 ||
          y === MC3D_SY - 1 ||
          getBlock(blocks, x + 1, y, z) === 0 ||
          getBlock(blocks, x - 1, y, z) === 0 ||
          getBlock(blocks, x, y + 1, z) === 0 ||
          getBlock(blocks, x, y - 1, z) === 0 ||
          getBlock(blocks, x, y, z + 1) === 0 ||
          getBlock(blocks, x, y, z - 1) === 0;

        if (isVisible) {
          exposed.push({ x, y, z, tile: tile as Exclude<TileType, 0> });
        }
      }
    }
  }
  return exposed;
}

export function raycastVoxel(
  blocks: Uint8Array,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist = 8.0
): VoxelRaycastHit | null {
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return null;
  const ndx = dx / len;
  const ndy = dy / len;
  const ndz = dz / len;

  let ix = Math.floor(ox);
  let iy = Math.floor(oy);
  let iz = Math.floor(oz);

  const stepX = ndx > 0 ? 1 : ndx < 0 ? -1 : 0;
  const stepY = ndy > 0 ? 1 : ndy < 0 ? -1 : 0;
  const stepZ = ndz > 0 ? 1 : ndz < 0 ? -1 : 0;

  const tDeltaX = stepX !== 0 ? Math.abs(1 / ndx) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / ndy) : Infinity;
  const tDeltaZ = stepZ !== 0 ? Math.abs(1 / ndz) : Infinity;

  let tMaxX =
    stepX > 0
      ? (ix + 1 - ox) * tDeltaX
      : stepX < 0
        ? (ox - ix) * tDeltaX
        : Infinity;
  let tMaxY =
    stepY > 0
      ? (iy + 1 - oy) * tDeltaY
      : stepY < 0
        ? (oy - iy) * tDeltaY
        : Infinity;
  let tMaxZ =
    stepZ > 0
      ? (iz + 1 - oz) * tDeltaZ
      : stepZ < 0
        ? (oz - iz) * tDeltaZ
        : Infinity;

  let normal: VoxelCoord = { x: 0, y: 1, z: 0 };
  let dist = 0;

  for (let iter = 0; iter < 64; iter++) {
    if (inWorldBounds(ix, iy, iz)) {
      const tile = getBlock(blocks, ix, iy, iz);
      if (tile !== 0) {
        return {
          hit: true,
          block: { x: ix, y: iy, z: iz },
          placePos: { x: ix + normal.x, y: iy + normal.y, z: iz + normal.z },
          normal,
          tile: tile as Exclude<TileType, 0>,
          distance: dist,
        };
      }
    }

    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      dist = tMaxX;
      if (dist > maxDist) break;
      ix += stepX;
      tMaxX += tDeltaX;
      normal = { x: -stepX, y: 0, z: 0 };
    } else if (tMaxY < tMaxZ) {
      dist = tMaxY;
      if (dist > maxDist) break;
      iy += stepY;
      tMaxY += tDeltaY;
      normal = { x: 0, y: -stepY, z: 0 };
    } else {
      dist = tMaxZ;
      if (dist > maxDist) break;
      iz += stepZ;
      tMaxZ += tDeltaZ;
      normal = { x: 0, y: 0, z: -stepZ };
    }
  }

  return null;
}

function overlapsSolid(blocks: Uint8Array, px: number, py: number, pz: number): boolean {
  const minBx = Math.floor(px - PLAYER_HALF_W);
  const maxBx = Math.floor(px + PLAYER_HALF_W - 1e-4);
  const minBy = Math.floor(py + 1e-4);
  const maxBy = Math.floor(py + PLAYER_HEIGHT - 1e-4);
  const minBz = Math.floor(pz - PLAYER_HALF_W);
  const maxBz = Math.floor(pz + PLAYER_HALF_W - 1e-4);

  for (let bx = minBx; bx <= maxBx; bx++) {
    for (let by = minBy; by <= maxBy; by++) {
      for (let bz = minBz; bz <= maxBz; bz++) {
        if (isSolidAt(blocks, bx, by, bz)) {
          return true;
        }
      }
    }
  }
  return false;
}

export function stepPlayerPhysics3D(
  blocks: Uint8Array,
  state: PlayerState3D,
  input: PlayerMoveInput3D,
  dtSec: number
): PlayerState3D {
  const dt = Math.min(0.05, Math.max(0.001, dtSec));
  const moveSpeed = 5.4 * (input.speedMult ?? 1);

  const fwdX = -Math.sin(state.yaw);
  const fwdZ = -Math.cos(state.yaw);
  const rightX = Math.cos(state.yaw);
  const rightZ = -Math.sin(state.yaw);

  let wishX = fwdX * input.forward + rightX * input.strafe;
  let wishZ = fwdZ * input.forward + rightZ * input.strafe;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1e-4) {
    wishX = (wishX / wishLen) * moveSpeed;
    wishZ = (wishZ / wishLen) * moveSpeed;
  }

  const next: PlayerState3D = { ...state };
  next.vx = wishLen > 1e-4 ? wishX : next.vx * Math.max(0, 1 - dt * 12);
  next.vz = wishLen > 1e-4 ? wishZ : next.vz * Math.max(0, 1 - dt * 12);

  if (input.jump && next.onGround) {
    next.vy = 8.4;
    next.onGround = false;
  }

  // Gravity
  next.vy = Math.max(-24, next.vy - 22 * dt);

  // Move X & resolve
  const candX = Math.max(PLAYER_HALF_W + 0.05, Math.min(MC3D_SX - PLAYER_HALF_W - 0.05, next.x + next.vx * dt));
  if (!overlapsSolid(blocks, candX, next.y, next.z)) {
    next.x = candX;
  } else {
    next.vx = 0;
  }

  // Move Z & resolve
  const candZ = Math.max(PLAYER_HALF_W + 0.05, Math.min(MC3D_SZ - PLAYER_HALF_W - 0.05, next.z + next.vz * dt));
  if (!overlapsSolid(blocks, next.x, next.y, candZ)) {
    next.z = candZ;
  } else {
    next.vz = 0;
  }

  // Move Y & resolve
  const candY = next.y + next.vy * dt;
  if (!overlapsSolid(blocks, next.x, candY, next.z)) {
    next.y = candY;
    next.onGround = false;
  } else {
    if (next.vy <= 0) {
      // Snap cleanly to top of ground block
      next.y = Math.floor(next.y) + 0.001;
      while (overlapsSolid(blocks, next.x, next.y, next.z) && next.y < MC3D_SY + 2) {
        next.y = Math.floor(next.y) + 1.001;
      }
      next.onGround = true;
    }
    next.vy = 0;
  }

  if (next.y < 1) {
    next.y = 1.01;
    next.vy = 0;
    next.onGround = true;
  }

  return next;
}

export function blockOverlapsPlayer(
  bx: number,
  by: number,
  bz: number,
  px: number,
  py: number,
  pz: number
): boolean {
  const minX = px - PLAYER_HALF_W;
  const maxX = px + PLAYER_HALF_W;
  const minY = py;
  const maxY = py + PLAYER_HEIGHT;
  const minZ = pz - PLAYER_HALF_W;
  const maxZ = pz + PLAYER_HALF_W;
  return (
    bx + 1 > minX &&
    bx < maxX &&
    by + 1 > minY &&
    by < maxY &&
    bz + 1 > minZ &&
    bz < maxZ
  );
}
