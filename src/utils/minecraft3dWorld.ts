export type TileType = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export const MC3D_SX = 24;
export const MC3D_SZ = 24;
export const MC3D_SY = 16;

export const BEACON_CRYSTAL_PROGRESS = 4;

export type ResourceId =
  | 'wood'
  | 'stone'
  | 'coal'
  | 'diamond'
  | 'emerald'
  | 'ruby'
  | 'glow'
  | 'core';

export type InventoryMap = Record<ResourceId, number>;

export type PickaxeTierId = 'wood_pick' | 'stone_pick' | 'diamond_pick';
export type SwordTierId = 'none' | 'wood_sword' | 'stone_sword' | 'diamond_sword';

export type CraftRecipeId =
  | 'wood_sword'
  | 'stone_pick'
  | 'stone_sword'
  | 'diamond_pick'
  | 'diamond_sword'
  | 'crystal_shield'
  | 'power_crown'
  | 'heal_potion'
  | 'klonk_relic';

export interface ResourceMeta {
  id: ResourceId;
  name: string;
  emoji: string;
  color: string;
}

export const RESOURCE_META: Record<ResourceId, ResourceMeta> = {
  wood: { id: 'wood', name: 'עץ אלון', emoji: '🪵', color: '#b45309' },
  stone: { id: 'stone', name: 'אבן', emoji: '🪨', color: '#64748b' },
  coal: { id: 'coal', name: 'פחם', emoji: '🔥', color: '#334155' },
  diamond: { id: 'diamond', name: 'יהלום', emoji: '💎', color: '#22d3ee' },
  emerald: { id: 'emerald', name: 'אמרלד נדיר', emoji: '💚', color: '#10b981' },
  ruby: { id: 'ruby', name: 'אודם קיסרי', emoji: '❤️', color: '#f43f5e' },
  glow: { id: 'glow', name: 'אבקת זהב', emoji: '✨', color: '#fbbf24' },
  core: { id: 'core', name: 'ליבת מפלצת', emoji: '👾', color: '#a855f7' },
};

export interface PickaxeSpec {
  id: PickaxeTierId;
  name: string;
  power: number;
  color: string;
}

export const PICKAXE_SPECS: Record<PickaxeTierId, PickaxeSpec> = {
  wood_pick: { id: 'wood_pick', name: 'מכוש עץ', power: 1, color: '#d97706' },
  stone_pick: { id: 'stone_pick', name: 'מכוש אבן', power: 2, color: '#94a3b8' },
  diamond_pick: { id: 'diamond_pick', name: 'מכוש יהלום', power: 4, color: '#22d3ee' },
};

export interface SwordSpec {
  id: SwordTierId;
  name: string;
  damage: number;
  reach: number;
  knockback: number;
  bladeColor: string;
  glowColor: string;
}

export const SWORD_SPECS: Record<SwordTierId, SwordSpec> = {
  none: {
    id: 'none',
    name: 'מקל קרב בסיסי',
    damage: 1,
    reach: 2.7,
    knockback: 0.7,
    bladeColor: '#92400e',
    glowColor: '#78350f',
  },
  wood_sword: {
    id: 'wood_sword',
    name: 'חרב עץ',
    damage: 3,
    reach: 3.3,
    knockback: 1.0,
    bladeColor: '#d97706',
    glowColor: '#b45309',
  },
  stone_sword: {
    id: 'stone_sword',
    name: 'חרב אבן',
    damage: 5,
    reach: 3.5,
    knockback: 1.25,
    bladeColor: '#cbd5e1',
    glowColor: '#64748b',
  },
  diamond_sword: {
    id: 'diamond_sword',
    name: 'חרב יהלום',
    damage: 9,
    reach: 3.9,
    knockback: 1.7,
    bladeColor: '#22d3ee',
    glowColor: '#06b6d4',
  },
};

export interface CraftRecipe {
  id: CraftRecipeId;
  name: string;
  category: 'weapon' | 'tool' | 'gear' | 'relic';
  emoji: string;
  description: string;
  ingredients: Partial<InventoryMap>;
  accentColor: string;
}

export const CRAFT_RECIPES: CraftRecipe[] = [
  {
    id: 'wood_sword',
    name: 'חרב עץ',
    category: 'weapon',
    emoji: '🗡️',
    description: 'נזק 3 ❤️ בקרב — קלה להכנה להגנה ראשונית.',
    ingredients: { wood: 2 },
    accentColor: '#d97706',
  },
  {
    id: 'stone_pick',
    name: 'מכוש אבן',
    category: 'tool',
    emoji: '⛏️',
    description: 'מכפיל את מהירות החציבה (×2) בסלעים ועפרות!',
    ingredients: { wood: 2, stone: 4 },
    accentColor: '#94a3b8',
  },
  {
    id: 'stone_sword',
    name: 'חרב אבן',
    category: 'weapon',
    emoji: '⚔️',
    description: 'נזק 5 ❤️ והדף חזק נגד קריפרים ובוסים!',
    ingredients: { wood: 2, stone: 5 },
    accentColor: '#cbd5e1',
  },
  {
    id: 'diamond_pick',
    name: 'מכוש יהלום',
    category: 'tool',
    emoji: '💎',
    description: 'חציבת טורבו (×4) שמנפצת יהלומים, אמרלד ואודם בשניות!',
    ingredients: { wood: 2, diamond: 3, coal: 1 },
    accentColor: '#22d3ee',
  },
  {
    id: 'diamond_sword',
    name: 'חרב יהלום',
    category: 'weapon',
    emoji: '💠',
    description: 'נזק אדיר 9 ❤️ + גל הדף אגדי נגד הבוסים!',
    ingredients: { wood: 2, diamond: 3, glow: 2 },
    accentColor: '#06b6d4',
  },
  {
    id: 'crystal_shield',
    name: 'מגן אבירים',
    category: 'gear',
    emoji: '🛡️',
    description: 'מוסיף +2 ❤️ למד החיים המרבי ומרפא +2 ❤️ מיידית.',
    ingredients: { stone: 4, coal: 2, diamond: 1 },
    accentColor: '#38bdf8',
  },
  {
    id: 'power_crown',
    name: 'כתר האנרגיה',
    category: 'gear',
    emoji: '👑',
    description: 'מגביר מהירות תנועה ב-25% ומוסיף +2 נזק לכל חרב!',
    ingredients: { glow: 3, diamond: 2, emerald: 1 },
    accentColor: '#facc15',
  },
  {
    id: 'heal_potion',
    name: 'שיקוי ריפוי',
    category: 'gear',
    emoji: '🧪',
    description: 'משחזר +3 ❤️ בכל רגע במכרה.',
    ingredients: { glow: 1, coal: 1 },
    accentColor: '#34d399',
  },
  {
    id: 'klonk_relic',
    name: 'לב ליבת הקלונק',
    category: 'relic',
    emoji: '🌟',
    description: 'חפץ־על נדיר המעניק +300 נק׳ וריפוי מלא!',
    ingredients: { emerald: 1, ruby: 1, core: 2 },
    accentColor: '#f43f5e',
  },
];

export interface GearAndInventoryState {
  inventory: InventoryMap;
  pickaxeTier: PickaxeTierId;
  swordTier: SwordTierId;
  hasShield: boolean;
  hasCrown: boolean;
  craftedCounts: Partial<Record<CraftRecipeId, number>>;
  hearts: number;
  maxHearts: number;
  bonusScore: number;
}

export function createStarterInventory(): InventoryMap {
  return {
    wood: 1,
    stone: 0,
    coal: 0,
    diamond: 0,
    emerald: 0,
    ruby: 0,
    glow: 0,
    core: 0,
  };
}

export function createStarterGearState(baseHearts = 5): GearAndInventoryState {
  return {
    inventory: createStarterInventory(),
    pickaxeTier: 'wood_pick',
    swordTier: 'none',
    hasShield: false,
    hasCrown: false,
    craftedCounts: {},
    hearts: baseHearts,
    maxHearts: Math.max(baseHearts, 5),
    bonusScore: 0,
  };
}

export function canCraftRecipe(inventory: InventoryMap, recipeId: CraftRecipeId): boolean {
  const recipe = CRAFT_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return false;
  for (const [resKey, needed] of Object.entries(recipe.ingredients)) {
    const qty = needed ?? 0;
    if ((inventory[resKey as ResourceId] ?? 0) < qty) {
      return false;
    }
  }
  return true;
}

export function craftRecipe(
  state: GearAndInventoryState,
  recipeId: CraftRecipeId
): { ok: boolean; state: GearAndInventoryState; recipe?: CraftRecipe; reason?: string } {
  const recipe = CRAFT_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) {
    return { ok: false, state, reason: 'מתכון לא נמצא' };
  }
  if (!canCraftRecipe(state.inventory, recipeId)) {
    return { ok: false, state, recipe, reason: 'חסרים משאבים ליצירה' };
  }

  const nextInv: InventoryMap = { ...state.inventory };
  for (const [resKey, needed] of Object.entries(recipe.ingredients)) {
    const k = resKey as ResourceId;
    nextInv[k] = Math.max(0, (nextInv[k] ?? 0) - (needed ?? 0));
  }

  let pickaxeTier = state.pickaxeTier;
  let swordTier = state.swordTier;
  let hasShield = state.hasShield;
  let hasCrown = state.hasCrown;
  let maxHearts = state.maxHearts;
  let hearts = state.hearts;
  let bonusScore = state.bonusScore;

  if (recipeId === 'wood_sword' && swordTier === 'none') {
    swordTier = 'wood_sword';
  } else if (recipeId === 'stone_sword' && (swordTier === 'none' || swordTier === 'wood_sword')) {
    swordTier = 'stone_sword';
  } else if (recipeId === 'diamond_sword') {
    swordTier = 'diamond_sword';
  } else if (recipeId === 'stone_pick' && pickaxeTier === 'wood_pick') {
    pickaxeTier = 'stone_pick';
  } else if (recipeId === 'diamond_pick') {
    pickaxeTier = 'diamond_pick';
  } else if (recipeId === 'crystal_shield') {
    if (!hasShield) {
      hasShield = true;
      maxHearts += 2;
    }
    hearts = Math.min(maxHearts, hearts + 2);
  } else if (recipeId === 'power_crown') {
    hasCrown = true;
  } else if (recipeId === 'heal_potion') {
    hearts = Math.min(maxHearts, hearts + 3);
  } else if (recipeId === 'klonk_relic') {
    hearts = maxHearts;
    bonusScore += 300;
  }

  const prevCount = state.craftedCounts[recipeId] ?? 0;
  const nextState: GearAndInventoryState = {
    inventory: nextInv,
    pickaxeTier,
    swordTier,
    hasShield,
    hasCrown,
    craftedCounts: { ...state.craftedCounts, [recipeId]: prevCount + 1 },
    hearts,
    maxHearts,
    bonusScore: bonusScore + 35,
  };

  return { ok: true, state: nextState, recipe };
}

export type QuestKind = 'craft_item' | 'find_rare' | 'defeat_boss';

export interface StageQuest {
  stage: number;
  kind: QuestKind;
  title: string;
  description: string;
  targetLabel: string;
  requiredCount: number;
  progress: number;
  targetRecipeIds?: CraftRecipeId[];
  targetResourceId?: ResourceId;
  bossName?: string;
  bossMaxHp?: number;
}

export function createStageQuest(stageLevel: number): StageQuest {
  const lvl = Math.max(1, Math.floor(stageLevel));
  const pattern = (lvl - 1) % 6;

  if (pattern === 0) {
    return {
      stage: lvl,
      kind: 'craft_item',
      title: 'חשול חרב אבן לקרב',
      description: 'חצבו עצים ואבנים במערה והכינו חרב אבן בשולחן היצירה [C]',
      targetLabel: 'חרב אבן (2 עץ + 5 אבן)',
      requiredCount: 1,
      progress: 0,
      targetRecipeIds: ['stone_sword', 'diamond_sword'],
    };
  }

  if (pattern === 1) {
    return {
      stage: lvl,
      kind: 'defeat_boss',
      title: 'הבסת מלך הקריפרים',
      description: 'אתרו את הבוס מלך הקריפרים בשטח והביסו אותו בעזרת החרב [F]',
      targetLabel: 'מלך הקריפרים',
      requiredCount: 1,
      progress: 0,
      bossName: 'מלך הקריפרים',
      bossMaxHp: 18 + Math.floor(lvl / 2) * 3,
    };
  }

  if (pattern === 2) {
    return {
      stage: lvl,
      kind: 'find_rare',
      title: 'מצוד האמרלד הנדיר',
      description: 'רדו למכרה האבן ומצאו 2 עפרות אמרלד נדיר בצבע ירוק זוהר',
      targetLabel: 'אמרלד נדיר',
      requiredCount: 2,
      progress: 0,
      targetResourceId: 'emerald',
    };
  }

  if (pattern === 3) {
    return {
      stage: lvl,
      kind: 'craft_item',
      title: 'חישול ציוד אגדי',
      description: 'אספו יהלומים ואבקת זהב כדי לחשל חרב יהלום או כתר אנרגיה',
      targetLabel: 'חרב יהלום / כתר אנרגיה',
      requiredCount: 1,
      progress: 0,
      targetRecipeIds: ['diamond_sword', 'power_crown', 'klonk_relic'],
    };
  }

  if (pattern === 4) {
    return {
      stage: lvl,
      kind: 'find_rare',
      title: 'אוצר האודם הקיסרי',
      description: 'חפרו אל המעמקים והשיגו 2 גבישי אודם חוליק קיסרי',
      targetLabel: 'אודם קיסרי',
      requiredCount: 2,
      progress: 0,
      targetResourceId: 'ruby',
    };
  }

  const bossNames = ['טיטאן האובסידיאן', 'קוסם הקלונק האפל', 'קיסר המכרה'];
  const bossName = bossNames[Math.floor((lvl - 1) / 6) % bossNames.length];
  return {
    stage: lvl,
    kind: 'defeat_boss',
    title: `דו־קרב: ${bossName}`,
    description: `הביסו את הבוס ${bossName} (נזהרים ממתקפת הלם וכדורי אש!)`,
    targetLabel: bossName,
    requiredCount: 1,
    progress: 0,
    bossName,
    bossMaxHp: 24 + (lvl - 5) * 4,
  };
}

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
  4: { name: 'עץ אלון', color: '#7c2d12', topColor: '#a16207', hardness: 3, points: 12 },
  5: { name: 'עלים', color: '#16a34a', hardness: 1, points: 5 },
  6: { name: 'עפרת פחם', color: '#334155', topColor: '#0f172a', hardness: 4, points: 20 },
  7: { name: 'יהלום חוליק', color: '#475569', topColor: '#22d3ee', hardness: 5, points: 45, emissive: '#0891b2' },
  8: { name: 'בלוק חוליק זוהר', color: '#f59e0b', topColor: '#fef08a', hardness: 2, points: 25, emissive: '#d97706' },
  9: { name: 'סלע אם (Bedrock)', color: '#0f172a', hardness: 9999, points: 0 },
  10: { name: 'קריסטל המגדלור', color: '#fde047', topColor: '#ffffff', hardness: 3, points: 140, emissive: '#f59e0b' },
  11: { name: 'אמרלד נדיר', color: '#1e293b', topColor: '#10b981', hardness: 5, points: 85, emissive: '#059669' },
  12: { name: 'אודם קיסרי', color: '#4c0519', topColor: '#fb7185', hardness: 6, points: 120, emissive: '#e11d48' },
};

export function getBlockResourceDrops(tile: TileType): Partial<InventoryMap> {
  switch (tile) {
    case 3:
      return { stone: 1 };
    case 4:
      return { wood: 1 };
    case 6:
      return { coal: 1, stone: 1 };
    case 7:
      return { diamond: 1, stone: 1 };
    case 8:
      return { glow: 1 };
    case 10:
      return { glow: 2, diamond: 1 };
    case 11:
      return { emerald: 1, stone: 1 };
    case 12:
      return { ruby: 1, stone: 1 };
    default:
      return {};
  }
}

export interface HotbarSlotItem {
  kind: 'pickaxe' | 'sword' | 'block';
  tile: TileType;
  label: string;
  color: string;
}

export const HOTBAR_ITEMS: HotbarSlotItem[] = [
  { kind: 'pickaxe', tile: 0, label: 'מכוש', color: '#94a3b8' },
  { kind: 'sword', tile: 0, label: 'חרב קרב', color: '#f59e0b' },
  { kind: 'block', tile: 3, label: 'אבן', color: '#64748b' },
  { kind: 'block', tile: 4, label: 'עץ', color: '#7c2d12' },
  { kind: 'block', tile: 2, label: 'אדמה', color: '#854d0e' },
  { kind: 'block', tile: 8, label: 'בלוק זוהר', color: '#fbbf24' },
  { kind: 'block', tile: 7, label: 'יהלום', color: '#22d3ee' },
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
  bossSpawn: VoxelCoord;
  caveEntrance: VoxelCoord;
  stageTarget: number;
  quest: StageQuest;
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

export interface MeleeHitResult {
  hit: boolean;
  damage: number;
  knockbackX: number;
  knockbackZ: number;
  distance: number;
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

export function evaluateSwordSwing(
  playerX: number,
  playerY: number,
  playerZ: number,
  playerYaw: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  reach: number,
  damage: number,
  knockback = 1.1
): MeleeHitResult {
  const dx = targetX - playerX;
  const dz = targetZ - playerZ;
  const dy = Math.abs(targetY - playerY);
  const dist = Math.hypot(dx, dz);

  if (dist > reach || dy > 2.35) {
    return { hit: false, damage: 0, knockbackX: 0, knockbackZ: 0, distance: dist };
  }

  const fwdX = -Math.sin(playerYaw);
  const fwdZ = -Math.cos(playerYaw);
  if (dist < 0.85) {
    const nx = dist > 1e-4 ? dx / dist : fwdX;
    const nz = dist > 1e-4 ? dz / dist : fwdZ;
    return {
      hit: true,
      damage,
      knockbackX: nx * knockback,
      knockbackZ: nz * knockback,
      distance: dist,
    };
  }

  const nx = dx / dist;
  const nz = dz / dist;
  const dot = nx * fwdX + nz * fwdZ;
  if (dot < 0.15) {
    return { hit: false, damage: 0, knockbackX: 0, knockbackZ: 0, distance: dist };
  }

  return {
    hit: true,
    damage,
    knockbackX: nx * knockback,
    knockbackZ: nz * knockback,
    distance: dist,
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

      const distSpawn = Math.hypot(x - spawnX, z - spawnZ);
      if (distSpawn <= 2.6) {
        surf = 5;
      }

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
        } else if (y === surf - 1) {
          setBlock(blocks, x, y, z, 2);
        } else {
          const hash = ((x * 37 + y * 53 + z * 19 + lvl * 29) % 101) / 101;
          if (y === 1 && hash < 0.14) {
            setBlock(blocks, x, y, z, 12); // Imperial Ruby deep ore
          } else if (y <= 2 && hash < 0.26) {
            setBlock(blocks, x, y, z, 11); // Rare Emerald ore
          } else if (y <= 3 && hash < 0.36) {
            setBlock(blocks, x, y, z, 7); // Diamond ore
          } else if (hash < 0.5) {
            setBlock(blocks, x, y, z, 6); // Coal ore
          } else {
            setBlock(blocks, x, y, z, 3); // Stone
          }
        }
      }
    }
  }

  // Carve an accessible stepped mine cave around (11..14, y=2..5, z=6..9) leading to rare underground veins!
  const caveX = 12;
  const caveZ = 7;
  for (let step = 0; step < 4; step++) {
    const cx = caveX - step;
    const minY = Math.max(2, 5 - step);
    for (let cy = minY; cy <= MC3D_SY - 1; cy++) {
      if (step < 2 || cy <= minY + 2) {
        setBlock(blocks, cx, cy, caveZ, 0);
        setBlock(blocks, cx, cy, caveZ + 1, 0);
      }
    }
  }
  // Open underground grotto chamber at y=2..4 around (8..11, 6..9) with visible ore veins
  for (let gx = 8; gx <= 11; gx++) {
    for (let gz = 6; gz <= 9; gz++) {
      for (let gy = 2; gy <= 4; gy++) {
        setBlock(blocks, gx, gy, gz, 0);
      }
    }
  }
  // Rich cave floor & wall ore veins so players can always mine Stone, Coal, Diamond, Emerald, and Ruby!
  setBlock(blocks, 8, 2, 6, 11);
  setBlock(blocks, 9, 2, 6, 11);
  setBlock(blocks, 8, 3, 7, 11);
  setBlock(blocks, 8, 1, 8, 12);
  setBlock(blocks, 9, 1, 9, 12);
  setBlock(blocks, 10, 2, 9, 12);
  setBlock(blocks, 10, 2, 6, 7);
  setBlock(blocks, 11, 2, 6, 7);
  setBlock(blocks, 9, 3, 9, 7);
  setBlock(blocks, 10, 3, 9, 8); // Glowing mine lantern
  setBlock(blocks, 11, 5, 6, 8); // Entrance lantern marker
  setBlock(blocks, 7, 2, 7, 3);
  setBlock(blocks, 7, 3, 7, 3);
  setBlock(blocks, 7, 2, 8, 6);

  // Place scenic oak trees (ensuring >= 5 sturdy trees so Wood recipes are always plentiful)
  const treeSpots: [number, number][] = [
    [4, 5],
    [10, 4],
    [15, 5],
    [9, 18],
    [14, 19],
    [20, 6],
    [20, 18],
    [4, 19],
    [2, 11],
  ];

  for (const [tx, tz] of treeSpots) {
    if (Math.hypot(tx - spawnX, tz - spawnZ) < 3.4) continue;
    if (Math.hypot(tx - beaconX, tz - beaconZ) < 4.2) continue;
    if (Math.hypot(tx - caveX, tz - caveZ) < 2.8) continue;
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

  // Surface stone boulder outcrop near spawn so players immediately discover stone & coal too
  const spawnGround = findSurfaceY(blocks, spawnX, spawnZ);
  setBlock(blocks, spawnX + 3, spawnGround + 1, spawnZ - 2, 3);
  setBlock(blocks, spawnX + 3, spawnGround + 1, spawnZ - 1, 3);
  setBlock(blocks, spawnX + 3, spawnGround + 2, spawnZ - 2, 6);
  setBlock(blocks, spawnX + 4, spawnGround + 1, spawnZ - 2, 8);
  setBlock(blocks, spawnX + 3, spawnGround + 1, spawnZ + 2, 3);

  // Build Golden Beacon Shrine on top of hill at (beaconX, shrineBaseY, beaconZ)
  const shrineBaseY = findSurfaceY(blocks, beaconX, beaconZ);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      setBlock(blocks, beaconX + dx, shrineBaseY, beaconZ + dz, 8);
    }
  }
  const beaconY = shrineBaseY + 1;
  setBlock(blocks, beaconX, beaconY, beaconZ, 10);
  for (let cy = beaconY + 1; cy < MC3D_SY; cy++) {
    setBlock(blocks, beaconX, cy, beaconZ, 0);
  }

  // Guard the shrine with a visible stone/diamond vein pillar nearby
  const bossX = Math.max(2, beaconX - 3);
  const bossZ = beaconZ;
  const bossY = findSurfaceY(blocks, bossX, bossZ) + 1;

  return {
    blocks,
    spawn: { x: spawnX, y: spawnGround + 1, z: spawnZ },
    beacon: { x: beaconX, y: beaconY, z: beaconZ },
    bossSpawn: { x: bossX, y: bossY, z: bossZ },
    caveEntrance: { x: caveX, y: findSurfaceY(blocks, caveX, caveZ) + 1, z: caveZ },
    stageTarget: 8 + (lvl - 1) * 3,
    quest: createStageQuest(lvl),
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

  next.vy = Math.max(-24, next.vy - 22 * dt);

  const candX = Math.max(PLAYER_HALF_W + 0.05, Math.min(MC3D_SX - PLAYER_HALF_W - 0.05, next.x + next.vx * dt));
  if (!overlapsSolid(blocks, candX, next.y, next.z)) {
    next.x = candX;
  } else {
    next.vx = 0;
  }

  const candZ = Math.max(PLAYER_HALF_W + 0.05, Math.min(MC3D_SZ - PLAYER_HALF_W - 0.05, next.z + next.vz * dt));
  if (!overlapsSolid(blocks, next.x, next.y, candZ)) {
    next.z = candZ;
  } else {
    next.vz = 0;
  }

  const candY = next.y + next.vy * dt;
  if (!overlapsSolid(blocks, next.x, candY, next.z)) {
    next.y = candY;
    next.onGround = false;
  } else {
    if (next.vy <= 0) {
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
