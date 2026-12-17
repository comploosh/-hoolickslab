import type {
  HolikAbilityType,
  HolikAccessoryId,
  HolikDef,
  HolikEffectId,
  HolikGameAbility,
  HolikGameId,
  HolikTier,
} from '../types/holik.ts';

export const STARTER_HOLIK_COUNT = 50;
export const SHOP_HOLIK_COUNT = 200;
export const TOTAL_HOLIK_COUNT = STARTER_HOLIK_COUNT + SHOP_HOLIK_COUNT;

export const ALL_GAME_IDS: readonly HolikGameId[] = [
  'minecraft',
  'portal',
  'catcher',
  'slingshot',
  'snake',
  'breakout',
  'space',
  'flappy',
  'dodge',
  'memory',
  'whack',
  'platformer',
  'maze',
  'tower',
  'survivor',
  'simon',
  'math',
  'clicker',
  'dino',
  'duel_hockey',
  'duel_pong',
  'duel_tanks',
  'coop_collect',
] as const;

export const GAME_SHORT_NAMES_HE: Record<HolikGameId, string> = {
  minecraft: 'מיינקראפט חוליקים',
  portal: 'שער החוליקים',
  catcher: 'לוכד החוליקים',
  slingshot: 'קלע החוליק',
  snake: 'נחש החוליקים',
  breakout: 'שובר הבלוקים',
  space: 'מגיני הגלקסיה',
  flappy: 'מעוף החוליק',
  dodge: 'סופת המטאורים',
  memory: 'זיכרון חוליקים',
  whack: 'תפוס ת׳חוליק',
  platformer: 'קפיצת המגדלים',
  maze: 'מבוך הפיקסל',
  tower: 'מגדל הקוביות',
  survivor: 'שורד הזירה',
  simon: 'סימון הזוהר',
  math: 'מרוץ החשבון',
  clicker: 'אימפריית הקליקים',
  dino: 'ריצת החוליק',
  duel_hockey: 'הוקי אוויר זוגי',
  duel_pong: 'פינג־פונג לשניים',
  duel_tanks: 'קרב טנקי החוליק',
  coop_collect: 'מירוץ האספנים 2P',
};

const STARTER_COLORS: readonly {
  name: string;
  base: string;
  accent: string;
  glow: string;
}[] = [
  { name: 'חול זהוב', base: '#fbbf24', accent: '#f59e0b', glow: '#fde68a' },
  { name: 'אמבר מדברי', base: '#f59e0b', accent: '#d97706', glow: '#fcd34d' },
  { name: 'נחושת חמה', base: '#ea580c', accent: '#fb923c', glow: '#fed7aa' },
  { name: 'אפרסק זוהר', base: '#fb923c', accent: '#f97316', glow: '#ffedd5' },
  { name: 'שמש בוקר', base: '#fde047', accent: '#eab308', glow: '#fef08a' },
  { name: 'תכלת שמיים', base: '#38bdf8', accent: '#0284c7', glow: '#bae6fd' },
  { name: 'ציאן קרח', base: '#22d3ee', accent: '#0891b2', glow: '#a5f3fc' },
  { name: 'כחול עמוק', base: '#3b82f6', accent: '#1d4ed8', glow: '#93c5fd' },
  { name: 'אינדיגו לילי', base: '#6366f1', accent: '#4338ca', glow: '#a5b4fc' },
  { name: 'אולטרמרין', base: '#2563eb', accent: '#1e40af', glow: '#bfdbfe' },
  { name: 'סגול לבנדר', base: '#a78bfa', accent: '#7c3aed', glow: '#ddd6fe' },
  { name: 'אמתיסט נקי', base: '#9333ea', accent: '#c084fc', glow: '#e9d5ff' },
  { name: 'ורוד פטל', base: '#ec4899', accent: '#db2777', glow: '#f9a8d4' },
  { name: 'מג׳נטה ניאון', base: '#e879f9', accent: '#c026d3', glow: '#f5d0fe' },
  { name: 'אלמוג רך', base: '#fb7185', accent: '#e11d48', glow: '#fecdd3' },
  { name: 'אודם קלאסי', base: '#ef4444', accent: '#b91c1c', glow: '#fca5a5' },
  { name: 'דובדבן חי', base: '#f43f5e', accent: '#be123c', glow: '#fda4af' },
  { name: 'אזמרגד צלול', base: '#10b981', accent: '#047857', glow: '#6ee7b7' },
  { name: 'מנטה רעננה', base: '#34d399', accent: '#059669', glow: '#a7f3d0' },
  { name: 'לים תוסס', base: '#84cc16', accent: '#4d7c0f', glow: '#bef264' },
  { name: 'טורקיז ים', base: '#14b8a6', accent: '#0f766e', glow: '#5eead4' },
  { name: 'פיסטוק בהיר', base: '#a3e635', accent: '#65a30d', glow: '#d9f99d' },
  { name: 'פנינה לבנה', base: '#f1f5f9', accent: '#cbd5e1', glow: '#ffffff' },
  { name: 'כסף מטאלי', base: '#cbd5e1', accent: '#64748b', glow: '#f8fafc' },
  { name: 'בז׳ חוף', base: '#fde68a', accent: '#d97706', glow: '#fef3c7' },
];

function createStarterHoliks(): HolikDef[] {
  const starters: HolikDef[] = [];
  for (let i = 0; i < STARTER_HOLIK_COUNT; i++) {
    const num = i + 1;
    const palette = STARTER_COLORS[i % STARTER_COLORS.length];
    const variantSuffix = i >= STARTER_COLORS.length ? ' (דגם ב׳)' : '';
    const isBVariant = i >= STARTER_COLORS.length;
    starters.push({
      id: `starter_${num}`,
      index: num,
      name: `${palette.name}${variantSuffix}`,
      description: 'חוליק פתיחה חינמי מהמעבדה הבסיסית — מראה נקי וקלאסי לבמה הראשית.',
      tier: 'starter',
      isStarter: true,
      price: 0,
      baseColor: isBVariant ? palette.accent : palette.base,
      accentColor: isBVariant ? palette.base : palette.accent,
      glowColor: palette.glow,
      accessory: 'none',
      effect: 'solid',
      abilities: [], // Starter free Holiks intentionally have NO game abilities
    });
  }
  return starters;
}

interface SignatureShopSeed {
  name: string;
  description: string;
  baseColor: string;
  accentColor: string;
  glowColor: string;
  accessory: HolikAccessoryId;
  effect: HolikEffectId;
}

const FEATURED_SHOP_HOLIKS: readonly SignatureShopSeed[] = [
  {
    name: 'קפטן רטייה הפיראט',
    description: 'חוליק שודדי ים אמיץ עם רטיית פיראטים קלאסית וניצוץ זהב.',
    baseColor: '#dc2626',
    accentColor: '#fbbf24',
    glowColor: '#fde047',
    accessory: 'pirate_eyepatch',
    effect: 'solid',
  },
  {
    name: 'זיקית הכרומה (משנה צבעים)',
    description: 'חוליק קסום שמחליף צבעי קשת בזמן אמת על הבמה ובכל משחק.',
    baseColor: '#ec4899',
    accentColor: '#22d3ee',
    glowColor: '#f0abfc',
    accessory: 'none',
    effect: 'color_shift',
  },
  {
    name: 'סטייליסט משקפי השמש',
    description: 'קול במיוחד עם משקפי שמש כהים והשתקפות אלכסונית.',
    baseColor: '#f59e0b',
    accentColor: '#0f172a',
    glowColor: '#fef08a',
    accessory: 'sunglasses',
    effect: 'solar_flare',
  },
  {
    name: 'שוליית הקוסם',
    description: 'חובש כובע קוסמים כחול זרוע כוכבים זוהרים.',
    baseColor: '#6366f1',
    accentColor: '#eab308',
    glowColor: '#c4b5fd',
    accessory: 'wizard_hat',
    effect: 'aurora_pulse',
  },
  {
    name: 'נינג׳ת הסערה',
    description: 'סרט מצח אדום ונוכחות חשמלית מהירה.',
    baseColor: '#334155',
    accentColor: '#ef4444',
    glowColor: '#38bdf8',
    accessory: 'ninja_band',
    effect: 'electric_sparks',
  },
  {
    name: 'די.ג׳יי ביט',
    description: 'אוזניות סטודיו זוהרות ופעימות צבע קצביות.',
    baseColor: '#06b6d4',
    accentColor: '#a855f7',
    glowColor: '#67e8f9',
    accessory: 'headphones',
    effect: 'color_shift',
  },
  {
    name: 'נסיך הכתר',
    description: 'כתר זהב מלכותי משובץ אבני חן.',
    baseColor: '#eab308',
    accentColor: '#be123c',
    glowColor: '#fef08a',
    accessory: 'crown',
    effect: 'solar_flare',
  },
  {
    name: 'סייר סייבר-ויזור',
    description: 'משקף לייזר עתידני ומרכז גבישי זוהר.',
    baseColor: '#0ea5e9',
    accentColor: '#22d3ee',
    glowColor: '#7dd3fc',
    accessory: 'cyber_visor',
    effect: 'pixel_glitch',
  },
  {
    name: 'חוליק הלבה הבוערת',
    description: 'ליבת מאגמה לוהטת עם גיצים כתומים.',
    baseColor: '#ea580c',
    accentColor: '#7f1d1d',
    glowColor: '#fdba74',
    accessory: 'devil_horns',
    effect: 'lava_core',
  },
  {
    name: 'שומר הכפור',
    description: 'גביש קרח צפוני עם הילת זוהר קוטבי.',
    baseColor: '#67e8f9',
    accentColor: '#0284c7',
    glowColor: '#e0f2fe',
    accessory: 'angel_halo',
    effect: 'icy_crystal',
  },
];

const SHOP_PREFIXES_HE = [
  'נוצץ',
  'מגיסטר',
  'רעם',
  'ספקטרל',
  'קוונטום',
  'טורבו',
  'פלזמה',
  'מטאור',
  'אורורה',
  'כרונוס',
  'קיבר',
  'רובי',
  'ספיר',
  'גלקסי',
  'טיטאן',
  'לפיד',
  'צל',
  'ברק',
  'גלים',
  'קריסטל',
];

const SHOP_NOUNS_HE: { accessory: HolikAccessoryId; label: string }[] = [
  { accessory: 'pirate_eyepatch', label: 'שודד ים' },
  { accessory: 'crown', label: 'קיסר' },
  { accessory: 'sunglasses', label: 'כוכב' },
  { accessory: 'cyber_visor', label: 'סייבורג' },
  { accessory: 'wizard_hat', label: 'מכשף' },
  { accessory: 'angel_halo', label: 'שמיימי' },
  { accessory: 'devil_horns', label: 'שאול' },
  { accessory: 'ninja_band', label: 'צללית' },
  { accessory: 'headphones', label: 'אקוסטי' },
  { accessory: 'wings', label: 'מכונף' },
  { accessory: 'goggles', label: 'ממציא' },
  { accessory: 'leaf_sprout', label: 'יער' },
  { accessory: 'antenna', label: 'חללי' },
  { accessory: 'shield_crest', label: 'אביר' },
  { accessory: 'star_badge', label: 'גנרל' },
  { accessory: 'none', label: 'טהור' },
];

const SHOP_EFFECTS_POOL: { effect: HolikEffectId; label: string }[] = [
  { effect: 'color_shift', label: 'מחליף צבעים חי' },
  { effect: 'galaxy_swirl', label: 'סחרור גלקטי' },
  { effect: 'electric_sparks', label: 'ניצוצות מתח' },
  { effect: 'lava_core', label: 'ליבת מאגמה' },
  { effect: 'icy_crystal', label: 'פיאות קרח' },
  { effect: 'aurora_pulse', label: 'זוהר צפוני' },
  { effect: 'pixel_glitch', label: 'שבירת פיקסל' },
  { effect: 'solar_flare', label: 'הילת שמש' },
  { effect: 'shadow_mist', label: 'ערפל צללים' },
  { effect: 'solid', label: 'ברק מלוטש' },
];

const SHOP_COLOR_COMBOS = [
  { base: '#f43f5e', accent: '#fbbf24', glow: '#fecdd3' },
  { base: '#0ea5e9', accent: '#6366f1', glow: '#bae6fd' },
  { base: '#10b981', accent: '#22d3ee', glow: '#a7f3d0' },
  { base: '#a855f7', accent: '#ec4899', glow: '#f3e8ff' },
  { base: '#eab308', accent: '#ea580c', glow: '#fef08a' },
  { base: '#14b8a6', accent: '#3b82f6', glow: '#99f6e4' },
  { base: '#ef4444', accent: '#f97316', glow: '#fca5a5' },
  { base: '#6366f1', accent: '#22d3ee', glow: '#c7d2fe' },
  { base: '#84cc16', accent: '#06b6d4', glow: '#d9f99d' },
  { base: '#e11d48', accent: '#7c3aed', glow: '#fda4af' },
  { base: '#2563eb', accent: '#f59e0b', glow: '#93c5fd' },
  { base: '#db2777', accent: '#fb7185', glow: '#fbcfe8' },
];

const ABILITY_TYPES_FOR_GAME: Record<HolikGameId, HolikAbilityType[]> = {
  minecraft: ['mining_yield', 'speed_boost', 'shield_charge', 'klonk_bonus'],
  portal: ['bonus_time', 'magnet_range', 'score_boost', 'klonk_bonus'],
  catcher: ['magnet_range', 'extra_life', 'score_boost', 'speed_boost'],
  slingshot: ['power_shot', 'score_boost', 'klonk_bonus'],
  snake: ['score_boost', 'bonus_time', 'shield_charge'],
  breakout: ['power_shot', 'magnet_range', 'extra_life', 'score_boost'],
  space: ['power_shot', 'shield_charge', 'speed_boost', 'score_boost'],
  flappy: ['shield_charge', 'score_boost', 'klonk_bonus'],
  dodge: ['speed_boost', 'shield_charge', 'extra_life', 'score_boost'],
  memory: ['bonus_time', 'score_boost', 'klonk_bonus'],
  whack: ['score_boost', 'bonus_time', 'speed_boost'],
  platformer: ['speed_boost', 'extra_life', 'score_boost'],
  maze: ['speed_boost', 'bonus_time', 'score_boost'],
  tower: ['score_boost', 'magnet_range', 'klonk_bonus'],
  survivor: ['power_shot', 'speed_boost', 'shield_charge', 'extra_life'],
  simon: ['bonus_time', 'score_boost', 'klonk_bonus'],
  math: ['bonus_time', 'score_boost', 'klonk_bonus'],
  clicker: ['power_shot', 'score_boost', 'klonk_bonus'],
  dino: ['shield_charge', 'speed_boost', 'score_boost'],
  duel_hockey: ['speed_boost', 'power_shot', 'klonk_bonus'],
  duel_pong: ['speed_boost', 'magnet_range', 'klonk_bonus'],
  duel_tanks: ['power_shot', 'shield_charge', 'speed_boost'],
  coop_collect: ['speed_boost', 'magnet_range', 'klonk_bonus'],
};

function formatAbilityLabel(type: HolikAbilityType, val: number): string {
  switch (type) {
    case 'score_boost':
      return `+${val}% ניקוד`;
    case 'speed_boost':
      return `+${val}% זריזות`;
    case 'magnet_range':
      return `+${val}% טווח מגנט`;
    case 'bonus_time':
      return `+${val} שנ׳ זמן`;
    case 'extra_life':
      return `+${val} חיים`;
    case 'power_shot':
      return `+${val}% עוצמה`;
    case 'mining_yield':
      return `+${val}% תפוקת חציבה`;
    case 'klonk_bonus':
      return `+${val}% בונוס קלונקים`;
    case 'shield_charge':
      return `+${val} מגן`;
  }
}

function getTierForShopOffset(offset: number): HolikTier {
  if (offset < 45) return 'common';
  if (offset < 95) return 'rare';
  if (offset < 145) return 'epic';
  if (offset < 182) return 'legendary';
  return 'mythic';
}

/**
 * Computes a gradual, non-strictly-monotonic number of affected games:
 * rises smoothly with shop index / price tier without every single consecutive Holik
 * mechanically having more games than its immediate predecessor.
 */
function getGradualGameCount(shopOffset: number): number {
  // Smooth base band (1 up to ~10 across 200 items, peaking up to 14 at the very end)
  const band = Math.floor((shopOffset / 199) * 8);
  // Natural stepped wave: [-1, 0, +1, 0, +1, -1, 0]
  const wavePattern = [0, 0, 1, 0, 1, -1, 0, 1, -1, 0];
  const wave = wavePattern[shopOffset % wavePattern.length];
  let count = 1 + band + wave;
  if (shopOffset >= 190) {
    count = Math.max(count, 9 + ((shopOffset % 3 === 0) ? 2 : 0));
  }
  return Math.max(1, Math.min(ALL_GAME_IDS.length, count));
}

function buildAbilitiesForShopHolik(shopOffset: number, price: number): HolikGameAbility[] {
  const gameCount = getGradualGameCount(shopOffset);
  // Deterministic rotation so consecutive Holiks specialize in different games (including Minecraft!)
  const startOffset = (shopOffset * 7 + Math.floor(shopOffset / 5) * 3) % ALL_GAME_IDS.length;
  const strengthRatio = Math.min(1, price / 680);

  const abilities: HolikGameAbility[] = [];
  for (let g = 0; g < gameCount; g++) {
    const gameIdx = (startOffset + g * 3) % ALL_GAME_IDS.length;
    const gameId = ALL_GAME_IDS[gameIdx];
    const pool = ABILITY_TYPES_FOR_GAME[gameId];
    const abilityType = pool[(shopOffset + g) % pool.length];

    let value: number;
    if (abilityType === 'extra_life' || abilityType === 'shield_charge') {
      value = price >= 480 ? 2 : 1;
    } else if (abilityType === 'bonus_time') {
      value = Math.round(4 + strengthRatio * 14);
    } else if (abilityType === 'klonk_bonus') {
      value = Math.round(10 + strengthRatio * 45);
    } else {
      value = Math.round(12 + strengthRatio * 55 + ((shopOffset % 4) * 2));
    }

    abilities.push({
      gameId,
      abilityType,
      value,
      label: formatAbilityLabel(abilityType, value),
    });
  }
  return abilities;
}

function createShopHoliks(): HolikDef[] {
  const items: HolikDef[] = [];
  for (let offset = 0; offset < SHOP_HOLIK_COUNT; offset++) {
    const globalIndex = STARTER_HOLIK_COUNT + offset + 1; // 51..250
    const tier = getTierForShopOffset(offset);
    // Smooth price ramp from 15 Klonks up to 680 Klonks with small organic increments
    const rawPrice = 15 + Math.floor(Math.pow(offset / 199, 1.35) * 665);
    const price = Math.max(15, Math.round(rawPrice / 5) * 5);

    const featured = FEATURED_SHOP_HOLIKS[offset];
    const prefix = SHOP_PREFIXES_HE[offset % SHOP_PREFIXES_HE.length];
    const noun = SHOP_NOUNS_HE[(offset * 3 + Math.floor(offset / 16)) % SHOP_NOUNS_HE.length];
    const eff = SHOP_EFFECTS_POOL[(offset + Math.floor(offset / 10)) % SHOP_EFFECTS_POOL.length];
    const colors = SHOP_COLOR_COMBOS[(offset * 5) % SHOP_COLOR_COMBOS.length];

    const name = featured ? featured.name : `${prefix} ${noun.label} #${globalIndex}`;
    const accessory = featured ? featured.accessory : noun.accessory;
    const effect = featured ? featured.effect : eff.effect;
    const baseColor = featured ? featured.baseColor : colors.base;
    const accentColor = featured ? featured.accentColor : colors.accent;
    const glowColor = featured ? featured.glowColor : colors.glow;

    const abilities = buildAbilitiesForShopHolik(offset, price);
    const description = featured
      ? featured.description
      : `חוליק ${noun.label} מדגם ${prefix} עם אפקט ${eff.label}, המעניק יתרון ב-${abilities.length} משחקים.`;

    items.push({
      id: `holik_${globalIndex}`,
      index: globalIndex,
      name,
      description,
      tier,
      isStarter: false,
      price,
      baseColor,
      accentColor,
      glowColor,
      accessory,
      effect,
      abilities,
    });
  }
  return items;
}

export const STARTER_HOLIKS: readonly HolikDef[] = createStarterHoliks();
export const SHOP_HOLIKS: readonly HolikDef[] = createShopHoliks();
export const ALL_HOLIKS: readonly HolikDef[] = [...STARTER_HOLIKS, ...SHOP_HOLIKS];

const HOLIK_BY_ID = new Map<string, HolikDef>(ALL_HOLIKS.map((h) => [h.id, h]));

export function getHolikById(id: string | null | undefined): HolikDef {
  if (id) {
    const found = HOLIK_BY_ID.get(id);
    if (found) return found;
  }
  return STARTER_HOLIKS[0];
}

export const TIER_LABELS_HE: Record<HolikTier, string> = {
  starter: 'פתיחה חינם',
  common: 'נפוץ',
  rare: 'נדיר',
  epic: 'אפי',
  legendary: 'אגדי',
  mythic: 'מיתולוגי',
};
