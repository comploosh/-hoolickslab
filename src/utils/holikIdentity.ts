import type {
  ClickodeBlock,
  HolikParticle,
  HolikSpeciesId,
  IfConditionId,
  SavedClickodeScript,
} from '../types/holik';

const LATIN_GENUS = [
  'Holikus',
  'Arenarius',
  'Granulum',
  'Luminaris',
  'Micronus',
  'Vortexia',
  'Silicor',
  'Kinetixus',
  'Pulvis',
  'Aetherium',
];

const LATIN_SPECIES = [
  'aurumensis',
  'vibrans',
  'curiosus',
  'saltator',
  'noctilucus',
  'spiralis',
  'oculatus',
  'resilens',
  'erraticus',
  'chorus',
];

const SUBSPECIES_ADJECTIVES_HE = [
  'זעיר-קפיץ',
  'מנצנץ-שובל',
  'סקרן-סמן',
  'חובב-פינות',
  'רוטט-אור',
  'מהיר-הילה',
  'פילוסופי',
  'מגנטי-לב',
  'עקשן-כבידה',
  'מוזיקלי',
  'אופטי-טהור',
  'צולל-קנבס',
];

const SUBSPECIES_TRAITS_HE = [
  'אורגני',
  'קוונטי',
  'ספקטרלי',
  'כרומטי',
  'סלילי',
  'קינטי',
  'לילי',
  'אטומי',
  'זוהר',
  'דינמי',
];

export interface HolikSpeciesInfo {
  id: HolikSpeciesId;
  name: string;
  shortName: string;
  latinTag: string;
  accentColor: string;
  desc: string;
}

export const HOLIK_SPECIES: readonly HolikSpeciesInfo[] = [
  {
    id: 'aurum',
    name: 'חוליק זהב קלאסי (Holik Aurum)',
    shortName: 'חוליק זהב קלאסי',
    latinTag: 'Species I · Holik Aurum Classicus',
    accentColor: '#f59e0b',
    desc: 'מין היסוד הקדום והזוהר של המעבדה. ניזון מקליקים מהירים, נוטה להתלכד בהילות חמימות ומפגין סקרנות מופגנת כלפי תנועות הסמן.',
  },
  {
    id: 'vortex',
    name: 'חוליק מערבולת חשמלי (Holik Vortexia)',
    shortName: 'חוליק מערבולת חשמלי',
    latinTag: 'Species II · Holik Vortexia Electricus',
    accentColor: '#22d3ee',
    desc: 'מין אנרגטי ומהיר-תנועה המתמחה בסחרורים, ביצירת קווי תהודה מגנטיים בין פרטים ובריחוף מרדני בזמן אפס-כבידה.',
  },
  {
    id: 'umbra',
    name: 'חוליק צללים נודד (Holik Noctis)',
    shortName: 'חוליק צללים נודד',
    latinTag: 'Species III · Holik Noctis Erraticus',
    accentColor: '#a78bfa',
    desc: 'מין מסתורי ועקשן הנוטה לחקור את גבולות המסך והפינה הימנית-תחתונה, למצמץ בקצב לא-סדיר ולמדוד את סבלנות החוקר.',
  },
] as const;

const SYLLABLES_ONSET = [
  's', 'v', 'k', 'm', 't', 'l', 'n', 'r', 'z', 'd', 'f', 'p', 'br', 'tr', 'kr', 'gl', 'dr',
];
const SYLLABLES_VOWEL = ['a', 'e', 'i', 'o', 'u'];
const SYLLABLES_CODA = ['', 'n', 't', 'x', 'l', 'r', 's', 'k', 'm'];

function seededUnit(seed: number): number {
  const safeSeed = Number.isFinite(seed) ? seed : 0;
  const x = Math.sin(safeSeed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function generateInventedWord(seed: number): string {
  const s1 =
    SYLLABLES_ONSET[Math.floor(seededUnit(seed + 1) * SYLLABLES_ONSET.length)] +
    SYLLABLES_VOWEL[Math.floor(seededUnit(seed + 2) * SYLLABLES_VOWEL.length)] +
    SYLLABLES_CODA[Math.floor(seededUnit(seed + 3) * SYLLABLES_CODA.length)];
  const s2 =
    SYLLABLES_ONSET[Math.floor(seededUnit(seed + 4) * SYLLABLES_ONSET.length)] +
    SYLLABLES_VOWEL[Math.floor(seededUnit(seed + 5) * SYLLABLES_VOWEL.length)] +
    SYLLABLES_CODA[Math.floor(seededUnit(seed + 6) * SYLLABLES_CODA.length)];
  const combined = (s1 + s2).toLowerCase().replace(/[^a-z]/g, '');
  return combined.slice(0, 8).padEnd(5, 'x');
}

export function generateHolikIdentity(id: number, randomSeed = Math.random()): {
  speciesId: HolikSpeciesId;
  subspeciesName: string;
  subspeciesLatin: string;
  scientificName: string;
  ageDays: number;
  holikCode: string;
} {
  const mix = id * 137 + Math.floor(randomSeed * 100000);
  const speciesIndex = Math.abs(Math.floor(seededUnit(mix + 7) * HOLIK_SPECIES.length)) % HOLIK_SPECIES.length;
  const speciesId: HolikSpeciesId = HOLIK_SPECIES[speciesIndex].id;

  const genus = LATIN_GENUS[Math.floor(seededUnit(mix + 11) * LATIN_GENUS.length)];
  const species = LATIN_SPECIES[Math.floor(seededUnit(mix + 23) * LATIN_SPECIES.length)];
  const scientificName = `${genus} ${species}`;

  // Fixed age in days (1 to 365 days), set once at creation time
  const ageDays = 1 + Math.floor(seededUnit(mix + 37) * 365);

  const word = generateInventedWord(mix + 53);
  const twoDigitNum = String(10 + Math.floor(seededUnit(mix + 71) * 90)).padStart(2, '0');
  const versionNum = String(1 + Math.floor(seededUnit(mix + 89) * 19)).padStart(2, '0');
  const holikCode = `${word}.${twoDigitNum}_${versionNum}`;

  // Unique individual subspecies per Holik particle (tied to unique specimen id)
  const adj = SUBSPECIES_ADJECTIVES_HE[Math.floor(seededUnit(mix + 101) * SUBSPECIES_ADJECTIVES_HE.length)];
  const trait = SUBSPECIES_TRAITS_HE[Math.floor(seededUnit(mix + 113) * SUBSPECIES_TRAITS_HE.length)];
  const subWord = generateInventedWord(mix + 131);
  const paddedId = String(id).padStart(2, '0');
  const subspeciesName = `${trait} ${adj} (זן #${id})`;
  const subspeciesLatin = `subsp. ${subWord}ensis-${paddedId}`;

  return {
    speciesId,
    subspeciesName,
    subspeciesLatin,
    scientificName,
    ageDays,
    holikCode,
  };
}

export function formatHolikOptionLabel(id: number): string {
  return `חוליק #${id}`;
}

export function getHolikSpeciesInfo(speciesId?: HolikSpeciesId): HolikSpeciesInfo {
  return HOLIK_SPECIES.find((s) => s.id === speciesId) || HOLIK_SPECIES[0];
}

export interface ProximityLink {
  i: number;
  j: number;
  intensity: number;
}

export function computeProximityLinks(
  particles: Pick<HolikParticle, 'x' | 'y'>[],
  maxDist = 64,
  maxLinksPerParticle = 3
): ProximityLink[] {
  const links: ProximityLink[] = [];
  const maxDistSq = maxDist * maxDist;
  const n = particles.length;

  for (let i = 0; i < n; i++) {
    let foundForI = 0;
    const pi = particles[i];
    for (let j = i + 1; j < n; j++) {
      const pj = particles[j];
      const dx = pi.x - pj.x;
      const dy = pi.y - pj.y;
      const distSq = dx * dx + dy * dy;
      if (distSq > 1 && distSq <= maxDistSq) {
        const dist = Math.sqrt(distSq);
        const intensity = 1 - dist / maxDist;
        links.push({ i, j, intensity });
        foundForI++;
        if (foundForI >= maxLinksPerParticle) break;
      }
    }
  }

  return links;
}

export function evaluateIfCondition(
  condId: IfConditionId | undefined,
  numVal: number | undefined,
  ctx: { particleCount: number; gravity: number; creaturesMode: boolean }
): boolean {
  if (condId === 'count_gt') return ctx.particleCount > Number(numVal ?? 0);
  if (condId === 'count_lt') return ctx.particleCount < Number(numVal ?? 0);
  if (condId === 'gravity_zero') return Math.abs(ctx.gravity) < 0.001;
  if (condId === 'gravity_neg') return ctx.gravity < 0;
  if (condId === 'eyes_on') return ctx.creaturesMode;
  return false;
}

export function sanitizeClickodeProgram(raw: unknown): ClickodeBlock[] | null {
  if (!Array.isArray(raw)) return null;
  const validCmds = new Set([
    'spawnN',
    'deleteN',
    'rainN',
    'setSize',
    'clearAll',
    'burst',
    'swirl',
    'gather',
    'jumpUp',
    'setG',
    'flipG',
    'wait',
    'ifThen',
    'repeatPrev',
    'palette',
    'toggleEyes',
    'setTrail',
    'playNote',
  ]);

  const cleaned: ClickodeBlock[] = [];
  for (const item of raw.slice(0, 25)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.cmd !== 'string' || !validCmds.has(rec.cmd)) continue;
    const block: ClickodeBlock = {
      cmd: rec.cmd as ClickodeBlock['cmd'],
    };
    if (typeof rec.num === 'number' && Number.isFinite(rec.num)) {
      block.num = rec.num;
    }
    if (typeof rec.cond === 'string') {
      block.cond = rec.cond as ClickodeBlock['cond'];
    }
    if (typeof rec.thenCmd === 'string') {
      block.thenCmd = rec.thenCmd as ClickodeBlock['thenCmd'];
    }
    cleaned.push(block);
  }
  return cleaned.length > 0 ? cleaned : null;
}

export function sanitizeSavedScripts(raw: unknown): SavedClickodeScript[] {
  if (!Array.isArray(raw)) return [];
  const valid: SavedClickodeScript[] = [];
  for (const item of raw.slice(0, 15)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id : '';
    const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : '';
    const program = sanitizeClickodeProgram(rec.program);
    if (!id || !name || !program) continue;
    const createdAt =
      typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt)
        ? rec.createdAt
        : Date.now();
    valid.push({ id, name, createdAt, program });
  }
  return valid;
}

export function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function decodeBase64Utf8(encoded: string): string | null {
  try {
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export function isAdminCommand(rawInput: string): boolean {
  const clean = rawInput.trim();
  if (!clean) return false;
  let h1 = 2166136261 >>> 0;
  let h2 = 5381 >>> 0;
  for (let i = 0; i < clean.length; i++) {
    const c = clean.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = ((h2 << 5) + h2 + c) >>> 0;
  }
  return `${h1.toString(16)}:${h2.toString(16)}` === '13915b1:51cd4831';
}
