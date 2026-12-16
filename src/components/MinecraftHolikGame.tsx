import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { HolikDef } from '../types/holik';
import { playTone } from '../utils/audio';
import { aggregateGameBuffs } from '../utils/holikEconomy';
import {
  BEACON_CRYSTAL_PROGRESS,
  blockOverlapsPlayer,
  createMinecraft3DWorld,
  findSurfaceY,
  getBlock,
  getExposedBlocks,
  HOTBAR_ITEMS,
  inWorldBounds,
  MC3D_SX,
  MC3D_SY,
  MC3D_SZ,
  type Minecraft3DWorldData,
  PLAYER_EYE_HEIGHT,
  type PlayerState3D,
  raycastVoxel,
  setBlock,
  stepPlayerPhysics3D,
  TILE_INFO,
  type TileType,
} from '../utils/minecraft3dWorld';

interface MinecraftHolikGameProps {
  activeHolik: HolikDef;
  onEarnStageKlonks: (clearedLevel: number) => void;
  onScoreChange?: (score: number, level: number) => void;
  onRunFinished?: (score: number, level: number) => void;
}

interface Mob3D {
  id: number;
  kind: 'villager' | 'creeper';
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  dirAngle: number;
  hp: number;
  flashTimer: number;
  mesh: THREE.Group;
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
        // Vertical side face of grass: lush green top overhang + rich brown soil below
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
      }
    }
  }

  // Crisp subtle voxel border highlight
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
  options: { isPlayer?: boolean; isCreeper?: boolean } = {}
): { group: THREE.Group; armGroup?: THREE.Group; bodyMesh: THREE.Mesh } {
  const group = new THREE.Group();

  // Contact shadow disc
  const shadowGeo = new THREE.CircleGeometry(0.42, 16);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x020617,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.02;
  group.add(shadow);

  // Core rounded Holik body
  const bodyGeo = new THREE.SphereGeometry(0.38, 18, 14);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(holik.baseColor || '#f59e0b'),
    roughness: 0.42,
    metalness: 0.08,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.position.y = 0.44;
  bodyMesh.castShadow = true;
  group.add(bodyMesh);

  // Accent waist band / belly highlight
  const bandGeo = new THREE.TorusGeometry(0.34, 0.045, 8, 20);
  bandGeo.rotateX(Math.PI / 2);
  const bandMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(holik.accentColor || '#d97706'),
    roughness: 0.5,
  });
  const band = new THREE.Mesh(bandGeo, bandMat);
  band.position.y = 0.36;
  group.add(band);

  // Expressive eyes facing -Z (model front matches yaw = 0 -> -Z)
  if (options.isCreeper) {
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x020617, roughness: 0.9 });
    const eyeGeo = new THREE.BoxGeometry(0.09, 0.09, 0.04);
    const leftEye = new THREE.Mesh(eyeGeo, darkMat);
    leftEye.position.set(-0.12, 0.5, -0.35);
    const rightEye = new THREE.Mesh(eyeGeo, darkMat);
    rightEye.position.set(0.12, 0.5, -0.35);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.04), darkMat);
    mouth.position.set(0, 0.34, -0.36);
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

  // Distinct Holik Accessory Geometry
  const acc = holik.accessory;
  if (acc === 'crown' || acc === 'angel_halo') {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.045, 8, 18),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: acc === 'angel_halo' ? 0xf59e0b : 0x78350f,
        emissiveIntensity: acc === 'angel_halo' ? 0.65 : 0.2,
        roughness: 0.25,
        metalness: 0.7,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = acc === 'angel_halo' ? 0.96 : 0.82;
    group.add(ring);
  } else if (acc === 'wizard_hat') {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.26, 0.42, 12),
      new THREE.MeshStandardMaterial({
        color: 0x4f46e5,
        roughness: 0.5,
      })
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
    // Stylish crest gem for other Holik variants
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
    armGroup.position.set(0.44, 0.42, -0.15);

    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.42, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.7 })
    );
    handle.position.set(0, 0.12, -0.1);
    handle.rotation.x = -0.6;

    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.09, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.55, roughness: 0.25 })
    );
    head.position.set(0, 0.3, -0.22);
    head.rotation.x = -0.3;

    armGroup.add(handle, head);
    group.add(armGroup);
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
  const [score, setScore] = useState(0);
  const [level, setLevel] = useState(1);
  const [hearts, setHearts] = useState(5);
  const [stageMined, setStageMined] = useState(0);
  const [stageTarget, setStageTarget] = useState(8);
  const [statusMsg, setStatusMsg] = useState<string>(
    'עולם 3D תלת-ממדי! כרו קוביות או הפילו את קריסטל המגדלור הזהוב (+4) כדי לעבור שלב!'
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
  const heartsRef = useRef(5);
  const stageMinedRef = useRef(0);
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
  const armSwingRef = useRef(0);

  useEffect(() => {
    activeHolikRef.current = activeHolik;
    rebuildPlayerMeshFnRef.current?.();
  }, [activeHolik]);

  useEffect(() => {
    selectedSlotRef.current = selectedSlot;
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

  const resetWorld = useCallback((keepScore = false) => {
    const buffs = aggregateGameBuffs(activeHolikRef.current, 'minecraft');
    const nextLevel = keepScore ? levelRef.current : 1;
    const w = createMinecraft3DWorld(nextLevel);
    worldRef.current = w;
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

    if (!keepScore) {
      scoreRef.current = 0;
      levelRef.current = 1;
      heartsRef.current = 5 + buffs.extraLives;
      setScore(0);
      setLevel(1);
      setHearts(heartsRef.current);
      setIsGameOver(false);
      isGameOverRef.current = false;
    }

    stageMinedRef.current = 0;
    setStageMined(0);
    setStageTarget(w.stageTarget);
    setStatusMsg(
      keepScore
        ? `שלב ${nextLevel} נפתח! זהרו מההר — קריסטל המגדלור מחכה!`
        : 'עולם 3D תלת-ממדי חדש נוצר! כרו קוביות או את קריסטל המגדלור הזהוב!'
    );

    rebuildMeshFnRef.current?.();
    spawnMobsFnRef.current?.(nextLevel);
    playTone(540, 0.1, 'triangle', 0.06);
  }, []);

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

    // Three-point outdoor sunlit lighting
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

    // Anchored seabed & ocean water plane so terrain never floats in void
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

    // Drifting low-poly clouds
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

    // Voxel Textures & Materials (1..10) with multi-face support for Grass & Oak Wood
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

    const tileTypes: Exclude<TileType, 0>[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    for (const t of tileTypes) {
      const tex = createVoxelTexture(t);
      const meta = TILE_INFO[t];
      const sideMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: t === 7 || t === 10 ? 0.25 : 0.78,
        metalness: t === 7 || t === 10 ? 0.28 : 0.04,
        emissive: meta.emissive ? new THREE.Color(meta.emissive) : new THREE.Color(0x000000),
        emissiveIntensity: t === 10 ? 0.55 : meta.emissive ? 0.22 : 0,
      });
      allDisposableMats.push(sideMat);

      if (t === 1) {
        // BoxGeometry faces order: [+X, -X, +Y (top), -Y (bottom), +Z, -Z]
        tileMaterials.set(t, [sideMat, sideMat, grassTopMat, dirtBottomMat, sideMat, sideMat]);
      } else if (t === 4) {
        tileMaterials.set(t, [sideMat, sideMat, woodRingMat, woodRingMat, sideMat, sideMat]);
      } else {
        tileMaterials.set(t, sideMat);
      }
    }

    // Golden Sky Beacon Beam + Spinning Ring over the Beacon Crystal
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

    // Target Highlight Wireframe Box
    const highlightEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03));
    const highlightMat = new THREE.LineBasicMaterial({ color: 0xfef08a });
    const highlightBox = new THREE.LineSegments(highlightEdges, highlightMat);
    highlightBox.visible = false;
    scene.add(highlightBox);

    // Player Holik 3D Composite Group
    let playerBuilt = buildHolik3DMesh(activeHolikRef.current, { isPlayer: true });
    let playerMesh = playerBuilt.group;
    scene.add(playerMesh);

    const rebuildPlayerVisual = () => {
      const prevPos = playerMesh.position.clone();
      const prevRotY = playerMesh.rotation.y;
      scene.remove(playerMesh);
      disposeObject3D(playerMesh);
      playerBuilt = buildHolik3DMesh(activeHolikRef.current, { isPlayer: true });
      playerMesh = playerBuilt.group;
      playerMesh.position.copy(prevPos);
      playerMesh.rotation.y = prevRotY;
      scene.add(playerMesh);
    };
    rebuildPlayerMeshFnRef.current = rebuildPlayerVisual;

    // Pooled Break Particle Cubes (InstancedMesh with 36 slots)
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

    // Rebuild exposed voxel instances cleanly whenever world changes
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

    // 3D Villager & Creeper Holik Mobs
    const mobsGroup = new THREE.Group();
    scene.add(mobsGroup);
    let mobs: Mob3D[] = [];

    const spawnMobs = (stageLvl: number) => {
      for (const m of mobs) {
        mobsGroup.remove(m.mesh);
        disposeObject3D(m.mesh);
      }
      mobs = [];

      const count = Math.min(6, 4 + Math.floor(stageLvl / 2));
      const blocks = worldRef.current.blocks;
      for (let i = 0; i < count; i++) {
        const kind: Mob3D['kind'] = i % 2 === 0 ? 'villager' : 'creeper';
        const sx = 6 + ((i * 4) % (MC3D_SX - 9));
        const sz = i % 2 === 0 ? 7 + (i % 4) * 3 : 16 - (i % 4) * 2;
        const sy = findSurfaceY(blocks, sx, sz) + 1;
        const built = buildHolik3DMesh(kind === 'villager' ? VILLAGER_HOLIK : CREEPER_HOLIK, {
          isCreeper: kind === 'creeper',
        });
        built.group.position.set(sx + 0.5, sy, sz + 0.5);
        mobsGroup.add(built.group);
        mobs.push({
          id: i + 1,
          kind,
          x: sx + 0.5,
          y: sy,
          z: sz + 0.5,
          vx: 0,
          vz: 0,
          dirAngle: (i * 1.4) % (Math.PI * 2),
          hp: kind === 'creeper' ? 2 : 3,
          flashTimer: 0,
          mesh: built.group,
        });
      }
    };
    spawnMobsFnRef.current = spawnMobs;

    // Build initial world + mobs
    const initialBuffs = aggregateGameBuffs(activeHolikRef.current, 'minecraft');
    heartsRef.current = 5 + initialBuffs.extraLives;
    setHearts(heartsRef.current);
    setStageTarget(worldRef.current.stageTarget);
    rebuildWorldMeshes();
    spawnMobs(levelRef.current);

    // Raycast helper using current Three.js camera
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
      armSwingRef.current = 1;

      // Also check if clicking near a hostile mob in view!
      if (!forceRightPlace && actionModeRef.current !== 'build') {
        threeRaycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
        const ray = threeRaycaster.ray;
        for (let mi = mobs.length - 1; mi >= 0; mi--) {
          const mob = mobs[mi];
          const mobCenter = new THREE.Vector3(mob.x, mob.y + 0.45, mob.z);
          const distToPlayer = mobCenter.distanceTo(
            new THREE.Vector3(playerRef.current.x, playerRef.current.y + 0.8, playerRef.current.z)
          );
          if (distToPlayer < 4.5 && ray.distanceSqToPoint(mobCenter) < 0.65) {
            mob.hp -= 1;
            mob.flashTimer = 0.25;
            const pushDirX = mob.x - playerRef.current.x;
            const pushDirZ = mob.z - playerRef.current.z;
            const pLen = Math.hypot(pushDirX, pushDirZ) || 1;
            mob.x += (pushDirX / pLen) * 0.9;
            mob.z += (pushDirZ / pLen) * 0.9;
            spawnBreakBurst(mob.x - 0.5, mob.y, mob.z - 0.5, '#4ade80', 10);
            if (mob.hp <= 0) {
              mobsGroup.remove(mob.mesh);
              disposeObject3D(mob.mesh);
              mobs.splice(mi, 1);
              scoreRef.current += 45;
              setScore(scoreRef.current);
              onScoreChangeRef.current?.(scoreRef.current, levelRef.current);
              setStatusMsg('הבסת חוליק עוין! (+45 נק׳)');
              playTone(700, 0.12, 'triangle', 0.06);
            } else {
              playTone(460, 0.06, 'square', 0.04);
            }
            return;
          }
        }
      }

      const hit = getRayHitFromNdc(ndcX, ndcY);
      if (!hit) return;

      const slotTile = HOTBAR_ITEMS[selectedSlotRef.current]?.tile ?? 0;
      const shouldBuild =
        actionModeRef.current === 'build'
          ? true
          : actionModeRef.current === 'mine'
            ? false
            : forceRightPlace
              ? slotTile !== 0
              : slotTile !== 0;

      if (!shouldBuild || forceRightPlace && slotTile === 0) {
        if (hit.tile === 9) {
          setStatusMsg('סלע אם (Bedrock) בלתי שביר!');
          playTone(140, 0.08, 'sawtooth', 0.04);
          return;
        }
        setBlock(worldRef.current.blocks, hit.block.x, hit.block.y, hit.block.z, 0);
        rebuildWorldMeshes();
        const meta = TILE_INFO[hit.tile];
        spawnBreakBurst(hit.block.x, hit.block.y, hit.block.z, meta.topColor || meta.color, hit.tile === 10 ? 28 : 14);

        const buffs = aggregateGameBuffs(activeHolikRef.current, 'minecraft');
        const gained = Math.round(meta.points * buffs.scoreMult);
        scoreRef.current += gained;
        setScore(scoreRef.current);
        onScoreChangeRef.current?.(scoreRef.current, levelRef.current);

        const progressDelta = hit.tile === 10 ? BEACON_CRYSTAL_PROGRESS : 1;
        stageMinedRef.current += progressDelta;
        setStageMined(stageMinedRef.current);

        if (hit.tile === 10) {
          setStatusMsg(`🌟 פוצצתם את קריסטל המגדלור הזהוב! +${gained} נק׳ (+${BEACON_CRYSTAL_PROGRESS} להתקדמות)`);
          playTone(880, 0.16, 'triangle', 0.08);
        } else {
          setStatusMsg(`נכרה ${meta.name}! (+${gained} נק׳)`);
          playTone(hit.tile === 7 ? 780 : 440, 0.07, 'triangle', 0.05);
        }

        if (stageMinedRef.current >= worldRef.current.stageTarget) {
          const clearedLevel = levelRef.current;
          const nextLvl = clearedLevel + 1;
          levelRef.current = nextLvl;
          setLevel(nextLvl);
          scoreRef.current += 100;
          setScore(scoreRef.current);
          heartsRef.current = Math.min(8, heartsRef.current + 1);
          setHearts(heartsRef.current);
          onEarnStageKlonksRef.current(clearedLevel);
          onScoreChangeRef.current?.(scoreRef.current, nextLvl);
          playTone(960, 0.2, 'triangle', 0.08);
          resetWorld(true);
        }
      } else {
        const placeTile: TileType = slotTile === 0 ? 2 : slotTile;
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

    // ResizeObserver keeps WebGL crisp
    const handleResize = () => {
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(300, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    ro?.observe(container);

    // Animation Loop (afterDraw pacing under software WebGL!)
    let animId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let damageCooldown = 0;
    let elapsed = 0;
    let hoverCheckAccum = 0;

    const pDummy = new THREE.Object3D();

    const tick = (now: number) => {
      if (disposed) return;
      const dtSec = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dtSec;
      if (damageCooldown > 0) damageCooldown = Math.max(0, damageCooldown - dtSec);

      // Smooth cloud drift
      for (const c of cloudData) {
        c.mesh.position.x += c.speed * dtSec;
        if (c.mesh.position.x > 34) c.mesh.position.x = -10;
      }

      // Beacon ring & crystal spin/bob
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
        playerRef.current = stepPlayerPhysics3D(
          worldRef.current.blocks,
          playerRef.current,
          {
            forward: Math.max(-1, Math.min(1, fwdKey + vIn.forward)),
            strafe: Math.max(-1, Math.min(1, strafeKey + vIn.strafe)),
            jump: Boolean(keys['Space'] || vIn.jump),
            speedMult: buffs.speedMult,
          },
          dtSec
        );
      }

      const p = playerRef.current;
      playerMesh.position.set(p.x, p.y, p.z);
      playerMesh.rotation.y = p.yaw;
      playerMesh.visible = viewModeRef.current === 'third';

      // Subtle walking bounce + pickaxe swing
      const horizSpeed = Math.hypot(p.vx, p.vz);
      if (horizSpeed > 0.4 && p.onGround) {
        playerBuilt.bodyMesh.position.y = 0.44 + Math.abs(Math.sin(elapsed * 12)) * 0.06;
      } else {
        playerBuilt.bodyMesh.position.y = 0.44;
      }
      if (playerBuilt.armGroup) {
        if (armSwingRef.current > 0) {
          armSwingRef.current = Math.max(0, armSwingRef.current - dtSec * 5.2);
          playerBuilt.armGroup.rotation.x = -Math.sin(armSwingRef.current * Math.PI) * 1.3;
        } else {
          playerBuilt.armGroup.rotation.x = 0;
        }
      }

      // Position Camera (3rd-person orbit vs 1st-person eye)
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

        // Prevent camera clipping underground
        const groundUnderCam = findSurfaceY(worldRef.current.blocks, camX, camZ) + 1.45;
        if (camY < groundUnderCam && camX >= 0 && camX < MC3D_SX && camZ >= 0 && camZ < MC3D_SZ) {
          camY = groundUnderCam;
        }
        camera.position.set(camX, camY, camZ);
        camera.lookAt(eyeX + dirX * 3.5, eyeY + dirY * 2.5, eyeZ + dirZ * 3.5);
      }

      // Update 3D Mobs (Villager & Creeper patrol + player bump)
      for (const mob of mobs) {
        if (mob.flashTimer > 0) {
          mob.flashTimer = Math.max(0, mob.flashTimer - dtSec);
          mob.mesh.scale.setScalar(1.12);
        } else {
          mob.mesh.scale.setScalar(1);
        }

        const dxP = p.x - mob.x;
        const dzP = p.z - mob.z;
        const distP = Math.hypot(dxP, dzP);

        if (mob.kind === 'creeper' && distP < 6.5 && distP > 0.4) {
          mob.dirAngle = Math.atan2(-dxP, -dzP);
        } else if (Math.random() < 0.015) {
          mob.dirAngle += (Math.random() - 0.5) * 1.4;
        }

        const spd = mob.kind === 'creeper' ? 1.55 : 0.95;
        const nx = Math.max(1.2, Math.min(MC3D_SX - 1.2, mob.x - Math.sin(mob.dirAngle) * spd * dtSec));
        const nz = Math.max(1.2, Math.min(MC3D_SZ - 1.2, mob.z - Math.cos(mob.dirAngle) * spd * dtSec));
        const nextGround = findSurfaceY(worldRef.current.blocks, nx, nz) + 1;
        if (Math.abs(nextGround - mob.y) <= 1.5) {
          mob.x = nx;
          mob.z = nz;
          mob.y = nextGround;
        } else {
          mob.dirAngle += Math.PI * 0.75;
        }

        mob.mesh.position.set(mob.x, mob.y + Math.abs(Math.sin(elapsed * 6 + mob.id)) * 0.06, mob.z);
        mob.mesh.rotation.y = mob.dirAngle;

        if (
          mob.kind === 'creeper' &&
          !isGameOverRef.current &&
          damageCooldown <= 0 &&
          distP < 0.85 &&
          Math.abs(p.y - mob.y) < 1.4
        ) {
          damageCooldown = 1.1;
          heartsRef.current = Math.max(0, heartsRef.current - 1);
          setHearts(heartsRef.current);
          p.vy = 5.2;
          setStatusMsg('אאוץ׳! חוליק קריפר פגע בך (-1 ❤️) — לחץ עליו להדיפה!');
          playTone(170, 0.16, 'sawtooth', 0.07);
          if (heartsRef.current <= 0) {
            isGameOverRef.current = true;
            setIsGameOver(true);
            onRunFinishedRef.current?.(scoreRef.current, levelRef.current);
          }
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

      // Update Hovered Block Wireframe every ~60ms
      hoverCheckAccum += dtSec;
      if (hoverCheckAccum >= 0.06) {
        hoverCheckAccum = 0;
        const ndc = viewModeRef.current === 'first' ? { x: 0, y: 0 } : lastNdc;
        const hit = getRayHitFromNdc(ndc.x, ndc.y);
        if (hit) {
          highlightBox.visible = true;
          highlightBox.position.set(hit.block.x + 0.5, hit.block.y + 0.5, hit.block.z + 0.5);
          setTargetLabel(TILE_INFO[hit.tile].name);
        } else {
          highlightBox.visible = false;
          setTargetLabel('כוונו לקובייה');
        }
      }

      renderer.render(scene, camera);

      if (!disposed) {
        animId = requestAnimationFrame(tick);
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
  }, [resetWorld]);

  // Scoped Keyboard Bindings for 3D Movement & Tool Hotbar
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

  const stagePct = Math.min(100, Math.round((stageMined / Math.max(1, stageTarget)) * 100));

  return (
    <div className="flex flex-col gap-3">
      {/* Explicit Stage Goal Banner */}
      <div
        data-testid="game-goal-banner"
        className="rounded-xl bg-emerald-500/10 border border-emerald-400/35 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5"
      >
        <div className="text-xs font-extrabold text-emerald-200">
          🎯 מטרת שלב {level}:{' '}
          <span className="text-white">
            כרו {stageMined}/{stageTarget} קוביות (או פוצצו את קריסטל המגדלור הזהוב = +{BEACON_CRYSTAL_PROGRESS})
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono-tech tabular-nums text-amber-300 font-bold">
            {stagePct}%
          </span>
          <div className="w-28 sm:w-36 h-2 rounded-full bg-slate-900 overflow-hidden shrink-0">
            <div
              className="h-full bg-gradient-to-l from-amber-400 to-emerald-400 transition-all duration-200"
              style={{ width: `${stagePct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Top Minecraft 3D HUD Bar */}
      <div className="glass-panel rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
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
            <strong className="text-rose-300 font-mono-tech tabular-nums">{hearts} ❤️</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-xs font-bold text-amber-200">{targetLabel}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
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

      {/* 3D WebGL Viewport Container (Isolated WebGL mount + HUD siblings without backdrop-blur) */}
      <div className="relative w-full h-[430px] sm:h-[500px] rounded-2xl overflow-hidden border border-emerald-500/40 bg-sky-950 shadow-2xl">
        {/* Empty isolated Three.js mount container */}
        <div ref={mountRef} className="w-full h-full" />

        {/* 1st-person reticle */}
        {viewMode === 'first' && !isGameOver && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-4 h-4 rounded-full border-2 border-amber-300/90 shadow" />
          </div>
        )}

        {/* Non-blocking status pill (no backdrop-blur over WebGL) */}
        <div className="pointer-events-none absolute top-3 right-3 left-3 flex items-center justify-between gap-2">
          <div className="bg-slate-950/90 border border-slate-700/80 rounded-lg px-2.5 py-1 text-[11px] font-bold text-amber-200 truncate max-w-[72%]">
            {statusMsg}
          </div>
          <div className="bg-slate-950/90 border border-slate-700/80 rounded-lg px-2.5 py-1 text-[10px] text-slate-300 hidden sm:block">
            גרירה: סובב מצלמה · קליק: חצוב/בנה
          </div>
        </div>

        {/* Bottom-left Compact Movement & Camera Touch Pad (pointer-events-auto only on buttons) */}
        {!isGameOver && (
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

        {/* Bottom-right Quick Mode Switcher */}
        {!isGameOver && (
          <div className="pointer-events-auto absolute bottom-3 right-3 flex items-center gap-1 bg-slate-950/90 p-1 rounded-xl border border-slate-700/80">
            <button
              type="button"
              onClick={() => setActionMode('mine')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                actionMode === 'mine' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              ⛏️ כרייה
            </button>
            <button
              type="button"
              onClick={() => setActionMode('build')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                actionMode === 'build' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              🧱 בנייה
            </button>
            <button
              type="button"
              onClick={() => setActionMode('auto')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                actionMode === 'auto' ? 'bg-emerald-400 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              ⚡ אוטומטי
            </button>
          </div>
        )}

        {/* Fallback if WebGL unavailable */}
        {rendererLost && (
          <div className="absolute inset-0 bg-slate-950/95 flex flex-col items-center justify-center p-6 text-center gap-3">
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
            className="absolute inset-0 bg-slate-950/92 flex flex-col items-center justify-center p-6 text-center gap-3"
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
          return (
            <button
              key={item.tile}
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
                style={{ backgroundColor: item.color }}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <p className="text-[11px] text-slate-400 text-center">
        תזוזה תלת-ממדית: WASD / חצים · קפיצה: רווח · סיבוב מצלמה: גרירה או Q/E · חציבה/בנייה: קליק או מצב מהיר · [V] גוף ראשון/שלישי
      </p>
    </div>
  );
};
