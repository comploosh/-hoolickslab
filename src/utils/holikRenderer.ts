import type { HolikDef } from '../types/holik';

export function resolveHolikBodyColor(holik: HolikDef, nowMs: number, seed = 0): string {
  if (holik.effect === 'color_shift') {
    const hue = Math.round(((nowMs * 0.09) + seed * 17) % 360);
    return `hsl(${hue}, 88%, 58%)`;
  }
  return holik.baseColor;
}

export interface DrawHolikParams {
  x: number;
  y: number;
  r: number;
  vx?: number;
  vy?: number;
  blinkTimer?: number;
  lookAtX?: number | null;
  lookAtY?: number | null;
  seed?: number;
}

export function drawStyledHolik(
  ctx: CanvasRenderingContext2D,
  p: DrawHolikParams,
  holik: HolikDef,
  nowMs: number,
  showFace: boolean
): void {
  const { x, y, r } = p;
  const vx = p.vx ?? 0;
  const vy = p.vy ?? 0;
  const seed = p.seed ?? 0;
  const bodyColor = resolveHolikBodyColor(holik, nowMs, seed);

  // Subtle effect aura under body
  if (holik.effect !== 'solid' && r >= 4) {
    ctx.save();
    if (holik.effect === 'aurora_pulse' || holik.effect === 'solar_flare') {
      const pulse = 1 + Math.sin(nowMs * 0.005 + seed) * 0.14;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.45 * pulse, 0, Math.PI * 2);
      ctx.fillStyle = holik.effect === 'solar_flare' ? 'rgba(251, 191, 36, 0.22)' : 'rgba(56, 189, 248, 0.2)';
      ctx.fill();
    } else if (holik.effect === 'shadow_mist') {
      ctx.beginPath();
      ctx.arc(x, y, r * 1.38, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(139, 92, 246, 0.22)';
      ctx.fill();
    } else if (holik.effect === 'electric_sparks' && r >= 5.5) {
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = Math.max(0.8, r * 0.12);
      const ang = (nowMs * 0.006 + seed) % (Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(ang) * r * 1.05, y + Math.sin(ang) * r * 1.05);
      ctx.lineTo(x + Math.cos(ang + 0.35) * r * 1.45, y + Math.sin(ang + 0.35) * r * 1.45);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Angel wings behind body
  if (holik.accessory === 'wings' && r >= 4.5) {
    const flap = Math.sin(nowMs * 0.012 + seed) * 0.18;
    ctx.save();
    ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.translate(x + dir * r * 0.85, y - r * 0.05);
      ctx.rotate(dir * (-0.35 + flap));
      ctx.beginPath();
      ctx.ellipse(dir * r * 0.45, 0, r * 0.62, r * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // Main circular Holik body
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = bodyColor;
  ctx.fill();

  // Special internal pattern overlays
  if (holik.effect === 'galaxy_swirl' && r >= 5) {
    ctx.strokeStyle = holik.glowColor;
    ctx.lineWidth = Math.max(0.8, r * 0.12);
    const spin = nowMs * 0.004 + seed;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.56, spin, spin + Math.PI * 1.1);
    ctx.stroke();
  } else if (holik.effect === 'lava_core' && r >= 5) {
    ctx.fillStyle = 'rgba(254, 240, 138, 0.55)';
    ctx.beginPath();
    ctx.arc(x, y + r * 0.15, r * 0.38, 0, Math.PI * 2);
    ctx.fill();
  } else if (holik.effect === 'icy_crystal' && r >= 5) {
    ctx.strokeStyle = 'rgba(240, 249, 255, 0.8)';
    ctx.lineWidth = Math.max(0.9, r * 0.11);
    ctx.stroke();
  } else if (holik.effect === 'pixel_glitch' && r >= 5) {
    ctx.fillStyle = holik.accentColor;
    const gx = Math.sin(nowMs * 0.02 + seed) * r * 0.18;
    ctx.fillRect(x - r * 0.65 + gx, y + r * 0.2, r * 0.45, Math.max(1.5, r * 0.22));
  }
  ctx.restore();

  // Face / Eyes
  const isBlinking = (p.blinkTimer ?? 10) < 0;
  const eyeOffsetX = r * 0.34;
  const eyeOffsetY = -r * 0.14;
  const eyeR = Math.max(1.1, r * 0.19);

  if (showFace && r >= 4.5) {
    if (!isBlinking) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x - eyeOffsetX, y + eyeOffsetY, eyeR, 0, Math.PI * 2);
      ctx.arc(x + eyeOffsetX, y + eyeOffsetY, eyeR, 0, Math.PI * 2);
      ctx.fill();

      const lookAngle =
        p.lookAtX != null && p.lookAtY != null
          ? Math.atan2(p.lookAtY - y, p.lookAtX - x)
          : Math.atan2(vy, vx);
      const pxOff = Math.cos(lookAngle) * (eyeR * 0.35);
      const pyOff = Math.sin(lookAngle) * (eyeR * 0.35);

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(x - eyeOffsetX + pxOff, y + eyeOffsetY + pyOff, eyeR * 0.56, 0, Math.PI * 2);
      ctx.arc(x + eyeOffsetX + pxOff, y + eyeOffsetY + pyOff, eyeR * 0.56, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = Math.max(1, r * 0.12);
      ctx.beginPath();
      ctx.moveTo(x - eyeOffsetX - eyeR, y + eyeOffsetY);
      ctx.lineTo(x - eyeOffsetX + eyeR, y + eyeOffsetY);
      ctx.moveTo(x + eyeOffsetX - eyeR, y + eyeOffsetY);
      ctx.lineTo(x + eyeOffsetX + eyeR, y + eyeOffsetY);
      ctx.stroke();
    }
  }

  // Accessories rendered crisply on top
  if (r < 4) return;
  const acc = holik.accessory;
  if (acc === 'none') return;

  ctx.save();
  if (acc === 'pirate_eyepatch') {
    // Diagonal leather strap + black eyepatch over right eye
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = Math.max(1.2, r * 0.15);
    ctx.beginPath();
    ctx.moveTo(x - r * 0.82, y - r * 0.56);
    ctx.lineTo(x + r * 0.85, y + r * 0.25);
    ctx.stroke();

    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    ctx.ellipse(x + eyeOffsetX, y + eyeOffsetY, eyeR * 1.45, eyeR * 1.25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = Math.max(0.7, r * 0.08);
    ctx.stroke();
  } else if (acc === 'sunglasses') {
    ctx.fillStyle = '#020617';
    const gw = eyeR * 1.9;
    const gh = eyeR * 1.35;
    ctx.fillRect(x - eyeOffsetX - gw * 0.55, y + eyeOffsetY - gh * 0.5, gw, gh);
    ctx.fillRect(x + eyeOffsetX - gw * 0.45, y + eyeOffsetY - gh * 0.5, gw, gh);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = Math.max(0.9, r * 0.1);
    ctx.beginPath();
    ctx.moveTo(x - eyeOffsetX + gw * 0.4, y + eyeOffsetY - gh * 0.2);
    ctx.lineTo(x + eyeOffsetX - gw * 0.4, y + eyeOffsetY - gh * 0.2);
    ctx.stroke();
  } else if (acc === 'cyber_visor') {
    ctx.fillStyle = 'rgba(34, 211, 238, 0.85)';
    ctx.fillRect(x - r * 0.72, y + eyeOffsetY - eyeR * 0.75, r * 1.44, eyeR * 1.5);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(0.8, r * 0.09);
    ctx.strokeRect(x - r * 0.72, y + eyeOffsetY - eyeR * 0.75, r * 1.44, eyeR * 1.5);
  } else if (acc === 'crown') {
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = Math.max(0.7, r * 0.08);
    ctx.beginPath();
    ctx.moveTo(x - r * 0.58, y - r * 0.75);
    ctx.lineTo(x - r * 0.65, y - r * 1.32);
    ctx.lineTo(x - r * 0.25, y - r * 1.02);
    ctx.lineTo(x, y - r * 1.45);
    ctx.lineTo(x + r * 0.25, y - r * 1.02);
    ctx.lineTo(x + r * 0.65, y - r * 1.32);
    ctx.lineTo(x + r * 0.58, y - r * 0.75);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (acc === 'wizard_hat') {
    ctx.fillStyle = '#312e81';
    ctx.beginPath();
    ctx.ellipse(x, y - r * 0.85, r * 0.95, r * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - r * 0.6, y - r * 0.86);
    ctx.lineTo(x + r * 0.1, y - r * 1.85);
    ctx.lineTo(x + r * 0.58, y - r * 0.86);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(x + r * 0.04, y - r * 1.35, Math.max(1, r * 0.14), 0, Math.PI * 2);
    ctx.fill();
  } else if (acc === 'angel_halo') {
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = Math.max(1.2, r * 0.16);
    ctx.beginPath();
    ctx.ellipse(x, y - r * 1.28, r * 0.64, r * 0.2, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (acc === 'devil_horns') {
    ctx.fillStyle = '#e11d48';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x + dir * r * 0.35, y - r * 0.78);
      ctx.quadraticCurveTo(
        x + dir * r * 0.95,
        y - r * 1.05,
        x + dir * r * 0.78,
        y - r * 1.48
      );
      ctx.lineTo(x + dir * r * 0.58, y - r * 0.65);
      ctx.closePath();
      ctx.fill();
    }
  } else if (acc === 'ninja_band') {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(x - r * 0.92, y - r * 0.66, r * 1.84, r * 0.28);
    ctx.beginPath();
    ctx.moveTo(x + r * 0.9, y - r * 0.52);
    ctx.lineTo(x + r * 1.45, y - r * 0.7);
    ctx.lineTo(x + r * 1.35, y - r * 0.35);
    ctx.closePath();
    ctx.fill();
  } else if (acc === 'headphones') {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = Math.max(1.4, r * 0.18);
    ctx.beginPath();
    ctx.arc(x, y, r * 1.06, Math.PI * 1.05, Math.PI * -0.05);
    ctx.stroke();
    ctx.fillStyle = holik.accentColor;
    ctx.beginPath();
    ctx.arc(x - r * 1.05, y, r * 0.28, 0, Math.PI * 2);
    ctx.arc(x + r * 1.05, y, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
  } else if (acc === 'goggles') {
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = Math.max(1.2, r * 0.14);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.45)';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(x + dir * eyeOffsetX, y + eyeOffsetY, eyeR * 1.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (acc === 'leaf_sprout') {
    ctx.strokeStyle = '#16a34a';
    ctx.lineWidth = Math.max(1.2, r * 0.14);
    ctx.beginPath();
    ctx.moveTo(x, y - r * 0.95);
    ctx.lineTo(x, y - r * 1.42);
    ctx.stroke();
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.ellipse(x - r * 0.24, y - r * 1.44, r * 0.26, r * 0.13, -0.4, 0, Math.PI * 2);
    ctx.ellipse(x + r * 0.24, y - r * 1.44, r * 0.26, r * 0.13, 0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (acc === 'antenna') {
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = Math.max(1.1, r * 0.12);
    ctx.beginPath();
    ctx.moveTo(x, y - r * 0.95);
    ctx.lineTo(x, y - r * 1.46);
    ctx.stroke();
    ctx.fillStyle = holik.glowColor;
    ctx.beginPath();
    ctx.arc(x, y - r * 1.5, Math.max(1.4, r * 0.22), 0, Math.PI * 2);
    ctx.fill();
  } else if (acc === 'shield_crest') {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = Math.max(1.2, r * 0.15);
    ctx.beginPath();
    ctx.arc(x, y, r * 1.28, -0.5, Math.PI + 0.5);
    ctx.stroke();
  } else if (acc === 'star_badge') {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(x, y + r * 0.45, Math.max(1.3, r * 0.2), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
