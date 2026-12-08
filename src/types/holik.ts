export type TabId =
  | 'sandbox'
  | 'clickode'
  | 'presets'
  | 'articles'
  | 'microscope'
  | 'history'
  | 'games'
  | 'ai';

export type ToolId = 'spawn' | 'attract' | 'repel' | 'vortex';

export type PaletteId = 'sand' | 'cyber' | 'ocean' | 'sunset' | 'rainbow';

export type HolikSpeciesId = 'aurum' | 'vortex' | 'umbra';

export interface HolikParticle {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  paletteType: PaletteId;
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
  | 'wait'
  | 'ifThen'
  | 'repeatPrev'
  | 'palette'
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
  | 'palette'
  | 'flipG'
  | 'setG0'
  | 'clearAll';

export interface ClickodeBlock {
  cmd: ClickodeCommandId;
  num?: number;
  cond?: IfConditionId;
  thenCmd?: IfActionId;
}

export interface SavedClickodeScript {
  id: string;
  name: string;
  createdAt: number;
  program: ClickodeBlock[];
}

export interface ClickodeTemplate {
  id: string;
  name: string;
  description: string;
  program: ClickodeBlock[];
}

export interface AcademicArticle {
  id: string;
  title: string;
  journal: string;
  author: string;
  institution: string;
  year: string;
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

export interface AiChatMessage {
  id: string;
  role: 'user' | 'model' | 'error';
  text: string;
}
