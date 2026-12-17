export type ToolId = 'spawn' | 'attract' | 'repel' | 'vortex';

export type TabId =
  | 'sandbox'
  | 'clickode'
  | 'presets'
  | 'articles'
  | 'microscope'
  | 'history'
  | 'games'
  | 'ai'
  | 'admin';

export type HolikSpeciesId = 'aurum' | 'vortex' | 'umbra';

export type HolikGameId =
  | 'minecraft'
  | 'portal'
  | 'catcher'
  | 'slingshot'
  | 'snake'
  | 'breakout'
  | 'space'
  | 'flappy'
  | 'dodge'
  | 'memory'
  | 'whack'
  | 'platformer'
  | 'maze'
  | 'tower'
  | 'survivor'
  | 'simon'
  | 'math'
  | 'clicker'
  | 'dino'
  | 'duel_hockey'
  | 'duel_pong'
  | 'duel_tanks'
  | 'coop_collect';

export type HolikTier = 'starter' | 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

export type HolikAccessoryId =
  | 'none'
  | 'pirate_eyepatch'
  | 'crown'
  | 'sunglasses'
  | 'cyber_visor'
  | 'wizard_hat'
  | 'angel_halo'
  | 'devil_horns'
  | 'ninja_band'
  | 'headphones'
  | 'wings'
  | 'goggles'
  | 'leaf_sprout'
  | 'antenna'
  | 'shield_crest'
  | 'star_badge';

export type HolikEffectId =
  | 'solid'
  | 'color_shift'
  | 'galaxy_swirl'
  | 'electric_sparks'
  | 'lava_core'
  | 'icy_crystal'
  | 'aurora_pulse'
  | 'pixel_glitch'
  | 'solar_flare'
  | 'shadow_mist';

export type HolikAbilityType =
  | 'score_boost'
  | 'speed_boost'
  | 'magnet_range'
  | 'bonus_time'
  | 'extra_life'
  | 'power_shot'
  | 'mining_yield'
  | 'klonk_bonus'
  | 'shield_charge';

export interface HolikGameAbility {
  gameId: HolikGameId;
  abilityType: HolikAbilityType;
  value: number;
  label: string;
}

export interface HolikDef {
  id: string;
  index: number;
  name: string;
  description: string;
  tier: HolikTier;
  isStarter: boolean;
  price: number;
  baseColor: string;
  accentColor: string;
  glowColor: string;
  accessory: HolikAccessoryId;
  effect: HolikEffectId;
  abilities: HolikGameAbility[];
}

export interface HolikParticle {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  holikDefId: string;
  bornAt: number;
  blinkTimer: number;
  speciesId: HolikSpeciesId;
  subspeciesName: string;
  subspeciesLatin: string;
  scientificName: string;
  ageDays: number;
  holikCode: string;
}

export type ClickodeCommandId =
  | 'spawnN'
  | 'deleteN'
  | 'rainN'
  | 'setSize'
  | 'clearAll'
  | 'burst'
  | 'swirl'
  | 'gather'
  | 'jumpUp'
  | 'setG'
  | 'flipG'
  | 'ifThen'
  | 'wait'
  | 'repeatPrev'
  | 'toggleEyes'
  | 'setTrail'
  | 'playNote';

export type IfConditionId =
  | 'count_gt'
  | 'count_lt'
  | 'gravity_zero'
  | 'gravity_neg'
  | 'eyes_on';

export type IfActionId =
  | 'burst'
  | 'swirl'
  | 'gather'
  | 'delete20'
  | 'spawn30'
  | 'flipG'
  | 'setG0'
  | 'clearAll';

export interface ClickodeBlock {
  cmd: ClickodeCommandId;
  num?: number;
  cond?: IfConditionId;
  thenCmd?: IfActionId;
}

export interface ClickodeTemplate {
  id: string;
  name: string;
  description: string;
  program: ClickodeBlock[];
}

export interface SavedClickodeScript {
  id: string;
  name: string;
  createdAt: number;
  program: ClickodeBlock[];
}

export interface AcademicArticle {
  id: string;
  title: string;
  author: string;
  institution: string;
  year: string;
  journal: string;
  doi: string;
  abstract: string;
  methodology: string;
  findings: string;
  conclusions: string;
}

export interface LectureQuote {
  id: string;
  quote: string;
  speaker: string;
  role: string;
  place: string;
  year: string;
}

export interface HistoryBattleEra {
  id: string;
  eraOrder: string;
  eraTitle: string;
  dynastyName: string;
  yearsSpan: string;
  battleTitle: string;
  horrorThreat: string;
  chronicle: string;
  casualtiesNote: string;
  turningPoint: string;
  videoPrompt: string;
  battleColors: {
    holik: string;
    enemy: string;
    accent: string;
  };
}

export interface SiteUser {
  id: string;
  username: string;
  createdAt: string;
  klonks: number;
  unlockedHolikIds: string[];
  activeHolikId: string;
  totalLogins: number;
  lastLoginAt: string | null;
}

export interface UserSessionLog {
  id: string;
  userId: string;
  username: string;
  loginAt: string;
  lastSeenAt: string;
  logoutAt: string | null;
  durationSeconds: number;
  isActive: boolean;
}

export interface AdminUserSummary {
  id: string;
  username: string;
  createdAt: string;
  klonks: number;
  unlockedCount: number;
  activeHolikId: string;
  totalLogins: number;
  totalTimeSeconds: number;
  lastLoginAt: string | null;
  isOnline: boolean;
  currentSessionSeconds: number;
  sessions: UserSessionLog[];
}

export interface CustomArticleRecord extends AcademicArticle {
  createdAt: string;
  createdBy: string;
}

export interface SiteAnnouncement {
  message: string;
  updatedAt: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'model' | 'error';
  text: string;
}

export interface AdminOverviewData {
  stats: {
    totalUsers: number;
    onlineUsers: number;
    totalKlonksInEconomy: number;
    totalSessions: number;
    customArticlesCount: number;
  };
  users: AdminUserSummary[];
  recentSessions: UserSessionLog[];
  customArticles: CustomArticleRecord[];
  announcement: SiteAnnouncement | null;
}
