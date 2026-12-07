export type BattleAspectRatio = '16:9' | '9:16';

export type BattleFormation = 'circle' | 'swarm' | 'vortex' | 'charge';
export type HorrorEntityType = 'leviathan' | 'skull' | 'titan' | 'worm';

export interface BattleAct {
  caption: string;
  intensity: number;
  formation: BattleFormation;
  enemyAction: string;
}

export interface BattleChoreography {
  title: string;
  entityType: HorrorEntityType;
  holikColor: string;
  enemyColor: string;
  accentColor: string;
  acts: BattleAct[];
}

export function getVideoDimensions(aspectRatio: BattleAspectRatio): {
  width: number;
  height: number;
} {
  return aspectRatio === '9:16'
    ? { width: 450, height: 800 }
    : { width: 800, height: 450 };
}

export function normalizeBattleChoreography(raw: unknown): BattleChoreography | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const validEntities = new Set<HorrorEntityType>(['leviathan', 'skull', 'titan', 'worm']);
  const validFormations = new Set<BattleFormation>(['circle', 'swarm', 'vortex', 'charge']);

  const entityType: HorrorEntityType = validEntities.has(obj.entityType as HorrorEntityType)
    ? (obj.entityType as HorrorEntityType)
    : 'leviathan';

  const isHex = (v: unknown): v is string =>
    typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

  const actsRaw = Array.isArray(obj.acts) ? obj.acts : [];
  const acts: BattleAct[] = actsRaw
    .slice(0, 4)
    .map((a): BattleAct | null => {
      if (!a || typeof a !== 'object') return null;
      const item = a as Record<string, unknown>;
      const caption = typeof item.caption === 'string' ? item.caption.trim() : '';
      if (!caption) return null;
      const intensityNum =
        typeof item.intensity === 'number' && Number.isFinite(item.intensity)
          ? Math.max(0.2, Math.min(1, item.intensity))
          : 0.7;
      const formation: BattleFormation = validFormations.has(item.formation as BattleFormation)
        ? (item.formation as BattleFormation)
        : 'swarm';
      const enemyAction =
        typeof item.enemyAction === 'string' ? item.enemyAction.trim() : 'מכה אפלה';
      return { caption, intensity: intensityNum, formation, enemyAction };
    })
    .filter((a): a is BattleAct => a !== null);

  if (acts.length === 0) return null;

  return {
    title:
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim()
        : 'קרב האימה האפי של החוליקים',
    entityType,
    holikColor: isHex(obj.holikColor) ? obj.holikColor : '#fbbf24',
    enemyColor: isHex(obj.enemyColor) ? obj.enemyColor : '#e11d48',
    accentColor: isHex(obj.accentColor) ? obj.accentColor : '#38bdf8',
    acts,
  };
}
