export interface TrailPoint {
  x: number;
  y: number;
}

export const TRAIL_POINT_COUNTS: Record<number, number> = {
  1: 2,
  2: 4,
  3: 7,
  4: 11,
  5: 15,
};

export function getTrailMaxPoints(trailLevel: number): number {
  const level = Math.round(trailLevel);
  return TRAIL_POINT_COUNTS[level] ?? TRAIL_POINT_COUNTS[3];
}

/**
 * Updates per-particle trail history cleanly in memory without relying on dirty
 * semi-transparent canvas background fills (which leave 8-bit ghost artifacts).
 */
export function advanceParticleTrail(
  existing: TrailPoint[] | undefined,
  x: number,
  y: number,
  vx: number,
  vy: number,
  maxPoints: number
): TrailPoint[] {
  if (maxPoints <= 0) return [];

  const next = existing ? existing.slice() : [];
  const speedSq = vx * vx + vy * vy;

  if (speedSq < 0.2) {
    // Gradually retract tail to zero once the particle settles
    if (next.length > 0) {
      next.shift();
    }
    return next;
  }

  const last = next[next.length - 1];
  if (!last || Math.hypot(x - last.x, y - last.y) >= 0.75) {
    next.push({ x, y });
  }

  while (next.length > maxPoints) {
    next.shift();
  }

  return next;
}
