import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { HolikDef } from '../types/holik';
import { playTone } from '../utils/audio';
import { aggregateGameBuffs } from '../utils/holikEconomy';
import {
  blockOverlapsPlayer,
  canCraftRecipe,
  CRAFT_RECIPES,
  type CraftRecipeId,
  craftRecipe,
  createMinecraft3DWorld,
  createStarterGearState,
  evaluateSwordSwing,
  findSurfaceY,
  type GearAndInventoryState,
  getBlock,
  getBlockResourceDrops,
  getExposedBlocks,
  HOTBAR_ITEMS,
  inWorldBounds,
  MC3D_SX,
  MC3D_SY,
  MC3D_SZ,
  type Minecraft3DWorldData,
  PICKAXE_SPECS,
  type PickaxeTierId,
  PLAYER_EYE_HEIGHT,
  type PlayerState3D,
  raycastVoxel,
  RESOURCE_META,
  type ResourceId,
  setBlock,
  type StageQuest,
  stepPlayerPhysics3D,
  SWORD_SPECS,
  type SwordTierId,
  TILE_INFO,
  type TileType,
} from '../utils/minecraft3dWorld';

interface MinecraftHolikGameProps {
  activeHolik: HolikDef;
  onEarnStageKlonks: (clearedLevel: number) => void;
  onScoreChange?: (score: number, level: number) => void;
  onRunFinished?: (score: number, level: number) => void;
}

type MobKind = 'villager' | 'creeper' | 'ranger' | 'boss';

interface Mob3D {
  id: number;
  kind: MobKind;
  name: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  dirAngle: number;
  hp: number;
  maxHp: number;
  flashTimer: number;
  attackCooldown: number;
  telegraphTimer: number;
  koTimer: number;
  mesh: THREE.Group;
}

interface EnemyOrb {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  mesh: THREE.Mesh;
}

interface BreakParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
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
  accessory: 'none',
  effect: 'pixel_glitch',
  abilities: [],
};

const RANGER_HOLIK: HolikDef = {
  id: 'mc_ranger',
  index: 0,
  name: 'צלף אובסידיאן',
  description: '',
  tier: 'epic',
  isStarter: false,
  price: 0,
  baseColor: '#7c3aed',
  accentColor: '#312e81',
  glowColor: '#c4b5fd',
  accessory: 'wizard_hat',
  effect: 'aurora_pulse',
  abilities: [],
};

const BOSS_HOLIK: HolikDef = {
  id: 'mc_boss',
  index: 0,
  name: 'מלך הקריפרים',
  description: '',
  tier: 'legendary',
  isStarter: false,
  price: 0,
  baseColor: '#dc2626',
  accentColor: '#18181b',
  glowColor: '#fbbf24',
  accessory: 'crown',
  effect: 'solar_flare',
  abilities: [],
};

function seededNoise(x: number, y: number, salt: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function createGrassTopTexture(): THREE.CanvasTexture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = seededNoise(x, y, 701);
      ctx.fillStyle = r > 0.68 ? '#4ade80' : r > 0.25 ? '#22c55e' : '#16a34a';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.strokeStyle = 'rgba(20, 83, 45, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

function createWoodRingTexture(): THREE.CanvasTexture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#92400e';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(2, 2, 12, 12);
  ctx.fillStyle = '#b45309';
  ctx.fillRect(4, 4, 8, 8);
  ctx.fillStyle = '#fde68a';
  ctx.fillRect(6, 6, 4, 4);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

function createVoxelTexture(tile: Exclude<TileType, 0>): THREE.CanvasTexture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const meta = TILE_INFO[tile];

  ctx.fillStyle = meta.color;
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = seededNoise(x, y, tile * 13);
      if (tile === 1) {
        if (y < 4) {
          ctx.fillStyle = r > 0.5 ? '#22c55e' : r > 0.2 ? '#16a34a' : '#4ade80';
          ctx.fillRect(x, y, 1, 1);
        } else if (y === 4 && (x + Math.floor(r * 3)) % 2 === 0) {
          ctx.fillStyle = '#15803d';
          ctx.fillRect(x, y, 1, 1);
        } else {
          ctx.fillStyle = r > 0.65 ? '#92400e' : r < 0.25 ? '#713f12' : '#78350f';
          ctx.fillRect(x, y, 1, 1);
        }
      } else if (tile === 2) {
        ctx.fillStyle = r > 0.72 ? '#a16207' : r < 0.22 ? '#713f12' : '#854d0e';
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 3) {
        ctx.fillStyle = r > 0.7 ? '#94a3b8' : r < 0.28 ? '#475569' : '#64748b';
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 4) {
        const stripe = x % 3 === 0;
        ctx.fillStyle = stripe ? '#9a3412' : r > 0.6 ? '#7c2d12' : '#451a03';
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 5) {
        ctx.fillStyle = r > 0.7 ? '#22c55e' : r < 0.28 ? '#14532d' : '#16a34a';
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 6) {
        const isCoal = (x + y) % 5 === 0 || (x * 3 + y * 7) % 11 === 0;
        ctx.fillStyle = isCoal ? '#0f172a' : r > 0.5 ? '#475569' : '#334155';
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 7) {
        const isGem = (x + y * 2) % 7 === 0 || ((x === 5 || x === 10) && (y === 5 || y === 10));
        ctx.fillStyle = isGem ? '#22d3ee' : r > 0.5 ? '#64748b' : '#475569';
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 8) {
        const border = x === 0 || y === 0 || x === 15 || y === 15;
        const inner = x >= 5 && x <= 10 && y >= 5 && y <= 10;
        ctx.fillStyle = border ? '#b45309' : inner ? '#fef08a' : '#f59e0b';
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 9) {
        ctx.fillStyle = r > 0.65 ? '#334155' : r < 0.35 ? '#020617' : '#0f172a';
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 10) {
        const core = x >= 4 && x <= 11 && y >= 4 && y <= 11;
        ctx.fillStyle = core ? '#ffffff' : r > 0.5 ? '#fef08a' : '#fbbf24';
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 11) {
        const isEmerald =
          (x >= 4 && x <= 6 && y >= 4 && y <= 7) ||
          (x >= 9 && x <= 12 && y >= 8 && y <= 11) ||
          (x + y * 3) % 9 === 0;
        ctx.fillStyle = isEmerald ? '#34d399' : r > 0.55 ? '#334155' : '#1e293b';
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 12) {
        const isRuby =
          (x >= 5 && x <= 10 && y >= 5 && y <= 10 && (x + y) % 2 === 0) ||
          (x * 2 + y * 3) % 7 === 0;
        ctx.fillStyle = isRuby ? '#fb7185' : r > 0.5 ? '#881337' : '#4c0519';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, size - 1, size - 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildHolik3DMesh(
  holik: HolikDef,
  options: {
    isPlayer?: boolean;
    isCreeper?: boolean;
    isBoss?: boolean;
    heldMode?: 'pickaxe' | 'sword' | 'block';
    pickaxeTier?: PickaxeTierId;
    swordTier?: SwordTierId;
    hasShield?: boolean;
    hasCrown?: boolean;
  } = {}
): { group: THREE.Group; armGroup?: THREE.Group; bodyMesh: THREE.Mesh } {
  const group = new THREE.Group();
  const scale = options.isBoss ? 1.82 : 1;

  // Contact shadow disc
  const shadowGeo = new THREE.CircleGeometry(0.42 * scale, 16);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: options.isBoss ? 0x7f1d1d : 0x020617,
    transparent: true,
    opacity: options.isBoss ? 0.52 : 0.34,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.02;
  group.add(shadow);

  // Boss glowing menace ring on ground
  if (options.isBoss) {
    const bossAura = new THREE.Mesh(
      new THREE.TorusGeometry(0.82, 0.05, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e })
    );
    bossAura.rotation.x = Math.PI / 2;
    bossAura.position.y = 0.04;
    group.add(bossAura);
  }

  // Core rounded Holik body
  const bodyGeo = new THREE.SphereGeometry(0.38 * scale, 18, 14);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(holik.baseColor || '#f59e0b'),
    roughness: options.isBoss ? 0.3 : 0.42,
    metalness: options.isBoss ? 0.28 : 0.08,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.position.y = 0.44 * scale;
  bodyMesh.castShadow = true;
  group.add(bodyMesh);

  // Accent waist band
  const bandGeo = new THREE.TorusGeometry(0.34 * scale, 0.045 * scale, 8, 20);
  bandGeo.rotateX(Math.PI / 2);
  const bandMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(holik.accentColor || '#d97706'),
    roughness: 0.45,
  });
  const band = new THREE.Mesh(bandGeo, bandMat);
  band.position.y = 0.36 * scale;
  group.add(band);

  // Boss spiked shoulder pauldrons
  if (options.isBoss) {
    const spikeMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      metalness: 0.65,
      roughness: 0.25,
    });
    const leftSpike = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.45, 6), spikeMat);
    leftSpike.position.set(-0.62, 1.05, 0);
    leftSpike.rotation.z = 0.65;
    const rightSpike = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.45, 6), spikeMat);
    rightSpike.position.set(0.62, 1.05, 0);
    rightSpike.rotation.z = -0.65;
    group.add(leftSpike, rightSpike);
  }

  // Expressive eyes facing -Z
  if (options.isCreeper || options.isBoss) {
    const eyeColor = options.isBoss ? 0xfacc15 : 0x020617;
    const darkMat = new THREE.MeshStandardMaterial({
      color: eyeColor,
      emissive: options.isBoss ? 0xea580c : 0x000000,
      emissiveIntensity: options.isBoss ? 0.8 : 0,
      roughness: 0.5,
    });
    const eyeGeo = new THREE.BoxGeometry(0.09 * scale, 0.09 * scale, 0.04 * scale);
    const leftEye = new THREE.Mesh(eyeGeo, darkMat);
    leftEye.position.set(-0.12 * scale, 0.5 * scale, -0.35 * scale);
    const rightEye = new THREE.Mesh(eyeGeo, darkMat);
    rightEye.position.set(0.12 * scale, 0.5 * scale, -0.35 * scale);
    const mouth = new THREE.Mesh(
      new THREE.BoxGeometry(0.18 * scale, 0.1 * scale, 0.04 * scale),
      new THREE.MeshStandardMaterial({ color: 0x020617, roughness: 0.9 })
    );
    mouth.position.set(0, 0.34 * scale, -0.36 * scale);
    group.add(leftEye, rightEye, mouth);
  } else {
    const scleraGeo = new THREE.SphereGeometry(0.085, 10, 10);
    const scleraMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
    const pupilGeo = new THREE.SphereGeometry(0.048, 8, 8);
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x090d1b, roughness: 0.1 });

    const leftEye = new THREE.Mesh(scleraGeo, scleraMat);
    leftEye.position.set(-0.13, 0.5, -0.33);
    const rightEye = new THREE.Mesh(scleraGeo, scleraMat);
    rightEye.position.set(0.13, 0.5, -0.33);

    const leftPupil = new THREE.Mesh(pupilGeo, pupilMat);
    leftPupil.position.set(-0.13, 0.5, -0.39);
    const rightPupil = new THREE.Mesh(pupilGeo, pupilMat);
    rightPupil.position.set(0.13, 0.5, -0.39);

    group.add(leftEye, rightEye, leftPupil, rightPupil);
  }

  // Distinct Holik Accessory Geometry + Crafted Power Crown
  const acc = holik.accessory;
  if (acc === 'crown' || acc === 'angel_halo' || options.hasCrown) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.24 * scale, 0.045 * scale, 8, 18),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: options.hasCrown ? 0x10b981 : acc === 'angel_halo' ? 0xf59e0b : 0x78350f,
        emissiveIntensity: options.hasCrown ? 0.55 : acc === 'angel_halo' ? 0.65 : 0.2,
        roughness: 0.25,
        metalness: 0.7,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = (acc === 'angel_halo' ? 0.96 : 0.86) * scale;
    group.add(ring);
  } else if (acc === 'wizard_hat') {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.26, 0.42, 12),
      new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.5 })
    );
    cone.position.y = 0.96;
    group.add(cone);
  } else if (acc === 'leaf_sprout') {
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.2, 6),
      new THREE.MeshStandardMaterial({ color: 0x16a34a })
    );
    stem.position.y = 0.88;
    const leaf = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.05, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x4ade80 })
    );
    leaf.position.set(0.08, 0.97, 0);
    leaf.rotation.z = 0.25;
    group.add(stem, leaf);
  } else if (acc === 'pirate_eyepatch') {
    const patch = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.14, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.6 })
    );
    patch.position.set(-0.13, 0.5, -0.37);
    group.add(patch);
  } else if (acc === 'sunglasses' || acc === 'cyber_visor' || acc === 'goggles') {
    const glasses = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.11, 0.08),
      new THREE.MeshStandardMaterial({
        color: acc === 'cyber_visor' ? 0x22d3ee : acc === 'goggles' ? 0xf59e0b : 0x0f172a,
        emissive: acc === 'cyber_visor' ? 0x0891b2 : 0x000000,
        roughness: 0.2,
      })
    );
    glasses.position.set(0, 0.5, -0.38);
    group.add(glasses);
  } else if (acc === 'headphones') {
    const cupGeo = new THREE.BoxGeometry(0.08, 0.18, 0.16);
    const cupMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 });
    const lCup = new THREE.Mesh(cupGeo, cupMat);
    lCup.position.set(-0.4, 0.48, 0);
    const rCup = new THREE.Mesh(cupGeo, cupMat);
    rCup.position.set(0.4, 0.48, 0);
    group.add(lCup, rCup);
  } else if (acc !== 'none') {
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(holik.glowColor || '#fde047'),
        emissive: new THREE.Color(holik.accentColor || '#f59e0b'),
        emissiveIntensity: 0.35,
      })
    );
    gem.position.y = 0.88;
    group.add(gem);
  }

  let armGroup: THREE.Group | undefined;
  if (options.isPlayer) {
    armGroup = new THREE.Group();
    armGroup.position.set(0.45, 0.42, -0.15);

    if (options.heldMode === 'sword') {
      const swordSpec = SWORD_SPECS[options.swordTier ?? 'none'];
      const hilt = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.22, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 })
      );
      hilt.position.set(0, 0.04, -0.05);
      hilt.rotation.x = -0.35;

      const guard = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.055, 0.07),
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.7, roughness: 0.25 })
      );
      guard.position.set(0, 0.16, -0.11);
      guard.rotation.x = -0.35;

      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.075, 0.62, 0.03),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(swordSpec.bladeColor),
          emissive: new THREE.Color(swordSpec.glowColor),
          emissiveIntensity: options.swordTier === 'diamond_sword' ? 0.45 : 0.15,
          metalness: 0.68,
          roughness: 0.18,
        })
      );
      blade.position.set(0, 0.46, -0.22);
      blade.rotation.x = -0.35;

      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(0.05, 0.14, 4),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(swordSpec.bladeColor),
          metalness: 0.7,
          roughness: 0.2,
        })
      );
      tip.position.set(0, 0.79, -0.34);
      tip.rotation.x = -0.35;

      armGroup.add(hilt, guard, blade, tip);
    } else if (options.heldMode === 'block') {
      const miniBlock = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.22, 0.22),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55 })
      );
      miniBlock.position.set(0, 0.14, -0.18);
      armGroup.add(miniBlock);
    } else {
      const pickSpec = PICKAXE_SPECS[options.pickaxeTier ?? 'wood_pick'];
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.42, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.7 })
      );
      handle.position.set(0, 0.12, -0.1);
      handle.rotation.x = -0.6;

      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.09, 0.36),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(pickSpec.color),
          metalness: 0.58,
          roughness: 0.25,
        })
      );
      head.position.set(0, 0.3, -0.22);
      head.rotation.x = -0.3;

      armGroup.add(handle, head);
    }

    group.add(armGroup);

    // Crafted Shield on left side
    if (options.hasShield) {
      const shield = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.44, 0.36),
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0284c7,
          emissiveIntensity: 0.25,
          metalness: 0.6,
          roughness: 0.25,
        })
      );
      shield.position.set(-0.46, 0.44, -0.12);
      shield.rotation.y = 0.25;
      group.add(shield);
    }
  }

  return { group, armGroup, bodyMesh };
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) std.map.dispose();
        m.dispose();
      }
    }
  });
}

export const MinecraftHolikGame: React.FC<MinecraftHolikGameProps> = ({
  activeHolik,
  onEarnStageKlonks,
  onScoreChange,
  onRunFinished,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [selectedSlot, setSelectedSlot] = useState(0);
  const [actionMode, setActionMode] = useState<'auto' | 'mine' | 'build'>('auto');
  const [viewMode, setViewMode] = useState<'third' | 'first'>('third');
  const [isCraftOpen, setIsCraftOpen] = useState(false);

  const [score, setScore] = useState(0);
  const [level, setLevel] = useState(1);
  const [hearts, setHearts] = useState(5);
  const [maxHearts, setMaxHearts] = useState(5);
  const [gearState, setGearState] = useState<GearAndInventoryState>(() =>
    createStarterGearState(5)
  );
  const [quest, setQuest] = useState<StageQuest>(() => createMinecraft3DWorld(1).quest);
  const [bossHud, setBossHud] = useState<{ name: string; hp: number; maxHp: number } | null>(null);

  const [statusMsg, setStatusMsg] = useState<string>(
    'אספו עצים ואבן! לחצו [C] לשולחן יצירה והילחמו עם [F]'
  );
  const [isGameOver, setIsGameOver] = useState(false);
  const [targetLabel, setTargetLabel] = useState<string>('כוונו לקובייה');
  const [rendererLost, setRendererLost] = useState(false);

  const activeHolikRef = useRef(activeHolik);
  const selectedSlotRef = useRef(selectedSlot);
  const actionModeRef = useRef(actionMode);
  const viewModeRef = useRef(viewMode);
  const onEarnStageKlonksRef = useRef(onEarnStageKlonks);
  const onScoreChangeRef = useRef(onScoreChange);
  const onRunFinishedRef = useRef(onRunFinished);

  const scoreRef = useRef(0);
  const levelRef = useRef(1);
  const gearRef = useRef<GearAndInventoryState>(createStarterGearState(5));
  const questRef = useRef<StageQuest>(createMinecraft3DWorld(1).quest);
  const blockDamageMapRef = useRef<Map<string, number>>(new Map());
  const isGameOverRef = useRef(false);

  const worldRef = useRef<Minecraft3DWorldData>(createMinecraft3DWorld(1));
  const playerRef = useRef<PlayerState3D>({
    x: worldRef.current.spawn.x + 0.5,
    y: worldRef.current.spawn.y + 0.02,
    z: worldRef.current.spawn.z + 0.5,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: -Math.PI / 2,
    pitch: -0.22,
    onGround: false,
  });

  const keysRef = useRef<Record<string, boolean>>({});
  const virtualInputRef = useRef({
    forward: 0,
    strafe: 0,
    jump: false,
    turn: 0,
  });

  const rebuildMeshFnRef = useRef<(() => void) | null>(null);
  const spawnMobsFnRef = useRef<((stageLvl: number) => void) | null>(null);
  const rebuildPlayerMeshFnRef = useRef<(() => void) | null>(null);
  const swordSwingFnRef = useRef<(() => void) | null>(null);
  const armSwingRef = useRef(0);
  const hitstopTimerRef = useRef(0);

  useEffect(() => {
    activeHolikRef.current = activeHolik;
    rebuildPlayerMeshFnRef.current?.();
  }, [activeHolik]);

  useEffect(() => {
    selectedSlotRef.current = selectedSlot;
    rebuildPlayerMeshFnRef.current?.();
  }, [selectedSlot]);

  useEffect(() => {
    actionModeRef.current = actionMode;
  }, [actionMode]);

  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  useEffect(() => {
    onEarnStageKlonksRef.current = onEarnStageKlonks;
  }, [onEarnStageKlonks]);

  useEffect(() => {
    onScoreChangeRef.current = onScoreChange;
  }, [onScoreChange]);

  useEffect(() => {
    onRunFinishedRef.current = onRunFinished;
  }, [onRunFinished]);

  const advanceNextStage = useCallback(
    (reasonTitle: string) => {
      const clearedLevel = levelRef.current;
      const nextLvl = clearedLevel + 1;
      levelRef.current = nextLvl;
      setLevel(nextLvl);

      scoreRef.current += 140 + clearedLevel * 30;
      setScore(scoreRef.current);

      const nextHearts = Math.min(gearRef.current.maxHearts, gearRef.current.hearts + 1);
      gearRef.current = { ...gearRef.current, hearts: nextHearts };
      setGearState(gearRef.current);
      setHearts(nextHearts);
      setMaxHearts(gearRef.current.maxHearts);

      onEarnStageKlonksRef.current(clearedLevel);
      onScoreChangeRef.current?.(scoreRef.current, nextLvl);
      playTone(960, 0.22, 'triangle', 0.08);

      const w = createMinecraft3DWorld(nextLvl);
      worldRef.current = w;
      questRef.current = w.quest;
      setQuest(w.quest);
      blockDamageMapRef.current.clear();

      playerRef.current = {
        x: w.spawn.x + 0.5,
        y: w.spawn.y + 0.02,
        z: w.spawn.z + 0.5,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: -Math.PI / 2,
        pitch: -0.22,
        onGround: false,
      };

      setStatusMsg(
        `🎉 ${reasonTitle}! שלב ${nextLvl} נפתח: ${w.quest.title}`
      );
      rebuildMeshFnRef.current?.();
      spawnMobsFnRef.current?.(nextLvl);
      rebuildPlayerMeshFnRef.current?.();
    },
    []
  );

  const resetWorld = useCallback((keepProgress = false) => {
    const buffs = aggregateGameBuffs(activeHolikRef.current, 'minecraft');
    const nextLevel = keepProgress ? levelRef.current : 1;
    const w = createMinecraft3DWorld(nextLevel);
    worldRef.current = w;
    questRef.current = w.quest;
    setQuest(w.quest);
    blockDamageMapRef.current.clear();

    playerRef.current = {
      x: w.spawn.x + 0.5,
      y: w.spawn.y + 0.02,
      z: w.spawn.z + 0.5,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: -Math.PI / 2,
      pitch: -0.22,
      onGround: false,
    };

    if (!keepProgress) {
      const baseHearts = 5 + buffs.extraLives;
      scoreRef.current = 0;
      levelRef.current = 1;
      gearRef.current = createStarterGearState(baseHearts);
      setScore(0);
      setLevel(1);
      setGearState(gearRef.current);
      setHearts(baseHearts);
      setMaxHearts(baseHearts);
      setIsGameOver(false);
      setIsCraftOpen(false);
      isGameOverRef.current = false;
    }

    setStatusMsg(
      keepProgress
        ? `שלב ${nextLevel}: ${w.quest.title}`
        : `התחלה חדשה! ${w.quest.title} — לחצו [C] לשולחן יצירה`
    );

    rebuildMeshFnRef.current?.();
    spawnMobsFnRef.current?.(nextLevel);
    rebuildPlayerMeshFnRef.current?.();
    playTone(540, 0.1, 'triangle', 0.06);
  }, []);

  const handleCraft = useCallback(
    (recipeId: CraftRecipeId) => {
      if (isGameOverRef.current) return;
      const result = craftRecipe(gearRef.current, recipeId);
      if (!result.ok || !result.recipe) {
        setStatusMsg(result.reason ?? 'חסרים משאבים ליצירה!');
        playTone(180, 0.08, 'sawtooth', 0.04);
        return;
      }

      gearRef.current = result.state;
      setGearState(result.state);
      setHearts(result.state.hearts);
      setMaxHearts(result.state.maxHearts);

      scoreRef.current += 40 + (recipeId === 'klonk_relic' ? 300 : 0);
      setScore(scoreRef.current);
      onScoreChangeRef.current?.(scoreRef.current, levelRef.current);

      if (result.recipe.category === 'weapon') {
        setSelectedSlot(1); // Auto-equip sword!
      }
      rebuildPlayerMeshFnRef.current?.();
      playTone(820, 0.15, 'triangle', 0.07);
      setStatusMsg(`⚒️ הכנתם ${result.recipe.name}!`);

      // Check Craft Quest progress
      const q = questRef.current;
      if (
        q.kind === 'craft_item' &&
        q.targetRecipeIds &&
        q.targetRecipeIds.includes(recipeId)
      ) {
        const nextProgress = Math.min(q.requiredCount, q.progress + 1);
        questRef.current = { ...q, progress: nextProgress };
        setQuest(questRef.current);
        if (nextProgress >= q.requiredCount) {
          setIsCraftOpen(false);
          advanceNextStage(`הושלמה משימת היצירה: ${q.title}`);
        }
      }
    },
    [advanceNextStage]
  );

  // Main Three.js WebGL 3D Engine Setup
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialW = Math.max(320, container.clientWidth || 720);
    const initialH = Math.max(320, container.clientHeight || 480);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setRendererLost(true);
      return;
    }

    const gl = renderer.getContext();
    let isSoftwareGl = false;
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const unmasked = dbg
        ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
        : String(gl.getParameter(gl.RENDERER) || '');
      isSoftwareGl = /SwiftShader|llvmpipe|Software|Mesa/i.test(unmasked);
    }

    const gl2 =
      isSoftwareGl && typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
        ? gl
        : null;

    function afterDraw(cb: FrameRequestCallback) {
      if (disposed) return;
      if (!isSoftwareGl) {
        animId = requestAnimationFrame(cb);
        return;
      }
      const sync = gl2?.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl2?.flush();
      const t0 = performance.now();
      const wait = () => {
        if (disposed) return;
        const done =
          !sync ||
          gl2!.clientWaitSync(sync, 0, 0) !== gl2!.TIMEOUT_EXPIRED ||
          performance.now() - t0 > 80;
        if (!done) {
          setTimeout(wait, 4);
          return;
        }
        if (sync) gl2!.deleteSync(sync);
        animId = requestAnimationFrame(cb);
      };
      setTimeout(wait, 0);
    }

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initialW, initialH, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftwareGl;
    if (!isSoftwareGl) {
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    const canvas = renderer.domElement;
    canvas.dataset.testid = 'minecraft-game-canvas';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.tabIndex = 0;
    container.innerHTML = '';
    container.appendChild(canvas);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setRendererLost(true);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#7dd3fc');
    scene.fog = new THREE.Fog('#bae6fd', 26, 70);

    let pmremGen: THREE.PMREMGenerator | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    if (!isSoftwareGl) {
      pmremGen = new THREE.PMREMGenerator(renderer);
      envTarget = pmremGen.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;
    }

    const camera = new THREE.PerspectiveCamera(62, initialW / initialH, 0.1, 120);
    camera.rotation.order = 'YXZ';

    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x3f6212, 0.95);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.55);
    sunLight.position.set(28, 34, 22);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 2;
      sunLight.shadow.camera.far = 85;
      sunLight.shadow.camera.left = -22;
      sunLight.shadow.camera.right = 22;
      sunLight.shadow.camera.top = 22;
      sunLight.shadow.camera.bottom = -22;
      sunLight.shadow.bias = -0.0005;
    }
    scene.add(sunLight);
    scene.add(new THREE.AmbientLight(0xffffff, 0.22));

    const seaGeo = new THREE.PlaneGeometry(140, 140);
    seaGeo.rotateX(-Math.PI / 2);
    const seaMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.28,
      metalness: 0.12,
      transparent: true,
      opacity: 0.88,
    });
    const seaMesh = new THREE.Mesh(seaGeo, seaMat);
    seaMesh.position.set(MC3D_SX / 2, 0.72, MC3D_SZ / 2);
    scene.add(seaMesh);

    const seabedMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.95 })
    );
    seabedMesh.position.set(MC3D_SX / 2, 0.05, MC3D_SZ / 2);
    scene.add(seabedMesh);

    const cloudGroup = new THREE.Group();
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.82,
    });
    const cloudData: { mesh: THREE.Mesh; speed: number }[] = [];
    for (let i = 0; i < 8; i++) {
      const cw = 3.2 + (i % 3) * 1.6;
      const cd = 2.0 + (i % 2) * 1.1;
      const cm = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.65, cd), cloudMat);
      cm.position.set((i * 7) % 34 - 5, 19.5 + (i % 3) * 1.5, ((i * 11) % 32) - 4);
      cloudGroup.add(cm);
      cloudData.push({ mesh: cm, speed: 0.45 + (i % 3) * 0.25 });
    }
    scene.add(cloudGroup);

    // Voxel Textures & Materials (1..12)
    const blockGeo = new THREE.BoxGeometry(1, 1, 1);
    const tileMaterials = new Map<
      Exclude<TileType, 0>,
      THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[]
    >();
    const allDisposableMats: THREE.MeshStandardMaterial[] = [];
    const instancedByTile = new Map<Exclude<TileType, 0>, THREE.InstancedMesh>();
    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    const grassTopMat = new THREE.MeshStandardMaterial({
      map: createGrassTopTexture(),
      roughness: 0.82,
      metalness: 0.02,
    });
    const dirtBottomMat = new THREE.MeshStandardMaterial({
      map: createVoxelTexture(2),
      roughness: 0.86,
      metalness: 0.02,
    });
    const woodRingMat = new THREE.MeshStandardMaterial({
      map: createWoodRingTexture(),
      roughness: 0.78,
      metalness: 0.02,
    });
    allDisposableMats.push(grassTopMat, dirtBottomMat, woodRingMat);

    const tileTypes: Exclude<TileType, 0>[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    for (const t of tileTypes) {
      const tex = createVoxelTexture(t);
      const meta = TILE_INFO[t];
      const sideMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: t === 7 || t === 10 || t === 11 || t === 12 ? 0.25 : 0.78,
        metalness: t === 7 || t === 10 || t === 11 || t === 12 ? 0.3 : 0.04,
        emissive: meta.emissive ? new THREE.Color(meta.emissive) : new THREE.Color(0x000000),
        emissiveIntensity: t === 10 ? 0.55 : meta.emissive ? 0.28 : 0,
      });
      allDisposableMats.push(sideMat);

      if (t === 1) {
        tileMaterials.set(t, [sideMat, sideMat, grassTopMat, dirtBottomMat, sideMat, sideMat]);
      } else if (t === 4) {
        tileMaterials.set(t, [sideMat, sideMat, woodRingMat, woodRingMat, sideMat, sideMat]);
      } else {
        tileMaterials.set(t, sideMat);
      }
    }

    // Golden Sky Beacon Beam
    const beaconBeamGroup = new THREE.Group();
    const beamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.3, 22, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beamMesh.position.y = 11.5;
    const beaconRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.06, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    beaconRing.position.y = 1.4;
    beaconRing.rotation.x = Math.PI / 2;
    beaconBeamGroup.add(beamMesh, beaconRing);
    scene.add(beaconBeamGroup);

    // Target Highlight Wireframe Box + Partial Mining Crack Cube
    const highlightEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03));
    const highlightMat = new THREE.LineBasicMaterial({ color: 0xfef08a });
    const highlightBox = new THREE.LineSegments(highlightEdges, highlightMat);
    highlightBox.visible = false;
    scene.add(highlightBox);

    const crackMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    const crackBox = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.02, 1.02), crackMat);
    crackBox.visible = false;
    scene.add(crackBox);

    // Golden Sword Slash Crescent Arc VFX
    const slashGeo = new THREE.TorusGeometry(1.45, 0.09, 6, 18, Math.PI * 0.85);
    const slashMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const slashArc = new THREE.Mesh(slashGeo, slashMat);
    slashArc.rotation.x = Math.PI / 2;
    slashArc.visible = false;
    scene.add(slashArc);
    let slashVfxTimer = 0;

    // Player Holik 3D Composite Group
    const getCurrentHeldMode = (): 'pickaxe' | 'sword' | 'block' => {
      const slot = HOTBAR_ITEMS[selectedSlotRef.current];
      if (!slot) return 'pickaxe';
      return slot.kind;
    };

    let playerBuilt = buildHolik3DMesh(activeHolikRef.current, {
      isPlayer: true,
      heldMode: getCurrentHeldMode(),
      pickaxeTier: gearRef.current.pickaxeTier,
      swordTier: gearRef.current.swordTier,
      hasShield: gearRef.current.hasShield,
      hasCrown: gearRef.current.hasCrown,
    });
    let playerMesh = playerBuilt.group;
    scene.add(playerMesh);

    const rebuildPlayerVisual = () => {
      const prevPos = playerMesh.position.clone();
      const prevRotY = playerMesh.rotation.y;
      scene.remove(playerMesh);
      disposeObject3D(playerMesh);
      playerBuilt = buildHolik3DMesh(activeHolikRef.current, {
        isPlayer: true,
        heldMode: getCurrentHeldMode(),
        pickaxeTier: gearRef.current.pickaxeTier,
        swordTier: gearRef.current.swordTier,
        hasShield: gearRef.current.hasShield,
        hasCrown: gearRef.current.hasCrown,
      });
      playerMesh = playerBuilt.group;
      playerMesh.position.copy(prevPos);
      playerMesh.rotation.y = prevRotY;
      scene.add(playerMesh);
    };
    rebuildPlayerMeshFnRef.current = rebuildPlayerVisual;

    // Pooled Break Debris Particles
    const POOL_COUNT = 36;
    const particleGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    const particleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
    const particleInstanced = new THREE.InstancedMesh(particleGeo, particleMat, POOL_COUNT);
    particleInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(particleInstanced);

    const particlePool: BreakParticle[] = Array.from({ length: POOL_COUNT }, () => ({
      active: false,
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.5,
      color: new THREE.Color('#fbbf24'),
    }));

    const spawnBreakBurst = (bx: number, by: number, bz: number, hexColor: string, count = 12) => {
      let spawned = 0;
      for (let i = 0; i < POOL_COUNT && spawned < count; i++) {
        const pt = particlePool[i];
        if (!pt.active) {
          pt.active = true;
          pt.x = bx + 0.5 + (Math.random() - 0.5) * 0.4;
          pt.y = by + 0.5 + (Math.random() - 0.5) * 0.4;
          pt.z = bz + 0.5 + (Math.random() - 0.5) * 0.4;
          pt.vx = (Math.random() - 0.5) * 5.2;
          pt.vy = 2.2 + Math.random() * 3.8;
          pt.vz = (Math.random() - 0.5) * 5.2;
          pt.life = 0;
          pt.maxLife = 0.45 + Math.random() * 0.25;
          pt.color.set(hexColor);
          spawned++;
        }
      }
    };

    const rebuildWorldMeshes = () => {
      for (const im of instancedByTile.values()) {
        worldGroup.remove(im);
        im.dispose();
      }
      instancedByTile.clear();

      const exposed = getExposedBlocks(worldRef.current.blocks);
      const buckets = new Map<Exclude<TileType, 0>, typeof exposed>();
      for (const b of exposed) {
        let arr = buckets.get(b.tile);
        if (!arr) {
          arr = [];
          buckets.set(b.tile, arr);
        }
        arr.push(b);
      }

      const dummy = new THREE.Object3D();
      for (const [tile, list] of buckets) {
        const mat = tileMaterials.get(tile);
        if (!mat || list.length === 0) continue;
        const im = new THREE.InstancedMesh(blockGeo, mat, list.length);
        im.castShadow = !isSoftwareGl && tile !== 9;
        im.receiveShadow = !isSoftwareGl;
        for (let i = 0; i < list.length; i++) {
          const v = list[i];
          dummy.position.set(v.x + 0.5, v.y + 0.5, v.z + 0.5);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          im.setMatrixAt(i, dummy.matrix);
        }
        im.instanceMatrix.needsUpdate = true;
        worldGroup.add(im);
        instancedByTile.set(tile, im);
      }

      const b = worldRef.current.beacon;
      const crystalAlive = getBlock(worldRef.current.blocks, b.x, b.y, b.z) === 10;
      beaconBeamGroup.visible = crystalAlive;
      beaconBeamGroup.position.set(b.x + 0.5, b.y + 0.5, b.z + 0.5);
    };
    rebuildMeshFnRef.current = rebuildWorldMeshes;

    // 3D Mobs (Villager, Creeper, Ranger, and Stage Boss) + Enemy Orbs
    const mobsGroup = new THREE.Group();
    scene.add(mobsGroup);
    let mobs: Mob3D[] = [];
    const orbs: EnemyOrb[] = [];
    const orbGeo = new THREE.SphereGeometry(0.18, 8, 8);
    const orbMat = new THREE.MeshBasicMaterial({ color: 0xc084fc });

    const syncBossHud = () => {
      const aliveBoss = mobs.find((m) => m.kind === 'boss' && m.koTimer <= 0 && m.hp > 0);
      if (aliveBoss) {
        setBossHud({ name: aliveBoss.name, hp: aliveBoss.hp, maxHp: aliveBoss.maxHp });
      } else {
        setBossHud(null);
      }
    };

    const spawnMobs = (stageLvl: number) => {
      for (const m of mobs) {
        mobsGroup.remove(m.mesh);
        disposeObject3D(m.mesh);
      }
      mobs = [];
      for (const o of orbs) {
        scene.remove(o.mesh);
      }
      orbs.length = 0;

      const blocks = worldRef.current.blocks;
      const currentQuest = worldRef.current.quest;
      const rosterCount = Math.min(6, 4 + Math.floor(stageLvl / 2));

      for (let i = 0; i < rosterCount; i++) {
        const kind: MobKind =
          i === 0 ? 'villager' : i % 2 === 1 ? 'creeper' : 'ranger';
        const sx = 6 + ((i * 4) % (MC3D_SX - 9));
        const sz = i % 2 === 0 ? 7 + (i % 4) * 3 : 16 - (i % 4) * 2;
        const sy = findSurfaceY(blocks, sx, sz) + 1;

        const holikDef =
          kind === 'villager'
            ? VILLAGER_HOLIK
            : kind === 'ranger'
              ? RANGER_HOLIK
              : CREEPER_HOLIK;
        const built = buildHolik3DMesh(holikDef, { isCreeper: kind === 'creeper' });
        built.group.position.set(sx + 0.5, sy, sz + 0.5);
        mobsGroup.add(built.group);

        const maxHp =
          kind === 'villager'
            ? 4
            : kind === 'ranger'
              ? 4 + Math.floor(stageLvl / 2)
              : 5 + Math.floor(stageLvl / 2);

        mobs.push({
          id: i + 1,
          kind,
          name: holikDef.name,
          x: sx + 0.5,
          y: sy,
          z: sz + 0.5,
          vx: 0,
          vz: 0,
          dirAngle: (i * 1.4) % (Math.PI * 2),
          hp: maxHp,
          maxHp,
          flashTimer: 0,
          attackCooldown: 1.5 + i * 0.4,
          telegraphTimer: 0,
          koTimer: 0,
          mesh: built.group,
        });
      }

      // Spawn Stage Boss (always present near the Shrine / closer on boss stages)
      const bs = worldRef.current.bossSpawn;
      const bossName = currentQuest.bossName || 'מלך הקריפרים';
      const bossMaxHp = currentQuest.bossMaxHp || 16 + stageLvl * 3;
      const bossDef: HolikDef = { ...BOSS_HOLIK, name: bossName };
      const builtBoss = buildHolik3DMesh(bossDef, { isBoss: true });
      const bx = currentQuest.kind === 'defeat_boss' ? Math.max(9, bs.x - 4) : bs.x;
      const bz = bs.z;
      const by = findSurfaceY(blocks, bx, bz) + 1;
      builtBoss.group.position.set(bx + 0.5, by, bz + 0.5);
      mobsGroup.add(builtBoss.group);

      mobs.push({
        id: 999,
        kind: 'boss',
        name: bossName,
        x: bx + 0.5,
        y: by,
        z: bz + 0.5,
        vx: 0,
        vz: 0,
        dirAngle: Math.PI / 2,
        hp: bossMaxHp,
        maxHp: bossMaxHp,
        flashTimer: 0,
        attackCooldown: 2.2,
        telegraphTimer: 0,
        koTimer: 0,
        mesh: builtBoss.group,
      });

      syncBossHud();
    };
    spawnMobsFnRef.current = spawnMobs;

    // Build initial world + mobs
    const initialBuffs = aggregateGameBuffs(activeHolikRef.current, 'minecraft');
    const starterHearts = 5 + initialBuffs.extraLives;
    gearRef.current = createStarterGearState(starterHearts);
    setGearState(gearRef.current);
    setHearts(starterHearts);
    setMaxHearts(starterHearts);
    setQuest(worldRef.current.quest);
    rebuildWorldMeshes();
    spawnMobs(levelRef.current);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const damageMob = (mob: Mob3D, dmg: number, kx: number, kz: number) => {
      if (mob.koTimer > 0) return;
      mob.hp -= dmg;
      mob.flashTimer = 0.24;
      mob.vx = kx * 5.2;
      mob.vz = kz * 5.2;
      spawnBreakBurst(
        mob.x - 0.5,
        mob.y + 0.3,
        mob.z - 0.5,
        mob.kind === 'boss' ? '#fbbf24' : mob.kind === 'ranger' ? '#c084fc' : '#4ade80',
        mob.kind === 'boss' ? 18 : 10
      );

      if (mob.hp <= 0) {
        mob.hp = 0;
        mob.koTimer = 0.32;
        const pts = mob.kind === 'boss' ? 240 : 55;
        scoreRef.current += pts;
        setScore(scoreRef.current);
        onScoreChangeRef.current?.(scoreRef.current, levelRef.current);

        // Enemy resource drops!
        const inv = { ...gearRef.current.inventory };
        if (mob.kind !== 'villager') {
          inv.core = (inv.core ?? 0) + 1;
        }
        if (mob.kind === 'boss') {
          inv.diamond = (inv.diamond ?? 0) + 2;
          inv.glow = (inv.glow ?? 0) + 2;
          inv.core = (inv.core ?? 0) + 1;
        }
        gearRef.current = { ...gearRef.current, inventory: inv };
        setGearState(gearRef.current);

        playTone(mob.kind === 'boss' ? 920 : 720, 0.16, 'triangle', 0.07);
        setStatusMsg(
          mob.kind === 'boss'
            ? `👑 הבסת את הבוס ${mob.name}! (+240 נק׳, +2 יהלום, +2 ליבת מפלצת)`
            : `⚔️ הבסת ${mob.name}! (+${pts} נק׳, +1 ליבת מפלצת)`
        );

        const q = questRef.current;
        if (mob.kind === 'boss' && q.kind === 'defeat_boss') {
          const nextProg = Math.min(q.requiredCount, q.progress + 1);
          questRef.current = { ...q, progress: nextProg };
          setQuest(questRef.current);
          if (nextProg >= q.requiredCount) {
            setTimeout(() => {
              if (!disposed && !isGameOverRef.current) {
                advanceNextStage(`נוצח הבוס ${mob.name}`);
              }
            }, 350);
          }
        }
      } else {
        playTone(mob.kind === 'boss' ? 320 : 480, 0.07, 'square', 0.05);
        setStatusMsg(`⚔️ פגעת ב${mob.name}: -${dmg} ❤️ (נותרו ${mob.hp}/${mob.maxHp})`);
      }
      syncBossHud();
    };

    const performSwordSwing = () => {
      if (isGameOverRef.current) return;
      armSwingRef.current = 1;
      slashVfxTimer = 0.2;
      const p = playerRef.current;
      const spec = SWORD_SPECS[gearRef.current.swordTier];
      const dmg = spec.damage + (gearRef.current.hasCrown ? 2 : 0);

      slashArc.visible = true;
      slashArc.position.set(
        p.x - Math.sin(p.yaw) * 1.15,
        p.y + 0.62,
        p.z - Math.cos(p.yaw) * 1.15
      );
      slashArc.rotation.y = p.yaw;
      slashMat.color.set(spec.bladeColor);
      slashMat.opacity = 0.92;

      let hitAny = false;
      for (const mob of mobs) {
        if (mob.kind === 'villager' || mob.koTimer > 0) continue;
        const res = evaluateSwordSwing(
          p.x,
          p.y,
          p.z,
          p.yaw,
          mob.x,
          mob.y,
          mob.z,
          spec.reach + (mob.kind === 'boss' ? 0.6 : 0),
          dmg,
          spec.knockback
        );
        if (res.hit) {
          damageMob(mob, res.damage, res.knockbackX, res.knockbackZ);
          hitAny = true;
        }
      }

      if (hitAny) {
        hitstopTimerRef.current = 0.04;
      } else {
        playTone(260, 0.06, 'triangle', 0.03);
      }
    };
    swordSwingFnRef.current = performSwordSwing;

    const threeRaycaster = new THREE.Raycaster();
    const getRayHitFromNdc = (ndcX: number, ndcY: number) => {
      threeRaycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
      const o = threeRaycaster.ray.origin;
      const d = threeRaycaster.ray.direction;
      const hit = raycastVoxel(worldRef.current.blocks, o.x, o.y, o.z, d.x, d.y, d.z, 26);
      if (!hit) return null;
      const reachDist = Math.hypot(
        hit.block.x + 0.5 - playerRef.current.x,
        hit.block.y + 0.5 - (playerRef.current.y + 1.0),
        hit.block.z + 0.5 - playerRef.current.z
      );
      return reachDist <= 9.5 ? hit : null;
    };

    const performVoxelAction = (ndcX: number, ndcY: number, forceRightPlace = false) => {
      if (isGameOverRef.current) return;
      const activeSlot = HOTBAR_ITEMS[selectedSlotRef.current];

      // Sword Slot equipped -> melee slash!
      if (!forceRightPlace && activeSlot?.kind === 'sword' && actionModeRef.current !== 'build') {
        performSwordSwing();
        return;
      }

      armSwingRef.current = 1;

      // Also check clicking directly on a hostile mob
      if (!forceRightPlace && actionModeRef.current !== 'build') {
        threeRaycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
        const ray = threeRaycaster.ray;
        for (const mob of mobs) {
          if (mob.kind === 'villager' || mob.koTimer > 0) continue;
          const mobCenter = new THREE.Vector3(mob.x, mob.y + (mob.kind === 'boss' ? 0.85 : 0.45), mob.z);
          const distToPlayer = mobCenter.distanceTo(
            new THREE.Vector3(playerRef.current.x, playerRef.current.y + 0.8, playerRef.current.z)
          );
          const hitRadiusSq = mob.kind === 'boss' ? 1.4 : 0.72;
          if (distToPlayer < 4.6 && ray.distanceSqToPoint(mobCenter) < hitRadiusSq) {
            const spec = SWORD_SPECS[gearRef.current.swordTier];
            const dmg = spec.damage + (gearRef.current.hasCrown ? 2 : 0);
            const dx = mob.x - playerRef.current.x;
            const dz = mob.z - playerRef.current.z;
            const len = Math.hypot(dx, dz) || 1;
            damageMob(mob, dmg, (dx / len) * spec.knockback, (dz / len) * spec.knockback);
            return;
          }
        }
      }

      const hit = getRayHitFromNdc(ndcX, ndcY);
      if (!hit) return;

      const slotTile = activeSlot?.tile ?? 0;
      const shouldBuild =
        actionModeRef.current === 'build'
          ? true
          : actionModeRef.current === 'mine'
            ? false
            : forceRightPlace
              ? slotTile !== 0
              : slotTile !== 0;

      if (!shouldBuild || (forceRightPlace && slotTile === 0)) {
        if (hit.tile === 9) {
          setStatusMsg('סלע אם (Bedrock) בלתי שביר!');
          playTone(140, 0.08, 'sawtooth', 0.04);
          return;
        }

        const meta = TILE_INFO[hit.tile];
        const pickPower = PICKAXE_SPECS[gearRef.current.pickaxeTier].power;
        const blockKey = `${hit.block.x},${hit.block.y},${hit.block.z}`;
        const accumulatedDmg = (blockDamageMapRef.current.get(blockKey) ?? 0) + pickPower;

        if (accumulatedDmg < meta.hardness) {
          blockDamageMapRef.current.set(blockKey, accumulatedDmg);
          spawnBreakBurst(hit.block.x, hit.block.y, hit.block.z, meta.topColor || meta.color, 5);
          setStatusMsg(
            `⛏️ חוצבים ${meta.name}: ${accumulatedDmg}/${meta.hardness} (מכוש חזק יותר מהיר פי כמה!)`
          );
          playTone(300, 0.04, 'square', 0.03);
          return;
        }

        blockDamageMapRef.current.delete(blockKey);
        setBlock(worldRef.current.blocks, hit.block.x, hit.block.y, hit.block.z, 0);
        rebuildWorldMeshes();
        spawnBreakBurst(
          hit.block.x,
          hit.block.y,
          hit.block.z,
          meta.topColor || meta.color,
          hit.tile === 10 || hit.tile === 11 || hit.tile === 12 ? 22 : 12
        );

        const buffs = aggregateGameBuffs(activeHolikRef.current, 'minecraft');
        const gained = Math.round(meta.points * buffs.scoreMult);
        scoreRef.current += gained;
        setScore(scoreRef.current);
        onScoreChangeRef.current?.(scoreRef.current, levelRef.current);

        // Award Mining Resources to Inventory!
        const drops = getBlockResourceDrops(hit.tile);
        const dropEntries = Object.entries(drops) as [ResourceId, number][];
        if (dropEntries.length > 0) {
          const nextInv = { ...gearRef.current.inventory };
          for (const [resId, qty] of dropEntries) {
            nextInv[resId] = (nextInv[resId] ?? 0) + qty;
          }
          gearRef.current = { ...gearRef.current, inventory: nextInv };
          setGearState(gearRef.current);
        }

        const dropSummary = dropEntries
          .map(([resId, qty]) => `+${qty} ${RESOURCE_META[resId].name}`)
          .join(', ');

        if (hit.tile === 10) {
          setStatusMsg(`🌟 אספתם את קריסטל המגדלור! +${gained} נק׳ (${dropSummary})`);
          playTone(880, 0.16, 'triangle', 0.08);
        } else if (dropSummary) {
          setStatusMsg(`⛏️ נכרה ${meta.name}! ${dropSummary} (+${gained} נק׳)`);
          playTone(hit.tile === 11 || hit.tile === 12 ? 820 : 520, 0.08, 'triangle', 0.05);
        } else {
          setStatusMsg(`נכרה ${meta.name} (+${gained} נק׳)`);
          playTone(400, 0.06, 'triangle', 0.04);
        }

        // Check Rare Resource Quest Progress
        const q = questRef.current;
        if (q.kind === 'find_rare' && q.targetResourceId) {
          const collectedTarget = drops[q.targetResourceId] ?? 0;
          if (collectedTarget > 0) {
            const nextProg = Math.min(q.requiredCount, q.progress + collectedTarget);
            questRef.current = { ...q, progress: nextProg };
            setQuest(questRef.current);
            if (nextProg >= q.requiredCount) {
              advanceNextStage(`נמצאו ${q.requiredCount} יחידות ${q.targetLabel}`);
            }
          }
        }
      } else {
        const placeTile: TileType = slotTile === 0 ? 3 : slotTile;
        const pp = hit.placePos;
        if (!inWorldBounds(pp.x, pp.y, pp.z)) return;
        if (getBlock(worldRef.current.blocks, pp.x, pp.y, pp.z) !== 0) return;
        if (
          blockOverlapsPlayer(
            pp.x,
            pp.y,
            pp.z,
            playerRef.current.x,
            playerRef.current.y,
            playerRef.current.z
          )
        ) {
          setStatusMsg('אי אפשר לבנות בתוך הדמות עצמה!');
          return;
        }
        setBlock(worldRef.current.blocks, pp.x, pp.y, pp.z, placeTile);
        rebuildWorldMeshes();
        scoreRef.current += 4;
        setScore(scoreRef.current);
        onScoreChangeRef.current?.(scoreRef.current, levelRef.current);
        setStatusMsg(`הונח ${TILE_INFO[placeTile].name}!`);
        playTone(340, 0.06, 'sine', 0.05);
      }
    };

    // Pointer Orbit / Drag vs Click Raycast (dragThreshold = 6px)
    let pointerDownPos: { x: number; y: number; button: number } | null = null;
    let lastDragPos: { x: number; y: number } | null = null;
    let lastNdc = { x: 0, y: 0 };
    let isDragging = false;

    const updateNdcFromClient = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      lastNdc = {
        x: ((clientX - rect.left) / rect.width) * 2 - 1,
        y: -((clientY - rect.top) / rect.height) * 2 + 1,
      };
    };

    const onPointerDown = (e: PointerEvent) => {
      canvas.focus();
      updateNdcFromClient(e.clientX, e.clientY);
      pointerDownPos = { x: e.clientX, y: e.clientY, button: e.button };
      lastDragPos = { x: e.clientX, y: e.clientY };
      isDragging = false;
    };

    const onPointerMove = (e: PointerEvent) => {
      updateNdcFromClient(e.clientX, e.clientY);
      if (!pointerDownPos || !lastDragPos) return;
      const totalMoved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (totalMoved >= 6) {
        isDragging = true;
      }
      if (isDragging) {
        const dx = e.clientX - lastDragPos.x;
        const dy = e.clientY - lastDragPos.y;
        playerRef.current.yaw -= dx * 0.0075;
        playerRef.current.pitch = Math.max(
          -1.25,
          Math.min(0.85, playerRef.current.pitch - dy * 0.0065)
        );
      }
      lastDragPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      updateNdcFromClient(e.clientX, e.clientY);
      if (pointerDownPos && !isDragging) {
        const useNdc = viewModeRef.current === 'first' ? { x: 0, y: 0 } : lastNdc;
        performVoxelAction(useNdc.x, useNdc.y, e.button === 2);
      }
      pointerDownPos = null;
      lastDragPos = null;
      isDragging = false;
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('contextmenu', onContextMenu);

    const handleResize = () => {
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(300, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    ro?.observe(container);

    let animId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let damageCooldown = 0;
    let elapsed = 0;
    let hoverCheckAccum = 0;
    const pDummy = new THREE.Object3D();

    const applyPlayerHit = (dmg: number, msg: string) => {
      if (damageCooldown > 0 || isGameOverRef.current) return;
      damageCooldown = 1.05;
      const nextHearts = Math.max(0, gearRef.current.hearts - dmg);
      gearRef.current = { ...gearRef.current, hearts: nextHearts };
      setGearState(gearRef.current);
      setHearts(nextHearts);
      playerRef.current.vy = 4.8;
      setStatusMsg(msg);
      playTone(170, 0.16, 'sawtooth', 0.07);
      if (nextHearts <= 0) {
        isGameOverRef.current = true;
        setIsGameOver(true);
        onRunFinishedRef.current?.(scoreRef.current, levelRef.current);
      }
    };

    const tick = (now: number) => {
      if (disposed) return;
      const rawDt = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      if (hitstopTimerRef.current > 0) {
        hitstopTimerRef.current = Math.max(0, hitstopTimerRef.current - rawDt);
        renderer.render(scene, camera);
        afterDraw(tick);
        return;
      }

      const dtSec = rawDt;
      elapsed += dtSec;
      if (damageCooldown > 0) damageCooldown = Math.max(0, damageCooldown - dtSec);

      // Update slash arc fade
      if (slashVfxTimer > 0) {
        slashVfxTimer = Math.max(0, slashVfxTimer - dtSec);
        slashMat.opacity = (slashVfxTimer / 0.2) * 0.9;
        slashArc.scale.setScalar(1 + (0.2 - slashVfxTimer) * 2.2);
        if (slashVfxTimer <= 0) {
          slashArc.visible = false;
        }
      }

      // Smooth cloud drift
      for (const c of cloudData) {
        c.mesh.position.x += c.speed * dtSec;
        if (c.mesh.position.x > 34) c.mesh.position.x = -10;
      }

      if (beaconBeamGroup.visible) {
        beaconRing.rotation.z = elapsed * 1.9;
        beaconRing.position.y = 1.25 + Math.sin(elapsed * 3) * 0.16;
      }

      // Player Movement & 3D Collision
      if (!isGameOverRef.current) {
        const keys = keysRef.current;
        const vIn = virtualInputRef.current;

        const fwdKey = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
        const strafeKey = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
        const turnKey = (keys['KeyQ'] ? 1 : 0) - (keys['KeyE'] ? 1 : 0) + vIn.turn;
        if (turnKey !== 0) {
          playerRef.current.yaw += turnKey * 2.1 * dtSec;
        }

        const buffs = aggregateGameBuffs(activeHolikRef.current, 'minecraft');
        const crownMult = gearRef.current.hasCrown ? 1.25 : 1;
        playerRef.current = stepPlayerPhysics3D(
          worldRef.current.blocks,
          playerRef.current,
          {
            forward: Math.max(-1, Math.min(1, fwdKey + vIn.forward)),
            strafe: Math.max(-1, Math.min(1, strafeKey + vIn.strafe)),
            jump: Boolean(keys['Space'] || vIn.jump),
            speedMult: buffs.speedMult * crownMult,
          },
          dtSec
        );
      }

      const p = playerRef.current;
      playerMesh.position.set(p.x, p.y, p.z);
      playerMesh.rotation.y = p.yaw;
      playerMesh.visible = viewModeRef.current === 'third';

      const horizSpeed = Math.hypot(p.vx, p.vz);
      if (horizSpeed > 0.4 && p.onGround) {
        playerBuilt.bodyMesh.position.y = 0.44 + Math.abs(Math.sin(elapsed * 12)) * 0.06;
      } else {
        playerBuilt.bodyMesh.position.y = 0.44;
      }
      if (playerBuilt.armGroup) {
        if (armSwingRef.current > 0) {
          armSwingRef.current = Math.max(0, armSwingRef.current - dtSec * 5.6);
          playerBuilt.armGroup.rotation.x = -Math.sin(armSwingRef.current * Math.PI) * 1.45;
          playerBuilt.armGroup.rotation.y = Math.sin(armSwingRef.current * Math.PI) * 0.65;
        } else {
          playerBuilt.armGroup.rotation.x = 0;
          playerBuilt.armGroup.rotation.y = 0;
        }
      }

      // Position Camera
      const eyeX = p.x;
      const eyeY = p.y + PLAYER_EYE_HEIGHT;
      const eyeZ = p.z;
      camera.rotation.set(p.pitch, p.yaw, 0);

      if (viewModeRef.current === 'first') {
        camera.position.set(eyeX, eyeY, eyeZ);
      } else {
        const camBack = 5.6;
        const cp = Math.cos(p.pitch);
        const dirX = -Math.sin(p.yaw) * cp;
        const dirY = Math.sin(p.pitch);
        const dirZ = -Math.cos(p.yaw) * cp;

        let camX = eyeX - dirX * camBack;
        let camY = Math.max(1.8, eyeY + 1.05 - dirY * camBack);
        let camZ = eyeZ - dirZ * camBack;

        const groundUnderCam = findSurfaceY(worldRef.current.blocks, camX, camZ) + 1.45;
        if (camY < groundUnderCam && camX >= 0 && camX < MC3D_SX && camZ >= 0 && camZ < MC3D_SZ) {
          camY = groundUnderCam;
        }
        camera.position.set(camX, camY, camZ);
        camera.lookAt(eyeX + dirX * 3.5, eyeY + dirY * 2.5, eyeZ + dirZ * 3.5);
      }

      // Update 3D Mobs (Villager, Creeper Chaser, Ranger Shooter, and Boss)
      for (let mi = mobs.length - 1; mi >= 0; mi--) {
        const mob = mobs[mi];
        if (mob.koTimer > 0) {
          mob.koTimer = Math.max(0, mob.koTimer - dtSec);
          const ratio = mob.koTimer / 0.32;
          mob.mesh.scale.setScalar(Math.max(0.05, ratio));
          mob.mesh.rotation.z = (1 - ratio) * 1.4;
          if (mob.koTimer <= 0) {
            mobsGroup.remove(mob.mesh);
            disposeObject3D(mob.mesh);
            mobs.splice(mi, 1);
            syncBossHud();
          }
          continue;
        }

        // Apply decaying knockback velocity
        if (Math.hypot(mob.vx, mob.vz) > 0.05) {
          const kCandX = Math.max(1.2, Math.min(MC3D_SX - 1.2, mob.x + mob.vx * dtSec));
          const kCandZ = Math.max(1.2, Math.min(MC3D_SZ - 1.2, mob.z + mob.vz * dtSec));
          const kGround = findSurfaceY(worldRef.current.blocks, kCandX, kCandZ) + 1;
          if (Math.abs(kGround - mob.y) <= 1.8) {
            mob.x = kCandX;
            mob.z = kCandZ;
            mob.y = kGround;
          }
          mob.vx *= Math.max(0, 1 - dtSec * 8);
          mob.vz *= Math.max(0, 1 - dtSec * 8);
        }

        if (mob.flashTimer > 0) {
          mob.flashTimer = Math.max(0, mob.flashTimer - dtSec);
          mob.mesh.scale.setScalar(1.14);
        } else if (mob.telegraphTimer > 0) {
          mob.mesh.scale.setScalar(1 + Math.sin(elapsed * 28) * 0.12);
        } else {
          mob.mesh.scale.setScalar(1);
        }

        const dxP = p.x - mob.x;
        const dzP = p.z - mob.z;
        const distP = Math.hypot(dxP, dzP);
        if (mob.attackCooldown > 0) mob.attackCooldown = Math.max(0, mob.attackCooldown - dtSec);

        if (mob.kind === 'ranger') {
          if (distP < 11) {
            mob.dirAngle = Math.atan2(-dxP, -dzP);
            // Fire telegraphed orb when in sight range
            if (mob.telegraphTimer > 0) {
              mob.telegraphTimer = Math.max(0, mob.telegraphTimer - dtSec);
              if (mob.telegraphTimer <= 0 && !isGameOverRef.current) {
                const len = Math.hypot(dxP, dzP) || 1;
                const orbMesh = new THREE.Mesh(orbGeo, orbMat);
                orbMesh.position.set(mob.x, mob.y + 0.6, mob.z);
                scene.add(orbMesh);
                orbs.push({
                  x: mob.x,
                  y: mob.y + 0.6,
                  z: mob.z,
                  vx: (dxP / len) * 6.5,
                  vy: ((p.y + 0.7 - (mob.y + 0.6)) / len) * 4.5,
                  vz: (dzP / len) * 6.5,
                  life: 2.2,
                  mesh: orbMesh,
                });
                mob.attackCooldown = 2.6;
              }
            } else if (mob.attackCooldown <= 0 && distP > 2.2 && !isGameOverRef.current) {
              mob.telegraphTimer = 0.45;
            }
          } else if (Math.random() < 0.015) {
            mob.dirAngle += (Math.random() - 0.5) * 1.4;
          }

          // Keep mid range (~5.5m)
          const spd = distP < 4.5 ? -1.1 : distP < 10 ? 0.65 : 0.9;
          const nx = Math.max(1.2, Math.min(MC3D_SX - 1.2, mob.x - Math.sin(mob.dirAngle) * spd * dtSec));
          const nz = Math.max(1.2, Math.min(MC3D_SZ - 1.2, mob.z - Math.cos(mob.dirAngle) * spd * dtSec));
          const nextGround = findSurfaceY(worldRef.current.blocks, nx, nz) + 1;
          if (Math.abs(nextGround - mob.y) <= 1.5) {
            mob.x = nx;
            mob.z = nz;
            mob.y = nextGround;
          }
        } else {
          // Creeper, Boss, and Villager
          if ((mob.kind === 'creeper' || mob.kind === 'boss') && distP < (mob.kind === 'boss' ? 11 : 7) && distP > 0.4) {
            mob.dirAngle = Math.atan2(-dxP, -dzP);
          } else if (Math.random() < 0.015) {
            mob.dirAngle += (Math.random() - 0.5) * 1.4;
          }

          let spd = mob.kind === 'boss' ? 1.85 : mob.kind === 'creeper' ? 1.55 : 0.9;
          if (mob.kind === 'boss' && distP < 9 && mob.attackCooldown <= 0 && mob.telegraphTimer <= 0) {
            mob.telegraphTimer = 0.55;
            mob.attackCooldown = 3.2;
          }
          if (mob.telegraphTimer > 0) {
            mob.telegraphTimer = Math.max(0, mob.telegraphTimer - dtSec);
            spd = 0.3;
            if (mob.telegraphTimer <= 0 && mob.kind === 'boss') {
              // Boss dash lunge + shockwave burst
              const len = distP || 1;
              mob.vx = (dxP / len) * 6.8;
              mob.vz = (dzP / len) * 6.8;
              spawnBreakBurst(mob.x - 0.5, mob.y, mob.z - 0.5, '#f43f5e', 12);
              if (distP < 2.2) {
                applyPlayerHit(1, `💥 הבוס ${mob.name} הלם בך (-1 ❤️)! התחמקו ותקפו עם החרב [F]`);
              }
            }
          }

          const nx = Math.max(1.2, Math.min(MC3D_SX - 1.2, mob.x - Math.sin(mob.dirAngle) * spd * dtSec));
          const nz = Math.max(1.2, Math.min(MC3D_SZ - 1.2, mob.z - Math.cos(mob.dirAngle) * spd * dtSec));
          const nextGround = findSurfaceY(worldRef.current.blocks, nx, nz) + 1;
          if (Math.abs(nextGround - mob.y) <= (mob.kind === 'boss' ? 2.0 : 1.5)) {
            mob.x = nx;
            mob.z = nz;
            mob.y = nextGround;
          } else {
            mob.dirAngle += Math.PI * 0.75;
          }
        }

        mob.mesh.position.set(mob.x, mob.y + Math.abs(Math.sin(elapsed * 6 + mob.id)) * 0.06, mob.z);
        mob.mesh.rotation.y = mob.dirAngle;

        if (
          (mob.kind === 'creeper' || mob.kind === 'boss') &&
          !isGameOverRef.current &&
          damageCooldown <= 0 &&
          distP < (mob.kind === 'boss' ? 1.25 : 0.85) &&
          Math.abs(p.y - mob.y) < 1.6
        ) {
          applyPlayerHit(
            1,
            mob.kind === 'boss'
              ? `💥 הבוס ${mob.name} פגע בך (-1 ❤️)! תקפו חזרה עם [F]!`
              : 'אאוץ׳! חוליק קריפר פגע בך (-1 ❤️) — תקפו עם החרב [F]!'
          );
        }
      }

      // Update Ranger Projectiles
      for (let oi = orbs.length - 1; oi >= 0; oi--) {
        const orb = orbs[oi];
        orb.life -= dtSec;
        orb.x += orb.vx * dtSec;
        orb.y += orb.vy * dtSec;
        orb.z += orb.vz * dtSec;
        orb.mesh.position.set(orb.x, orb.y, orb.z);

        const hitPlayer =
          Math.hypot(orb.x - p.x, orb.z - p.z) < 0.55 &&
          orb.y >= p.y &&
          orb.y <= p.y + 1.65;
        const hitWall = getBlock(worldRef.current.blocks, Math.floor(orb.x), Math.floor(orb.y), Math.floor(orb.z)) !== 0;

        if (hitPlayer) {
          applyPlayerHit(1, '🔮 פגע בך כדור אנרגיה של צלף אובסידיאן (-1 ❤️)!');
          scene.remove(orb.mesh);
          orbs.splice(oi, 1);
        } else if (orb.life <= 0 || hitWall) {
          scene.remove(orb.mesh);
          orbs.splice(oi, 1);
        }
      }

      // Update Pooled Break Debris Particles
      for (let i = 0; i < POOL_COUNT; i++) {
        const pt = particlePool[i];
        if (!pt.active) {
          pDummy.position.set(0, -100, 0);
          pDummy.scale.set(0, 0, 0);
          pDummy.updateMatrix();
          particleInstanced.setMatrixAt(i, pDummy.matrix);
          continue;
        }
        pt.life += dtSec;
        if (pt.life >= pt.maxLife) {
          pt.active = false;
          pDummy.position.set(0, -100, 0);
          pDummy.scale.set(0, 0, 0);
          pDummy.updateMatrix();
          particleInstanced.setMatrixAt(i, pDummy.matrix);
          continue;
        }
        pt.vy -= 14 * dtSec;
        pt.x += pt.vx * dtSec;
        pt.y += pt.vy * dtSec;
        pt.z += pt.vz * dtSec;
        const s = Math.max(0.05, 1 - pt.life / pt.maxLife);
        pDummy.position.set(pt.x, pt.y, pt.z);
        pDummy.scale.set(s, s, s);
        pDummy.rotation.set(pt.life * 6, pt.life * 4, 0);
        pDummy.updateMatrix();
        particleInstanced.setMatrixAt(i, pDummy.matrix);
        particleInstanced.setColorAt(i, pt.color);
      }
      particleInstanced.instanceMatrix.needsUpdate = true;
      if (particleInstanced.instanceColor) particleInstanced.instanceColor.needsUpdate = true;

      // Update Hovered Block Wireframe + Crack Indicator every ~60ms
      hoverCheckAccum += dtSec;
      if (hoverCheckAccum >= 0.06) {
        hoverCheckAccum = 0;
        const ndc = viewModeRef.current === 'first' ? { x: 0, y: 0 } : lastNdc;
        const hit = getRayHitFromNdc(ndc.x, ndc.y);
        if (hit) {
          highlightBox.visible = true;
          highlightBox.position.set(hit.block.x + 0.5, hit.block.y + 0.5, hit.block.z + 0.5);
          const bKey = `${hit.block.x},${hit.block.y},${hit.block.z}`;
          const dmg = blockDamageMapRef.current.get(bKey) ?? 0;
          if (dmg > 0) {
            crackBox.visible = true;
            crackBox.position.copy(highlightBox.position);
            crackMat.opacity = Math.min(0.65, 0.2 + (dmg / Math.max(1, TILE_INFO[hit.tile].hardness)) * 0.45);
          } else {
            crackBox.visible = false;
          }
          setTargetLabel(TILE_INFO[hit.tile].name);
        } else {
          highlightBox.visible = false;
          crackBox.visible = false;
          setTargetLabel('כוונו לקובייה');
        }
      }

      renderer.render(scene, camera);

      if (!disposed) {
        afterDraw(tick);
      }
    };

    animId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(animId);
      ro?.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('webglcontextlost', onContextLost);

      blockGeo.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      highlightEdges.dispose();
      highlightMat.dispose();
      crackBox.geometry.dispose();
      crackMat.dispose();
      slashGeo.dispose();
      slashMat.dispose();
      orbGeo.dispose();
      orbMat.dispose();
      seaGeo.dispose();
      seaMat.dispose();
      cloudMat.dispose();
      for (const im of instancedByTile.values()) {
        im.dispose();
      }
      for (const mat of allDisposableMats) {
        if (mat.map) mat.map.dispose();
        mat.dispose();
      }
      disposeObject3D(playerMesh);
      disposeObject3D(mobsGroup);
      disposeObject3D(beaconBeamGroup);
      envTarget?.dispose();
      pmremGen?.dispose();
      renderer.dispose();
    };
  }, [advanceNextStage, resetWorld]);

  // Scoped Keyboard Bindings for Movement, Combat [F], Crafting [C], View [V], Hotbar [1..7]
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName ?? '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) {
        e.preventDefault();
      }
      keysRef.current[e.code] = true;

      if (e.code.startsWith('Digit')) {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        if (idx >= 0 && idx < HOTBAR_ITEMS.length) {
          setSelectedSlot(idx);
          playTone(540, 0.04, 'sine', 0.04);
        }
      } else if (e.code === 'KeyV') {
        setViewMode((prev) => (prev === 'third' ? 'first' : 'third'));
        playTone(620, 0.06, 'triangle', 0.04);
      } else if (e.code === 'KeyF') {
        swordSwingFnRef.current?.();
      } else if (e.code === 'KeyC') {
        setIsCraftOpen((prev) => !prev);
        playTone(580, 0.05, 'triangle', 0.04);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    const clearKeys = () => {
      keysRef.current = {};
      virtualInputRef.current = { forward: 0, strafe: 0, jump: false, turn: 0 };
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
    };
  }, []);

  const craftableCount = useMemo(
    () => CRAFT_RECIPES.filter((r) => canCraftRecipe(gearState.inventory, r.id)).length,
    [gearState.inventory]
  );

  const activeSword = SWORD_SPECS[gearState.swordTier];
  const activePickaxe = PICKAXE_SPECS[gearState.pickaxeTier];
  const effectiveAttack = activeSword.damage + (gearState.hasCrown ? 2 : 0);

  const stagePct =
    quest.kind === 'defeat_boss' && bossHud
      ? Math.min(100, Math.round(((bossHud.maxHp - bossHud.hp) / Math.max(1, bossHud.maxHp)) * 100))
      : Math.min(100, Math.round((quest.progress / Math.max(1, quest.requiredCount)) * 100));

  const questBadgeText =
    quest.kind === 'craft_item'
      ? '⚒️ משימת יצירה'
      : quest.kind === 'find_rare'
        ? '💎 חיפוש נדיר'
        : '👑 ציד בוס';

  return (
    <div className="flex flex-col gap-2 sm:gap-3">
      {/* Explicit Hard Stage Quest Banner */}
      <div
        data-testid="game-goal-banner"
        className="rounded-xl bg-emerald-500/10 border border-emerald-400/35 px-3 py-1.5 sm:px-3.5 sm:py-2 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-extrabold text-emerald-200">
          <span className="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[10px] sm:text-[11px]">
            {questBadgeText}
          </span>
          <span>
            שלב {level} — <span className="text-white">{quest.title}:</span>{' '}
            <span className="text-slate-200 font-semibold hidden sm:inline">{quest.description}</span>
            <span className="text-slate-200 font-semibold sm:hidden">{quest.targetLabel}</span>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono-tech tabular-nums text-amber-300 font-bold">
            {quest.kind === 'defeat_boss' && bossHud
              ? `${bossHud.hp}/${bossHud.maxHp} HP`
              : `${quest.progress}/${quest.requiredCount}`}{' '}
            ({stagePct}%)
          </span>
          <div className="w-20 sm:w-32 h-2 rounded-full bg-slate-900 overflow-hidden shrink-0">
            <div
              className="h-full bg-gradient-to-l from-amber-400 to-emerald-400 transition-all duration-200"
              style={{ width: `${stagePct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Top Minecraft 3D Combat & Gear HUD Bar */}
      <div className="glass-panel rounded-2xl px-3 py-2 sm:px-4 sm:py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
          <span className="text-slate-300">
            ניקוד:{' '}
            <strong data-testid="minecraft-score" className="text-amber-300 font-mono-tech tabular-nums">
              {score.toLocaleString('he-IL')}
            </strong>
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-300">
            שלב: <strong className="text-sky-300 font-mono-tech tabular-nums">{level}</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-300">
            חיים:{' '}
            <strong className="text-rose-300 font-mono-tech tabular-nums">
              {hearts}/{maxHearts} ❤️
            </strong>
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-xs font-bold text-cyan-200">
            {activeSword.name} ({effectiveAttack} ⚔️) · {activePickaxe.name}
          </span>
          <span className="text-slate-600 hidden sm:inline">·</span>
          <span className="text-xs font-bold text-amber-200 hidden sm:inline">{targetLabel}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="craft-toggle-btn"
            onClick={() => setIsCraftOpen((prev) => !prev)}
            className={`px-3 py-1 rounded-lg border text-[11px] font-extrabold cursor-pointer flex items-center gap-1.5 ${
              isCraftOpen
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/50 text-amber-200'
            }`}
          >
            <span>⚒️ יצירה [C]</span>
            {craftableCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-emerald-400 text-slate-950 font-mono-tech text-[10px]">
                {craftableCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'third' ? 'first' : 'third'))}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-sky-400/40 text-[11px] font-bold text-sky-200 cursor-pointer"
          >
            {viewMode === 'third' ? '🎥 גוף שלישי [V]' : '👁️ גוף ראשון [V]'}
          </button>
          <button
            type="button"
            onClick={() => resetWorld(false)}
            className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-[11px] font-bold text-emerald-200 cursor-pointer"
          >
            עולם 3D חדש 🌍
          </button>
        </div>
      </div>

      {/* Compact Resource Pouch Strip */}
      <div
        data-testid="minecraft-resources-bar"
        className="rounded-xl bg-slate-900/90 border border-slate-800 px-2.5 py-1 sm:px-3 sm:py-1.5 flex flex-wrap items-center justify-between gap-1.5 text-[11px]"
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          {(Object.keys(RESOURCE_META) as ResourceId[]).map((resId) => {
            const meta = RESOURCE_META[resId];
            const count = gearState.inventory[resId] ?? 0;
            return (
              <span
                key={resId}
                className={`inline-flex items-center gap-1 font-bold ${
                  count > 0 ? 'text-slate-100' : 'text-slate-500'
                }`}
              >
                <span>{meta.emoji}</span>
                <span className="hidden sm:inline">{meta.name}:</span>
                <span className="font-mono-tech tabular-nums text-amber-300">{count}</span>
              </span>
            );
          })}
        </div>
        {(gearState.hasShield || gearState.hasCrown) && (
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
            {gearState.hasShield && <span>🛡️ מגן אבירים</span>}
            {gearState.hasCrown && <span>👑 כתר אנרגיה</span>}
          </div>
        )}
      </div>

      {/* 3D WebGL Viewport Container */}
      <div className="relative w-full h-[380px] sm:h-[500px] rounded-2xl overflow-hidden border border-emerald-500/40 bg-sky-950 shadow-2xl">
        {/* Isolated Three.js WebGL Mount */}
        <div ref={mountRef} className="w-full h-full" />

        {/* 1st-person reticle */}
        {viewMode === 'first' && !isGameOver && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-4 h-4 rounded-full border-2 border-amber-300/90 shadow" />
          </div>
        )}

        {/* Non-blocking status & Boss HP HUD */}
        <div className="pointer-events-none absolute top-3 right-3 left-3 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="bg-slate-950/92 border border-slate-700/80 rounded-lg px-2.5 py-1 text-[11px] font-bold text-amber-200 truncate max-w-[72%]">
              {statusMsg}
            </div>
            <div className="bg-slate-950/92 border border-slate-700/80 rounded-lg px-2.5 py-1 text-[10px] text-slate-300 hidden sm:block">
              גרירה: מצלמה · קליק: חצוב/בנה · [F] תקיפה · [C] יצירה
            </div>
          </div>

          {bossHud && (
            <div
              data-testid="boss-hp-hud"
              className="self-center bg-slate-950/92 border border-rose-500/60 rounded-xl px-3.5 py-1.5 flex items-center gap-3 shadow-lg"
            >
              <span className="text-xs font-extrabold text-rose-300">👑 {bossHud.name}</span>
              <div className="w-32 sm:w-44 h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-l from-amber-400 to-rose-500 transition-all duration-150"
                  style={{ width: `${Math.max(0, Math.round((bossHud.hp / Math.max(1, bossHud.maxHp)) * 100))}%` }}
                />
              </div>
              <span className="text-[11px] font-mono-tech tabular-nums text-white font-bold">
                {bossHud.hp}/{bossHud.maxHp}
              </span>
            </div>
          )}
        </div>

        {/* Bottom-left Movement & Jump Touch Pad */}
        {!isGameOver && !isCraftOpen && (
          <div className="pointer-events-none absolute bottom-3 left-3 flex items-end gap-2">
            <div className="pointer-events-auto grid grid-cols-3 gap-1 bg-slate-950/88 p-1.5 rounded-xl border border-slate-700/80 select-none">
              <button
                type="button"
                aria-label="סובב שמאלה"
                onPointerDown={() => (virtualInputRef.current.turn = 1)}
                onPointerUp={() => (virtualInputRef.current.turn = 0)}
                onPointerLeave={() => (virtualInputRef.current.turn = 0)}
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-sky-200 cursor-pointer"
              >
                ⟲
              </button>
              <button
                type="button"
                aria-label="קדימה"
                onPointerDown={() => (virtualInputRef.current.forward = 1)}
                onPointerUp={() => (virtualInputRef.current.forward = 0)}
                onPointerLeave={() => (virtualInputRef.current.forward = 0)}
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer"
              >
                ▲
              </button>
              <button
                type="button"
                aria-label="סובב ימינה"
                onPointerDown={() => (virtualInputRef.current.turn = -1)}
                onPointerUp={() => (virtualInputRef.current.turn = 0)}
                onPointerLeave={() => (virtualInputRef.current.turn = 0)}
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-sky-200 cursor-pointer"
              >
                ⟳
              </button>
              <button
                type="button"
                aria-label="שמאלה"
                onPointerDown={() => (virtualInputRef.current.strafe = -1)}
                onPointerUp={() => (virtualInputRef.current.strafe = 0)}
                onPointerLeave={() => (virtualInputRef.current.strafe = 0)}
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer"
              >
                ◀
              </button>
              <button
                type="button"
                aria-label="אחורה"
                onPointerDown={() => (virtualInputRef.current.forward = -1)}
                onPointerUp={() => (virtualInputRef.current.forward = 0)}
                onPointerLeave={() => (virtualInputRef.current.forward = 0)}
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer"
              >
                ▼
              </button>
              <button
                type="button"
                aria-label="ימינה"
                onPointerDown={() => (virtualInputRef.current.strafe = 1)}
                onPointerUp={() => (virtualInputRef.current.strafe = 0)}
                onPointerLeave={() => (virtualInputRef.current.strafe = 0)}
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer"
              >
                ▶
              </button>
            </div>
            <button
              type="button"
              aria-label="קפוץ"
              onPointerDown={() => (virtualInputRef.current.jump = true)}
              onPointerUp={() => (virtualInputRef.current.jump = false)}
              onPointerLeave={() => (virtualInputRef.current.jump = false)}
              className="pointer-events-auto px-3 py-2.5 rounded-xl bg-emerald-600/95 hover:bg-emerald-500 border border-emerald-300/60 text-xs font-extrabold text-white cursor-pointer shadow-lg"
            >
              קפוץ ⬆
            </button>
          </div>
        )}

        {/* Bottom-right Quick Sword Attack + Mode Switcher */}
        {!isGameOver && !isCraftOpen && (
          <div className="pointer-events-auto absolute bottom-3 right-3 flex flex-col items-end gap-1.5">
            <button
              type="button"
              data-testid="sword-attack-btn"
              onClick={() => swordSwingFnRef.current?.()}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-l from-rose-500 to-amber-500 hover:brightness-110 border border-amber-200/70 text-xs font-extrabold text-slate-950 cursor-pointer shadow-lg"
            >
              ⚔️ תקוף בחרב [F] ({effectiveAttack} ❤️)
            </button>
            <div className="flex items-center gap-1 bg-slate-950/90 p-1 rounded-xl border border-slate-700/80">
              <button
                type="button"
                onClick={() => setActionMode('mine')}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  actionMode === 'mine' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                ⛏️ כרייה
              </button>
              <button
                type="button"
                onClick={() => setActionMode('build')}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  actionMode === 'build' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                🧱 בנייה
              </button>
              <button
                type="button"
                onClick={() => setActionMode('auto')}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  actionMode === 'auto' ? 'bg-emerald-400 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                ⚡ אוטומטי
              </button>
            </div>
          </div>
        )}

        {/* Crafting Workbench Drawer Overlay (solid dark backdrop so 3D HUD never bleeds through) */}
        {isCraftOpen && !isGameOver && (
          <div
            data-testid="crafting-bench-panel"
            className="absolute inset-0 bg-slate-950 p-4 flex flex-col gap-3 overflow-y-auto z-20"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div>
                <h3 className="text-base font-extrabold text-amber-300">⚒️ שולחן היצירה והנפחייה</h3>
                <p className="text-[11px] text-slate-300">
                  חשלו חרבות לקרב, מכושים מהירים, שריון, שיקויים וחפצי אגדה ממשאבי המכרה!
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCraftOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer"
              >
                ✖ סגור [C]
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {CRAFT_RECIPES.map((recipe) => {
                const canCraft = canCraftRecipe(gearState.inventory, recipe.id);
                const timesCrafted = gearState.craftedCounts[recipe.id] ?? 0;
                const isTarget =
                  quest.kind === 'craft_item' && quest.targetRecipeIds?.[0] === recipe.id;

                return (
                  <div
                    key={recipe.id}
                    className={`rounded-xl border p-3 flex flex-col justify-between gap-2 ${
                      isTarget
                        ? 'bg-emerald-500/10 border-emerald-400/60'
                        : 'bg-slate-900/95 border-slate-800'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-white">
                          {recipe.emoji} {recipe.name}
                        </span>
                        {isTarget && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-400/20 text-emerald-300">
                            🎯 למשימה
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-300 mt-1">{recipe.description}</p>
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {(Object.entries(recipe.ingredients) as [ResourceId, number][]).map(
                          ([resId, qty]) => {
                            const have = gearState.inventory[resId] ?? 0;
                            const ok = have >= qty;
                            const meta = RESOURCE_META[resId];
                            return (
                              <span
                                key={resId}
                                className={`text-[10px] px-1.5 py-0.5 rounded border font-mono-tech ${
                                  ok
                                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                                    : 'bg-rose-500/10 border-rose-400/35 text-rose-200'
                                }`}
                              >
                                {meta.emoji} {meta.name}: {have}/{qty}
                              </span>
                            );
                          }
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!canCraft}
                      data-testid={`craft-btn-${recipe.id}`}
                      onClick={() => handleCraft(recipe.id)}
                      className={`w-full py-1.5 rounded-lg text-xs font-extrabold transition ${
                        canCraft
                          ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {timesCrafted > 0 ? `צור שוב (${timesCrafted})` : 'חשול עכשיו ⚒️'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Fallback if WebGL unavailable */}
        {rendererLost && (
          <div className="absolute inset-0 bg-slate-950/95 flex flex-col items-center justify-center p-6 text-center gap-3 z-30">
            <div className="text-3xl">🧱</div>
            <h3 className="text-lg font-extrabold text-white">תצוגת WebGL 3D נעצרה</h3>
            <p className="text-xs text-slate-300">לחצו לאתחול מחדש של עולם החוליקים התלת-ממדי.</p>
            <button
              type="button"
              onClick={() => {
                setRendererLost(false);
                resetWorld(true);
              }}
              className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-xs cursor-pointer"
            >
              אתחל עולם 3D 🔄
            </button>
          </div>
        )}

        {/* Game Over Overlay */}
        {isGameOver && (
          <div
            data-testid="game-over-overlay"
            className="absolute inset-0 bg-slate-950/92 flex flex-col items-center justify-center p-6 text-center gap-3 z-30"
          >
            <h3 className="text-2xl font-extrabold text-rose-300">החיים הסתיימו במכרה 3D!</h3>
            <p className="text-sm text-slate-200">
              ניקוד סופי:{' '}
              <strong className="text-amber-300 font-mono-tech">{score.toLocaleString('he-IL')}</strong> · שלב {level}
            </p>
            <button
              type="button"
              onClick={() => resetWorld(false)}
              className="amber-cta-glow px-5 py-2.5 rounded-xl bg-gradient-to-l from-amber-400 to-orange-500 text-slate-950 font-extrabold text-sm cursor-pointer"
            >
              שחק שוב 🔄
            </button>
          </div>
        )}
      </div>

      {/* Minecraft 3D Hotbar */}
      <div className="glass-panel rounded-2xl p-2 flex flex-wrap items-center justify-center gap-1.5 border border-slate-800">
        {HOTBAR_ITEMS.map((item, idx) => {
          const active = selectedSlot === idx;
          const displayLabel =
            item.kind === 'pickaxe'
              ? activePickaxe.name
              : item.kind === 'sword'
                ? activeSword.name
                : item.label;
          const swatchColor =
            item.kind === 'pickaxe'
              ? activePickaxe.color
              : item.kind === 'sword'
                ? activeSword.bladeColor
                : item.color;
          return (
            <button
              key={`${item.kind}-${idx}`}
              type="button"
              onClick={() => {
                setSelectedSlot(idx);
                playTone(520, 0.04, 'sine', 0.04);
              }}
              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-emerald-500/25 border-emerald-400 text-white shadow'
                  : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:border-slate-600'
              }`}
            >
              <span className="font-mono-tech text-[10px] text-slate-400">[{idx + 1}]</span>
              <span
                className="w-3 h-3 rounded-sm border border-white/25 inline-block shrink-0"
                style={{ backgroundColor: swatchColor }}
              />
              <span>{displayLabel}</span>
            </button>
          );
        })}
      </div>

      <p className="text-[11px] text-slate-400 text-center">
        תזוזה: WASD/חצים · קפיצה: רווח · מצלמה: גרירה/Q-E · חציבה/בנייה: קליק · חרב וקרב: [F] או מקש [2] · שולחן יצירה: [C] · מבט: [V]
      </p>
    </div>
  );
};
