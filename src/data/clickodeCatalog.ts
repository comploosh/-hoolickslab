import type {
  ClickodeBlock,
  ClickodeCommandId,
  ClickodeTemplate,
  IfActionId,
  IfConditionId,
  PaletteId,
} from '../types/holik';

export const PALETTES: Record<PaletteId, string[]> = {
  sand: ['#fde68a', '#fbbf24', '#f59e0b', '#fb923c', '#f97316'],
  cyber: ['#22d3ee', '#818cf8', '#e879f9', '#f472b6', '#38bdf8'],
  ocean: ['#7dd3fc', '#38bdf8', '#3b82f6', '#6366f1', '#a5f3fc'],
  sunset: ['#fda4af', '#fb7185', '#f97316', '#facc15', '#c084fc'],
  rainbow: ['#34d399', '#fbbf24', '#f472b6', '#60a5fa', '#a78bfa'],
};

export const PALETTE_LABELS: Record<PaletteId, string> = {
  sand: 'חול זהב',
  cyber: 'ניאון סייבר',
  ocean: 'אוקיינוס',
  sunset: 'שקיעה',
  rainbow: 'קשת',
};

export const TRAIL_ALPHAS: Record<number, number> = {
  1: 0.55,
  2: 0.35,
  3: 0.22,
  4: 0.12,
  5: 0.06,
};

export const TRAIL_LABELS: Record<number, string> = {
  1: 'קצר',
  2: 'עדין',
  3: 'בינוני',
  4: 'ארוך',
  5: 'זוהר מאוד',
};

export interface CommandMeta {
  category: 'holikim' | 'physics' | 'logic' | 'style';
  shortLabel: string;
  prefix?: string;
  suffix?: string;
  label?: string;
  defaultNum?: number;
  min?: number;
  max?: number;
  step?: number;
  isIf?: boolean;
  color: string;
  btnColor: string;
  icon: string;
}

export const COMMAND_CATALOG: Record<ClickodeCommandId, CommandMeta> = {
  spawnN: {
    category: 'holikim',
    shortLabel: '+ צור [N] חוליקים',
    prefix: 'צור',
    suffix: 'חוליקים',
    defaultNum: 30,
    min: 1,
    max: 200,
    step: 5,
    color: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
    btnColor: 'bg-amber-500/15 border-amber-500/30 text-amber-300 hover:bg-amber-500/25',
    icon: '✨',
  },
  deleteN: {
    category: 'holikim',
    shortLabel: '+ מחק [N] חוליקים',
    prefix: 'מחק',
    suffix: 'חוליקים',
    defaultNum: 15,
    min: 1,
    max: 450,
    step: 5,
    color: 'border-rose-500/40 bg-rose-500/10 text-rose-200',
    btnColor: 'bg-rose-500/15 border-rose-500/30 text-rose-300 hover:bg-rose-500/25',
    icon: '🗑️',
  },
  rainN: {
    category: 'holikim',
    shortLabel: '+ גשם [N] חוליקים',
    prefix: 'גשם של',
    suffix: 'חוליקים',
    defaultNum: 40,
    min: 1,
    max: 200,
    step: 5,
    color: 'border-sky-500/40 bg-sky-500/10 text-sky-200',
    btnColor: 'bg-sky-500/15 border-sky-500/30 text-sky-300 hover:bg-sky-500/25',
    icon: '🌧️',
  },
  setSize: {
    category: 'holikim',
    shortLabel: '+ גודל [N]',
    prefix: 'קבע גודל חוליק ל-',
    suffix: '',
    defaultNum: 9,
    min: 2,
    max: 18,
    step: 1,
    color: 'border-amber-500/40 bg-amber-500/10 text-amber-100',
    btnColor: 'bg-amber-500/15 border-amber-500/30 text-amber-200 hover:bg-amber-500/25',
    icon: '🔎',
  },
  clearAll: {
    category: 'holikim',
    shortLabel: '+ נקה במה',
    label: 'נקה את כל הבמה',
    color: 'border-slate-500/40 bg-slate-700/30 text-slate-200',
    btnColor: 'bg-slate-700/40 border-slate-600/50 text-slate-200 hover:bg-slate-700/60',
    icon: '🧹',
  },
  burst: {
    category: 'physics',
    shortLabel: '+ פיצוץ [N]',
    prefix: 'פיצוץ בעוצמה',
    suffix: '',
    defaultNum: 10,
    min: 1,
    max: 30,
    step: 1,
    color: 'border-indigo-500/40 bg-indigo-500/10 text-indigo-200',
    btnColor: 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300 hover:bg-indigo-500/25',
    icon: '🎆',
  },
  swirl: {
    category: 'physics',
    shortLabel: '+ מערבולת [N]',
    prefix: 'מערבולת בעוצמה',
    suffix: '',
    defaultNum: 5,
    min: 1,
    max: 20,
    step: 1,
    color: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200',
    btnColor: 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/25',
    icon: '🌀',
  },
  gather: {
    category: 'physics',
    shortLabel: '+ אסוף למרכז [N]',
    prefix: 'אסוף למרכז בעוצמה',
    suffix: '',
    defaultNum: 7,
    min: 1,
    max: 20,
    step: 1,
    color: 'border-pink-500/40 bg-pink-500/10 text-pink-200',
    btnColor: 'bg-pink-500/15 border-pink-500/30 text-pink-300 hover:bg-pink-500/25',
    icon: '🧲',
  },
  jumpUp: {
    category: 'physics',
    shortLabel: '+ קפיצה למעלה [N]',
    prefix: 'קפיצה למעלה בעוצמה',
    suffix: '',
    defaultNum: 10,
    min: 1,
    max: 30,
    step: 1,
    color: 'border-teal-500/40 bg-teal-500/10 text-teal-200',
    btnColor: 'bg-teal-500/15 border-teal-500/30 text-teal-300 hover:bg-teal-500/25',
    icon: '⬆️',
  },
  setG: {
    category: 'physics',
    shortLabel: '+ קבע כבידה [N]',
    prefix: 'קבע כבידה ל-',
    suffix: '',
    defaultNum: 0,
    min: -0.5,
    max: 0.5,
    step: 0.05,
    color: 'border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-200',
    btnColor: 'bg-fuchsia-500/15 border-fuchsia-500/30 text-fuchsia-300 hover:bg-fuchsia-500/25',
    icon: '🪐',
  },
  flipG: {
    category: 'physics',
    shortLabel: '+ הפוך כבידה',
    label: 'הפוך כבידה',
    color: 'border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-100',
    btnColor: 'bg-fuchsia-500/15 border-fuchsia-500/30 text-fuchsia-200 hover:bg-fuchsia-500/25',
    icon: '🙃',
  },
  ifThen: {
    category: 'logic',
    shortLabel: '+ אם [] אז []',
    isIf: true,
    defaultNum: 50,
    min: 0,
    max: 450,
    step: 5,
    color: 'border-violet-500/50 bg-violet-500/15 text-violet-200',
    btnColor: 'bg-violet-500/20 border-violet-400/40 text-violet-200 hover:bg-violet-500/30',
    icon: '🔀',
  },
  wait: {
    category: 'logic',
    shortLabel: '+ חכה [N] שניות',
    prefix: 'חכה',
    suffix: 'שניות',
    defaultNum: 1,
    min: 0.1,
    max: 20,
    step: 0.2,
    color: 'border-orange-500/40 bg-orange-500/10 text-orange-200',
    btnColor: 'bg-orange-500/15 border-orange-500/30 text-orange-300 hover:bg-orange-500/25',
    icon: '⏳',
  },
  repeatPrev: {
    category: 'logic',
    shortLabel: '+ חזור על הקודם [N]×',
    prefix: 'חזור על הקודם',
    suffix: 'פעמים',
    defaultNum: 2,
    min: 1,
    max: 10,
    step: 1,
    color: 'border-lime-500/40 bg-lime-500/10 text-lime-200',
    btnColor: 'bg-lime-500/15 border-lime-500/30 text-lime-300 hover:bg-lime-500/25',
    icon: '🔁',
  },
  palette: {
    category: 'style',
    shortLabel: '+ החלף צבעים',
    label: 'החלף פלטת צבעים',
    color: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200',
    btnColor: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25',
    icon: '🎨',
  },
  toggleEyes: {
    category: 'style',
    shortLabel: '+ החלף עיניים',
    label: 'החלף מצב עיניים',
    color: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100',
    btnColor: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200 hover:bg-emerald-500/25',
    icon: '👀',
  },
  setTrail: {
    category: 'style',
    shortLabel: '+ שובל זוהר [N]',
    prefix: 'קבע שובל זוהר ל-',
    suffix: '',
    defaultNum: 4,
    min: 1,
    max: 5,
    step: 1,
    color: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-100',
    btnColor: 'bg-cyan-500/15 border-cyan-500/30 text-cyan-200 hover:bg-cyan-500/25',
    icon: '🌠',
  },
  playNote: {
    category: 'style',
    shortLabel: '+ נגן צליל [N]Hz',
    prefix: 'נגן צליל',
    suffix: 'הרץ',
    defaultNum: 523,
    min: 150,
    max: 1500,
    step: 20,
    color: 'border-yellow-500/40 bg-yellow-500/10 text-yellow-200',
    btnColor: 'bg-yellow-500/15 border-yellow-500/30 text-yellow-200 hover:bg-yellow-500/25',
    icon: '🎵',
  },
};

export const IF_CONDITIONS: { id: IfConditionId; label: string; hasNum: boolean }[] = [
  { id: 'count_gt', label: 'חוליקים >', hasNum: true },
  { id: 'count_lt', label: 'חוליקים <', hasNum: true },
  { id: 'gravity_zero', label: 'כבידה = 0', hasNum: false },
  { id: 'gravity_neg', label: 'כבידה הפוכה', hasNum: false },
  { id: 'eyes_on', label: 'עיניים פעילות', hasNum: false },
];

export const IF_ACTIONS: { id: IfActionId; label: string }[] = [
  { id: 'burst', label: 'פיצוץ אנרגיה' },
  { id: 'swirl', label: 'סחרור מערבולת' },
  { id: 'gather', label: 'אסוף למרכז' },
  { id: 'delete20', label: 'מחק 20 חוליקים' },
  { id: 'spawn30', label: 'צור 30 חוליקים' },
  { id: 'palette', label: 'החלף צבעים' },
  { id: 'flipG', label: 'הפוך כבידה' },
  { id: 'setG0', label: 'אפס כבידה' },
  { id: 'clearAll', label: 'נקה במה' },
];

export function makeBlock(cmd: ClickodeCommandId): ClickodeBlock {
  const meta = COMMAND_CATALOG[cmd];
  const block: ClickodeBlock = { cmd };
  if (meta.defaultNum !== undefined) block.num = meta.defaultNum;
  if (meta.isIf) {
    block.cond = 'count_gt';
    block.thenCmd = 'burst';
  }
  return block;
}

export const DEFAULT_PROGRAM: ClickodeBlock[] = [
  makeBlock('spawnN'),
  makeBlock('wait'),
  makeBlock('ifThen'),
  makeBlock('swirl'),
];

export const CLICKODE_TEMPLATES: ClickodeTemplate[] = [
  {
    id: 'neon-fountain',
    name: 'מזרקת ניאון קצבית',
    description: 'מייצרת נחיל חדש, משנה צבעים ודוחפת בזינוק מוסיקלי',
    program: [
      { cmd: 'setG', num: 0.16 },
      { cmd: 'palette' },
      { cmd: 'setTrail', num: 5 },
      { cmd: 'rainN', num: 50 },
      { cmd: 'playNote', num: 523 },
      { cmd: 'wait', num: 0.8 },
      { cmd: 'jumpUp', num: 15 },
      { cmd: 'playNote', num: 659 },
    ],
  },
  {
    id: 'safety-storm',
    name: 'סערה עם תנאי בטיחות',
    description: 'בודקת עומס מעל 100 חוליקים ומפעילה פיצוץ והפרדה',
    program: [
      { cmd: 'spawnN', num: 45 },
      { cmd: 'wait', num: 0.6 },
      { cmd: 'ifThen', cond: 'count_gt', num: 100, thenCmd: 'burst' },
      { cmd: 'gather', num: 10 },
      { cmd: 'wait', num: 0.8 },
      { cmd: 'swirl', num: 8 },
    ],
  },
  {
    id: 'cosmic-flip',
    name: 'היפוך כבידה קוסמי',
    description: 'מבטלת כבידה, מושכת למרכז והופכת את כיוון העולם',
    program: [
      { cmd: 'setG', num: 0 },
      { cmd: 'gather', num: 12 },
      { cmd: 'wait', num: 1.0 },
      { cmd: 'swirl', num: 9 },
      { cmd: 'repeatPrev', num: 2 },
      { cmd: 'flipG' },
      { cmd: 'playNote', num: 440 },
    ],
  },
  {
    id: 'musical-colony',
    name: 'קונצרט המושבה החיה',
    description: 'מגדילה את החוליקים ומנגנת סולם תוך הפעלת פעימות',
    program: [
      { cmd: 'setSize', num: 10 },
      { cmd: 'playNote', num: 392 },
      { cmd: 'burst', num: 8 },
      { cmd: 'wait', num: 0.5 },
      { cmd: 'playNote', num: 523 },
      { cmd: 'gather', num: 8 },
      { cmd: 'wait', num: 0.5 },
      { cmd: 'playNote', num: 784 },
    ],
  },
];
