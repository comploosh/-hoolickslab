export interface Vec2 {
  x: number;
  y: number;
}

export interface CircleBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

export interface ArenaBounds {
  width: number;
  height: number;
}

export interface HockeyGoalCheckResult {
  scorer: 1 | 2 | null;
  inGoalY: boolean;
}

/**
 * Resolves impulse collision between a moving mallet and the air-hockey puck.
 * Transfers realistic velocity from the mallet and prevents overlapping sticking.
 */
export function resolveMalletPuckCollision(
  puck: CircleBody,
  mallet: CircleBody,
  maxPuckSpeed = 14
): { hit: boolean; puck: CircleBody } {
  const dx = puck.x - mallet.x;
  const dy = puck.y - mallet.y;
  const minDist = puck.r + mallet.r;
  const dist = Math.hypot(dx, dy);

  if (dist >= minDist) {
    return { hit: false, puck };
  }

  const nx = dist > 0.001 ? dx / dist : 1;
  const ny = dist > 0.001 ? dy / dist : 0;

  // Separate overlap cleanly along normal
  const separatedX = mallet.x + nx * (minDist + 0.5);
  const separatedY = mallet.y + ny * (minDist + 0.5);

  const relVx = puck.vx - mallet.vx;
  const relVy = puck.vy - mallet.vy;
  const relDot = relVx * nx + relVy * ny;

  let nvx = puck.vx;
  let nvy = puck.vy;
  if (relDot < 0) {
    const restitution = 1.05;
    nvx -= (1 + restitution) * relDot * nx;
    nvy -= (1 + restitution) * relDot * ny;
  }

  // Add mallet strike momentum boost + minimum kick so puck never stalls against a stationary mallet
  nvx += mallet.vx * 0.35 + nx * 1.4;
  nvy += mallet.vy * 0.35 + ny * 1.4;

  const speed = Math.hypot(nvx, nvy);
  if (speed > maxPuckSpeed) {
    const scale = maxPuckSpeed / speed;
    nvx *= scale;
    nvy *= scale;
  }

  return {
    hit: true,
    puck: {
      ...puck,
      x: separatedX,
      y: separatedY,
      vx: nvx,
      vy: nvy,
    },
  };
}

/**
 * Checks whether the hockey puck has crossed into either left (P2 goal -> P1 scores)
 * or right (P1 goal -> P2 scores) goal mouth.
 */
export function checkHockeyGoal(
  puck: CircleBody,
  bounds: ArenaBounds,
  goalHeightRatio = 0.38
): HockeyGoalCheckResult {
  const halfGoal = (bounds.height * goalHeightRatio) / 2;
  const midY = bounds.height / 2;
  const inGoalY = puck.y >= midY - halfGoal + puck.r * 0.3 && puck.y <= midY + halfGoal - puck.r * 0.3;

  if (!inGoalY) {
    return { scorer: null, inGoalY: false };
  }
  if (puck.x - puck.r <= 6) {
    // Left goal belongs to P1 -> P2 scores
    return { scorer: 2, inGoalY: true };
  }
  if (puck.x + puck.r >= bounds.width - 6) {
    // Right goal belongs to P2 -> P1 scores
    return { scorer: 1, inGoalY: true };
  }
  return { scorer: null, inGoalY: true };
}

/**
 * Computes Smart Bot target position for Air Hockey (defends right side, strikes puck when on right half).
 */
export function computeHockeyBotTarget(
  puck: CircleBody,
  botX: number,
  botY: number,
  bounds: ArenaBounds
): Vec2 {
  const minX = bounds.width * 0.54;
  const maxX = bounds.width - 36;
  const defendX = bounds.width - 78;

  // If puck is approaching or inside bot half, rush to strike it leftward
  if (puck.x > bounds.width * 0.46 || puck.vx > 2.2) {
    const interceptX = Math.max(minX, Math.min(maxX, puck.x + 14));
    const interceptY = Math.max(36, Math.min(bounds.height - 36, puck.y));
    return { x: interceptX, y: interceptY };
  }

  // Otherwise track puck Y calmly in front of goal
  const guardY = Math.max(bounds.height * 0.28, Math.min(bounds.height * 0.72, puck.y));
  return {
    x: botX + (defendX - botX) * 0.2,
    y: botY + (guardY - botY) * 0.35,
  };
}

/**
 * Computes Pong paddle bounce velocity with edge spin control and subtle rally acceleration.
 */
export function computePongPaddleBounce(
  ballY: number,
  paddleCenterY: number,
  paddleHalfHeight: number,
  currentVx: number,
  hitFromLeftPaddle: boolean,
  maxSpeed = 11.5
): { vx: number; vy: number } {
  const normOffset = Math.max(-1, Math.min(1, (ballY - paddleCenterY) / Math.max(12, paddleHalfHeight)));
  const currentSpeed = Math.hypot(currentVx, 3.2);
  const nextSpeed = Math.min(maxSpeed, Math.max(6.2, currentSpeed * 1.045));
  const maxBounceAngle = Math.PI / 3.4; // ~53 deg
  const angle = normOffset * maxBounceAngle;

  const dirX = hitFromLeftPaddle ? 1 : -1;
  return {
    vx: Math.cos(angle) * nextSpeed * dirX,
    vy: Math.sin(angle) * nextSpeed,
  };
}

export interface RectObstacle {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Advances a bouncing plasma bolt in the 1v1 Tank Arena against outer walls & obstacles.
 */
export function stepRicochetProjectile(
  x: number,
  y: number,
  vx: number,
  vy: number,
  r: number,
  bouncesLeft: number,
  bounds: ArenaBounds,
  obstacles: RectObstacle[],
  dt = 1
): { x: number; y: number; vx: number; vy: number; bouncesLeft: number; expired: boolean; bounced: boolean } {
  let nx = x + vx * dt;
  let ny = y + vy * dt;
  let nvx = vx;
  let nvy = vy;
  let rem = bouncesLeft;
  let bounced = false;

  if (nx - r < 12) {
    nx = 12 + r;
    nvx = Math.abs(nvx);
    rem -= 1;
    bounced = true;
  } else if (nx + r > bounds.width - 12) {
    nx = bounds.width - 12 - r;
    nvx = -Math.abs(nvx);
    rem -= 1;
    bounced = true;
  }

  if (ny - r < 12) {
    ny = 12 + r;
    nvy = Math.abs(nvy);
    rem -= 1;
    bounced = true;
  } else if (ny + r > bounds.height - 12) {
    ny = bounds.height - 12 - r;
    nvy = -Math.abs(nvy);
    rem -= 1;
    bounced = true;
  }

  for (const ob of obstacles) {
    const closestX = Math.max(ob.x, Math.min(nx, ob.x + ob.w));
    const closestY = Math.max(ob.y, Math.min(ny, ob.y + ob.h));
    const dx = nx - closestX;
    const dy = ny - closestY;
    if (dx * dx + dy * dy < r * r) {
      const overlapX = Math.min(Math.abs(nx - ob.x), Math.abs(nx - (ob.x + ob.w)));
      const overlapY = Math.min(Math.abs(ny - ob.y), Math.abs(ny - (ob.y + ob.h)));
      if (overlapX < overlapY) {
        nvx *= -1;
        nx += nvx > 0 ? 4 : -4;
      } else {
        nvy *= -1;
        ny += nvy > 0 ? 4 : -4;
      }
      rem -= 1;
      bounced = true;
      break;
    }
  }

  return {
    x: nx,
    y: ny,
    vx: nvx,
    vy: nvy,
    bouncesLeft: rem,
    expired: rem < 0,
    bounced,
  };
}

/**
 * Evaluates win / stage clear state for 2-player matches.
 */
export function evaluateTwoPlayerMatchResult(
  p1Score: number,
  p2Score: number,
  targetScore: number
): { finished: boolean; winner: 1 | 2 | 'tie' | null } {
  if (p1Score < targetScore && p2Score < targetScore) {
    return { finished: false, winner: null };
  }
  if (p1Score >= targetScore && p2Score >= targetScore && p1Score === p2Score) {
    return { finished: true, winner: 'tie' };
  }
  return {
    finished: true,
    winner: p1Score >= p2Score ? 1 : 2,
  };
}
