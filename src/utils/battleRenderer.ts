import type { BattleAct, BattleAspectRatio, BattleChoreography } from './battleDirector';
import { getVideoDimensions } from './battleDirector';

export interface BattleEmber {
  x: number;
  y: number;
  vy: number;
  size: number;
}

export function createBattleEmbers(count = 36): BattleEmber[] {
  return Array.from({ length: count }, () => ({
    x: Math.random(),
    y: Math.random(),
    vy: 0.0014 + Math.random() * 0.003,
    size: 1 + Math.random() * 2.2,
  }));
}

function drawHorrorEntity(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  t: number,
  entityType: BattleChoreography['entityType'],
  enemyColor: string,
  intensity: number
) {
  const pulse = 1 + Math.sin(t * (2.6 + intensity * 2)) * 0.12;
  const auraR = 68 * scale * pulse;

  const aura = ctx.createRadialGradient(cx, cy, 4, cx, cy, auraR);
  aura.addColorStop(0, '#070912');
  aura.addColorStop(0.55, enemyColor + 'cc');
  aura.addColorStop(1, 'transparent');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = enemyColor;
  ctx.lineWidth = Math.max(1.5, 2.2 * scale);

  if (entityType === 'skull') {
    // Cursed floating horror skull
    const r = 24 * scale * pulse;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(cx, cy - 4 * scale, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Jaw teeth
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(cx - r * 0.55, cy + r * 0.55, r * 1.1, r * 0.5);
    ctx.strokeRect(cx - r * 0.55, cy + r * 0.55, r * 1.1, r * 0.5);

    // Glowing eye sockets
    ctx.fillStyle = '#fef2f2';
    ctx.beginPath();
    ctx.arc(cx - r * 0.36, cy - r * 0.18, 4.2 * scale, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.36, cy - r * 0.18, 4.2 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Orbiting dark runes
    for (let k = 0; k < 6; k++) {
      const ang = (Math.PI * 2 * k) / 6 + t * 1.1;
      const rx = cx + Math.cos(ang) * (r * 1.65);
      const ry = cy + Math.sin(ang) * (r * 1.25);
      ctx.strokeRect(rx - 4 * scale, ry - 4 * scale, 8 * scale, 8 * scale);
    }
    return;
  }

  if (entityType === 'titan') {
    // Colossal glitch titan
    const bw = 44 * scale * pulse;
    const bh = 52 * scale * pulse;
    ctx.fillStyle = '#090d1a';
    ctx.beginPath();
    ctx.moveTo(cx - bw * 0.7, cy - bh * 0.45);
    ctx.lineTo(cx, cy - bh * 0.72);
    ctx.lineTo(cx + bw * 0.7, cy - bh * 0.45);
    ctx.lineTo(cx + bw * 0.45, cy + bh * 0.65);
    ctx.lineTo(cx - bw * 0.45, cy + bh * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing chest core
    ctx.fillStyle = enemyColor;
    ctx.beginPath();
    ctx.arc(cx, cy + 4 * scale, 9 * scale * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#fff1f2';
    ctx.fillRect(cx - 12 * scale, cy - 16 * scale, 7 * scale, 3 * scale);
    ctx.fillRect(cx + 5 * scale, cy - 16 * scale, 7 * scale, 3 * scale);
    return;
  }

  if (entityType === 'worm') {
    // Segmented abyssal maw
    for (let s = 7; s >= 0; s--) {
      const lag = t * 3 - s * 0.42;
      const sx = cx + Math.sin(lag) * 26 * scale;
      const sy = cy + Math.cos(lag * 0.7) * 14 * scale + s * 4.5 * scale;
      const sr = (20 - s * 1.6) * scale;
      ctx.fillStyle = s === 0 ? '#090d16' : '#13172b';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // Head eyes
    const hx = cx + Math.sin(t * 3) * 26 * scale;
    const hy = cy + Math.cos(t * 2.1) * 14 * scale;
    ctx.fillStyle = '#fef2f2';
    ctx.beginPath();
    ctx.arc(hx - 7 * scale, hy - 4 * scale, 3.2 * scale, 0, Math.PI * 2);
    ctx.arc(hx + 7 * scale, hy - 4 * scale, 3.2 * scale, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // Default: leviathan with jagged tendrils
  for (let k = 0; k < 9; k++) {
    const ang = (Math.PI * 2 * k) / 9 + t * 0.6;
    const len = (36 + Math.sin(t * 4.4 + k) * 15) * scale;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(
      cx + Math.cos(ang + 0.22) * (len * 0.52),
      cy + Math.sin(ang + 0.22) * (len * 0.52)
    );
    ctx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
    ctx.stroke();
  }

  ctx.fillStyle = '#fef2f2';
  ctx.beginPath();
  ctx.arc(cx - 10 * scale, cy - 4 * scale, 3.4 * scale, 0, Math.PI * 2);
  ctx.arc(cx + 10 * scale, cy - 4 * scale, 3.4 * scale, 0, Math.PI * 2);
  ctx.fill();
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function drawBattleFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tSec: number,
  totalSec: number,
  choreography: BattleChoreography,
  embers: BattleEmber[],
  showSubtitles: boolean
) {
  if (w <= 0 || h <= 0) return;
  const safeT = Number.isFinite(tSec) ? Math.max(0, tSec) : 0;
  const safeTotal = Number.isFinite(totalSec) ? Math.max(0.1, totalSec) : 0.1;
  const actCount = Math.max(1, choreography.acts.length);
  const actIndex = Math.min(actCount - 1, Math.floor((safeT / safeTotal) * actCount));
  const currentAct: BattleAct = choreography.acts[actIndex] || choreography.acts[0];
  const intensity = currentAct.intensity;

  // Background gradient
  const bg = ctx.createRadialGradient(w / 2, h * 0.44, 15, w / 2, h * 0.44, Math.max(w, h) * 0.75);
  bg.addColorStop(0, '#13172b');
  bg.addColorStop(1, '#060812');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle crimson/arcane battle haze
  ctx.fillStyle = choreography.enemyColor + '16';
  ctx.fillRect(0, 0, w, h);

  // Rising embers
  ctx.fillStyle = choreography.enemyColor;
  for (const e of embers) {
    e.y -= e.vy * (0.8 + intensity);
    if (e.y < 0) {
      e.y = 1;
      e.x = Math.random();
    }
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.arc(e.x * w, e.y * h, Math.max(0.5, e.size), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const scale = Math.max(0.5, Math.min(w, h) / 420);
  const cx = w / 2;
  const cy = showSubtitles ? h * 0.44 : h * 0.5;

  // Shockwave pulse on high intensity
  const maxWave = Math.max(30, Math.min(w, h) * 0.55);
  const waveRadius = Math.max(
    4,
    ((safeT * 120 * (0.8 + intensity)) % maxWave + maxWave) % maxWave + 20 * scale
  );
  ctx.strokeStyle = choreography.accentColor + '33';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, waveRadius, 0, Math.PI * 2);
  ctx.stroke();

  // Draw the Horror Entity
  drawHorrorEntity(
    ctx,
    cx,
    cy,
    scale,
    safeT,
    choreography.entityType,
    choreography.enemyColor,
    intensity
  );

  // Draw Holik Warrior Swarm according to act formation
  const knightCount = 44;
  const positions: { x: number; y: number; sz: number }[] = [];
  const baseRadiusX = w * 0.32;
  const baseRadiusY = h * 0.25;

  for (let idx = 0; idx < knightCount; idx++) {
    const phase = idx * 0.65;
    let angle = (Math.PI * 2 * idx) / knightCount + safeT * (0.9 + intensity * 0.8);
    let rx = baseRadiusX;
    let ry = baseRadiusY;

    if (currentAct.formation === 'circle') {
      rx = Math.min(w, h) * 0.28;
      ry = Math.min(w, h) * 0.28;
    } else if (currentAct.formation === 'vortex') {
      const spiral = 0.45 + ((idx % 7) / 7) * 0.7;
      rx = baseRadiusX * spiral;
      ry = baseRadiusY * spiral;
      angle += safeT * (1.5 - spiral * 0.6);
    } else if (currentAct.formation === 'charge') {
      const surge = Math.abs(Math.sin(safeT * 2.4 + phase * 0.15));
      rx = baseRadiusX * (0.35 + surge * 0.75);
      ry = baseRadiusY * (0.35 + surge * 0.65);
    } else {
      // swarm
      rx = baseRadiusX * (0.55 + (idx % 4) * 0.14) + Math.sin(safeT * 2.6 + phase) * 16 * scale;
      ry = baseRadiusY * (0.55 + (idx % 3) * 0.16) + Math.cos(safeT * 2.2 + phase) * 14 * scale;
    }

    const wx = cx + Math.cos(angle) * rx;
    const wy = cy + Math.sin(angle) * ry;
    const sz = (3.4 + (idx % 3) * 1.2) * Math.max(0.85, scale);
    positions.push({ x: wx, y: wy, sz });

    // Arcane strike lightning against the boss
    if (Math.sin(safeT * (4.5 + intensity * 3) + phase) > 0.82) {
      ctx.strokeStyle = choreography.accentColor + 'aa';
      ctx.lineWidth = 1.4 * Math.max(0.8, scale);
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(
        (wx + cx) / 2 + Math.sin(safeT * 20 + idx) * 8,
        (wy + cy) / 2 + Math.cos(safeT * 18 + idx) * 8
      );
      ctx.lineTo(cx, cy);
      ctx.stroke();
    }

    // Holik aura + body
    ctx.fillStyle = choreography.holikColor + '33';
    ctx.beginPath();
    ctx.arc(wx, wy, sz * 1.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = choreography.holikColor;
    ctx.beginPath();
    ctx.arc(wx, wy, sz, 0, Math.PI * 2);
    ctx.fill();

    // Knight eyes
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(wx - sz * 0.3, wy - sz * 0.1, Math.max(1, sz * 0.24), 0, Math.PI * 2);
    ctx.arc(wx + sz * 0.3, wy - sz * 0.1, Math.max(1, sz * 0.24), 0, Math.PI * 2);
    ctx.fill();
  }

  // Energy links between close Holik warriors
  ctx.strokeStyle = choreography.holikColor + '48';
  ctx.lineWidth = 1;
  for (let i = 0; i < positions.length - 1; i++) {
    const a = positions[i];
    const b = positions[i + 1];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 82 * Math.max(0.8, scale)) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  if (!showSubtitles) return;

  // Top cinematic title banner
  ctx.save();
  ctx.direction = 'rtl';
  const titleFontSize = Math.max(13, Math.round(15 * scale));
  ctx.font = `700 ${titleFontSize}px Heebo, sans-serif`;
  const titleLabel = `${choreography.title} · מערכה ${actIndex + 1}/${actCount}`;
  const titleW = Math.min(w - 28, ctx.measureText(titleLabel).width + 28);
  const titleX = (w - titleW) / 2;
  drawRoundedRectPath(ctx, titleX, 12, titleW, 28, 8);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.82)';
  ctx.fill();
  ctx.strokeStyle = choreography.accentColor + '66';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#fef3c7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(titleLabel, w / 2, 26, titleW - 14);

  // Bottom dark-fantasy subtitle plate
  const plateMargin = 14;
  const plateW = w - plateMargin * 2;
  const plateH = Math.max(54, Math.round(62 * scale));
  const plateY = h - plateH - 12;

  drawRoundedRectPath(ctx, plateMargin, plateY, plateW, plateH, 12);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.88)';
  ctx.fill();
  ctx.strokeStyle = choreography.enemyColor + '77';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const enemyFontSize = Math.max(11, Math.round(12 * scale));
  ctx.font = `700 ${enemyFontSize}px Heebo, sans-serif`;
  ctx.fillStyle = '#fda4af';
  ctx.fillText(`איום: ${currentAct.enemyAction}`, w / 2, plateY + 17, plateW - 24);

  const capFontSize = Math.max(12, Math.round(14 * scale));
  ctx.font = `600 ${capFontSize}px Heebo, sans-serif`;
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(currentAct.caption, w / 2, plateY + plateH - 19, plateW - 24);

  // Progress bar along bottom edge
  const progRatio = Math.min(1, Math.max(0, safeT / safeTotal));
  ctx.fillStyle = choreography.accentColor;
  ctx.fillRect(plateMargin + 6, plateY + plateH - 4, (plateW - 12) * progRatio, 2.5);
  ctx.restore();
}

export async function synthesizeBattleVideo(
  choreography: BattleChoreography,
  aspectRatio: BattleAspectRatio,
  onProgress?: (pct: number) => void
): Promise<Blob | null> {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return null;
  }

  const { width, height } = getVideoDimensions(aspectRatio);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  if (typeof canvas.captureStream !== 'function') {
    return null;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const mimeCandidate = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : MediaRecorder.isTypeSupported('video/webm')
      ? 'video/webm'
      : '';

  if (!mimeCandidate) {
    return null;
  }

  let stream: MediaStream;
  let recorder: MediaRecorder;
  try {
    stream = canvas.captureStream(30);
    recorder = new MediaRecorder(stream, {
      mimeType: mimeCandidate,
      videoBitsPerSecond: 1_600_000,
    });
  } catch {
    return null;
  }

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const totalMs = Math.max(3000, Math.min(4200, choreography.acts.length * 1200));
  const totalSec = totalMs / 1000;
  const embers = createBattleEmbers(30);

  return new Promise<Blob | null>((resolve) => {
    let rafId = 0;
    let safetyTimer: ReturnType<typeof setTimeout> | null = null;
    let settled = false;
    const finish = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      cancelAnimationFrame(rafId);
      if (safetyTimer) clearTimeout(safetyTimer);
      stream.getTracks().forEach((tr) => tr.stop());
      resolve(blob);
    };

    const stopRecorderSafely = () => {
      if (recorder.state === 'recording') {
        try {
          recorder.requestData();
        } catch {
          // ignore if unsupported before stop
        }
        try {
          recorder.stop();
        } catch {
          finish(null);
        }
      } else if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          finish(null);
        }
      }
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeCandidate });
      finish(blob.size > 0 ? blob : null);
    };
    recorder.onerror = () => finish(null);

    safetyTimer = setTimeout(() => {
      if (recorder.state !== 'inactive') {
        stopRecorderSafely();
      } else {
        const blob = new Blob(chunks, { type: mimeCandidate });
        finish(blob.size > 0 ? blob : null);
      }
    }, totalMs + 6000);

    const startTime = performance.now();
    // Draw frame 0 synchronously before starting recorder
    drawBattleFrame(ctx, width, height, 0, totalSec, choreography, embers, true);
    try {
      recorder.start(150);
    } catch {
      finish(null);
      return;
    }

    const step = (now: number) => {
      if (settled) return;
      const elapsedMs = now - startTime;
      const tSec = Math.min(totalSec, Math.max(0, elapsedMs / 1000));
      drawBattleFrame(ctx, width, height, tSec, totalSec, choreography, embers, true);
      if (onProgress) {
        onProgress(Math.min(99, Math.round((elapsedMs / totalMs) * 100)));
      }

      if (elapsedMs >= totalMs) {
        stopRecorderSafely();
        return;
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
  });
}
