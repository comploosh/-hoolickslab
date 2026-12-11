import React, { useEffect, useRef } from 'react';
import type { HolikParticle, PaletteId, ToolId } from '../types/holik';
import { initAudio, playTone } from '../utils/audio';
import { computeProximityLinks } from '../utils/holikIdentity';
import {
  advanceParticleTrail,
  getTrailMaxPoints,
  type TrailPoint,
} from '../utils/stageTrails';

interface StageCanvasProps {
  particlesRef: React.MutableRefObject<HolikParticle[]>;
  tool: ToolId;
  onSelectTool: (tool: ToolId) => void;
  palette: PaletteId;
  gravity: number;
  size: number;
  bounce: number;
  trailLevel: number;
  creaturesMode: boolean;
  energyPulseUntilRef: React.MutableRefObject<number>;
  selectedHolikId: number | null;
  isMicroscopeVisible: boolean;
  onSelectHolik: (id: number) => void;
  onSpawnParticle: (x: number, y: number, vx?: number, vy?: number) => void;
  onBurst: (cx?: number, cy?: number, count?: number, speed?: number) => void;
  onClear: () => void;
  onStatsTick: (count: number, fps: number) => void;
  stageSizeRef: React.MutableRefObject<{ width: number; height: number }>;
  visible: boolean;
}

const TOOL_HINTS: Record<ToolId, string> = {
  spawn: 'לחצו וגררו על הבמה כדי ליצור חוליקים',
  attract: 'לחצו וגררו כדי למשוך חוליקים ולעורר קווי אנרגיה ביניהם',
  repel: 'לחצו וגררו כדי להדוף חוליקים לכל הכיוונים',
  vortex: 'לחצו וגררו כדי ליצור מערבולת וקשרים זוהרים בין שכנים',
};

const TOOL_BUTTONS: { id: ToolId; label: string; keyHint: string }[] = [
  { id: 'spawn', label: '✨ הוספה', keyHint: '1' },
  { id: 'attract', label: '🧲 משיכה', keyHint: '2' },
  { id: 'repel', label: '💥 דחייה', keyHint: '3' },
  { id: 'vortex', label: '🌀 מערבולת', keyHint: '4' },
];

export const StageCanvas: React.FC<StageCanvasProps> = ({
  particlesRef,
  tool,
  onSelectTool,
  palette,
  gravity,
  size,
  bounce,
  trailLevel,
  creaturesMode,
  energyPulseUntilRef,
  selectedHolikId,
  isMicroscopeVisible,
  onSelectHolik,
  onSpawnParticle,
  onBurst,
  onClear,
  onStatsTick,
  stageSizeRef,
  visible,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ x: 0, y: 0, active: false, down: false });
  const trailsRef = useRef<Map<number, TrailPoint[]>>(new Map());

  // Keep fresh state in refs for the 60Hz animation loop
  const propsRef = useRef({
    tool,
    palette,
    gravity,
    size,
    bounce,
    trailLevel,
    creaturesMode,
    selectedHolikId,
    isMicroscopeVisible,
    onSelectHolik,
    onSpawnParticle,
    onBurst,
    onStatsTick,
  });

  useEffect(() => {
    propsRef.current = {
      tool,
      palette,
      gravity,
      size,
      bounce,
      trailLevel,
      creaturesMode,
      selectedHolikId,
      isMicroscopeVisible,
      onSelectHolik,
      onSpawnParticle,
      onBurst,
      onStatsTick,
    };
  });

  useEffect(() => {
    if (!visible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resizeCanvas = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(280, Math.floor(rect.width));
      const h = Math.max(320, Math.floor(rect.height));
      stageSizeRef.current = { width: w, height: h };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resizeCanvas();
    const ro =
      typeof ResizeObserver !== 'undefined' && canvas.parentElement
        ? new ResizeObserver(resizeCanvas)
        : null;
    if (ro && canvas.parentElement) {
      ro.observe(canvas.parentElement);
    }
    window.addEventListener('resize', resizeCanvas);

    let animId = 0;
    let lastTime = performance.now();
    let frameCounter = 0;
    let fpsTimer = 0;

    const drawFrame = (now: number) => {
      const dt = Math.min(100, Math.max(0, now - lastTime));
      lastTime = now;
      frameCounter++;
      fpsTimer += dt;

      const latest = propsRef.current;
      const particles = particlesRef.current;
      const { width, height } = stageSizeRef.current;

      if (fpsTimer >= 400) {
        const fps = Math.min(60, Math.round((frameCounter * 1000) / fpsTimer));
        latest.onStatsTick(particles.length, fps);
        frameCounter = 0;
        fpsTimer = 0;
      }

      if (width > 0 && height > 0) {
        ctx.clearRect(0, 0, width, height);

        const ptr = pointerRef.current;
        if (ptr.down && latest.tool === 'spawn') {
          for (let i = 0; i < 3; i++) {
            latest.onSpawnParticle(
              ptr.x + (Math.random() - 0.5) * 14,
              ptr.y + (Math.random() - 0.5) * 14
            );
          }
          if (Math.random() < 0.25) {
            playTone(320 + Math.random() * 360, 0.05, 'sine', 0.03);
          }
        }

        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];

          if (ptr.down && latest.tool !== 'spawn') {
            const dx = ptr.x - p.x;
            const dy = ptr.y - p.y;
            const distSq = dx * dx + dy * dy;
            const dist = Math.sqrt(distSq) || 1;
            if (dist < 260) {
              const force = (1 - dist / 260) * 1.4;
              if (latest.tool === 'attract') {
                p.vx += (dx / dist) * force * 0.9;
                p.vy += (dy / dist) * force * 0.9;
              } else if (latest.tool === 'repel') {
                p.vx -= (dx / dist) * force * 1.8;
                p.vy -= (dy / dist) * force * 1.8;
              } else if (latest.tool === 'vortex') {
                p.vx += (-dy / dist) * force * 1.3 + (dx / dist) * 0.18;
                p.vy += (dx / dist) * force * 1.3 + (dy / dist) * 0.18;
              }
            }
          }

          if (!Number.isFinite(p.vx)) p.vx = 0;
          if (!Number.isFinite(p.vy)) p.vy = 0;
          if (!Number.isFinite(p.x)) p.x = width / 2;
          if (!Number.isFinite(p.y)) p.y = height / 2;

          p.vy += latest.gravity;
          p.vx *= 0.992;
          p.vy *= 0.992;
          p.x += p.vx;
          p.y += p.vy;

          if (width >= p.r * 2) {
            if (p.x - p.r < 0) {
              p.x = p.r;
              p.vx = Math.abs(p.vx) * latest.bounce;
            } else if (p.x + p.r > width) {
              p.x = width - p.r;
              p.vx = -Math.abs(p.vx) * latest.bounce;
            }
          } else {
            p.x = width / 2;
            p.vx = 0;
          }

          if (height >= p.r * 2) {
            if (p.y - p.r < 0) {
              p.y = p.r;
              p.vy = Math.abs(p.vy) * latest.bounce;
            } else if (p.y + p.r > height) {
              p.y = height - p.r;
              p.vy = -Math.abs(p.vy) * latest.bounce;
              p.vx *= 0.96;
            }
          } else {
            p.y = height / 2;
            p.vy = 0;
          }

          p.blinkTimer -= 1;
          if (p.blinkTimer < -8) {
            p.blinkTimer = 120 + Math.random() * 200;
          }
        }

        // Enhanced simulation interaction: subtle aura & thin energy links
        // when Holikim get close to each other in "attract" or "vortex" mode
        const isAuraTool = latest.tool === 'attract' || latest.tool === 'vortex';
        const isPulseActive = now < energyPulseUntilRef.current;
        if ((isAuraTool || isPulseActive) && particles.length > 1) {
          const links = computeProximityLinks(particles, 62, 3);
          const connectedIdx = new Set<number>();

          ctx.save();
          ctx.lineWidth = 1;
          for (let k = 0; k < links.length; k++) {
            const link = links[k];
            const pa = particles[link.i];
            const pb = particles[link.j];
            connectedIdx.add(link.i);
            connectedIdx.add(link.j);

            const alpha = (0.12 + link.intensity * 0.34).toFixed(3);
            ctx.strokeStyle =
              latest.tool === 'vortex'
                ? `rgba(56, 189, 248, ${alpha})`
                : `rgba(251, 191, 36, ${alpha})`;
            ctx.beginPath();
            ctx.moveTo(pa.x, pa.y);
            ctx.lineTo(pb.x, pb.y);
            ctx.stroke();
          }

          // Subtle soft halo around particles participating in proximity clusters
          connectedIdx.forEach((idx) => {
            const p = particles[idx];
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r + 4.5, 0, Math.PI * 2);
            ctx.strokeStyle =
              latest.tool === 'vortex'
                ? 'rgba(34, 211, 238, 0.20)'
                : 'rgba(251, 191, 36, 0.20)';
            ctx.lineWidth = 1.2;
            ctx.stroke();
          });
          ctx.restore();
        }

        if (ptr.active && latest.tool !== 'spawn') {
          ctx.beginPath();
          ctx.arc(ptr.x, ptr.y, ptr.down ? 52 : 36, 0, Math.PI * 2);
          ctx.strokeStyle =
            latest.tool === 'repel'
              ? 'rgba(244, 63, 94, 0.45)'
              : latest.tool === 'vortex'
                ? 'rgba(34, 211, 238, 0.45)'
                : 'rgba(251, 191, 36, 0.45)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        const maxTrailPoints = getTrailMaxPoints(latest.trailLevel);
        const activeIds = new Set<number>();

        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          activeIds.add(p.id);

          const nextTrail = advanceParticleTrail(
            trailsRef.current.get(p.id),
            p.x,
            p.y,
            p.vx,
            p.vy,
            maxTrailPoints
          );
          if (nextTrail.length > 0) {
            trailsRef.current.set(p.id, nextTrail);
          } else {
            trailsRef.current.delete(p.id);
          }

          if (nextTrail.length > 1) {
            ctx.save();
            for (let t = 0; t < nextTrail.length - 1; t++) {
              const pt = nextTrail[t];
              const progress = (t + 1) / nextTrail.length;
              ctx.globalAlpha = progress * 0.28;
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, Math.max(1.2, p.r * (0.35 + progress * 0.45)), 0, Math.PI * 2);
              ctx.fillStyle = p.color;
              ctx.fill();
            }
            ctx.restore();
          }

          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.fill();

          if (latest.creaturesMode && p.r >= 5) {
            const isBlinking = p.blinkTimer < 0;
            const eyeOffsetX = p.r * 0.34;
            const eyeOffsetY = -p.r * 0.14;
            const eyeR = Math.max(1.1, p.r * 0.18);

            if (!isBlinking) {
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.arc(p.x - eyeOffsetX, p.y + eyeOffsetY, eyeR, 0, Math.PI * 2);
              ctx.arc(p.x + eyeOffsetX, p.y + eyeOffsetY, eyeR, 0, Math.PI * 2);
              ctx.fill();

              const lookAngle = ptr.active
                ? Math.atan2(ptr.y - p.y, ptr.x - p.x)
                : Math.atan2(p.vy, p.vx);
              const pxOff = Math.cos(lookAngle) * (eyeR * 0.35);
              const pyOff = Math.sin(lookAngle) * (eyeR * 0.35);

              ctx.fillStyle = '#0f172a';
              ctx.beginPath();
              ctx.arc(
                p.x - eyeOffsetX + pxOff,
                p.y + eyeOffsetY + pyOff,
                eyeR * 0.55,
                0,
                Math.PI * 2
              );
              ctx.arc(
                p.x + eyeOffsetX + pxOff,
                p.y + eyeOffsetY + pyOff,
                eyeR * 0.55,
                0,
                Math.PI * 2
              );
              ctx.fill();
            } else {
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.moveTo(p.x - eyeOffsetX - eyeR, p.y + eyeOffsetY);
              ctx.lineTo(p.x - eyeOffsetX + eyeR, p.y + eyeOffsetY);
              ctx.moveTo(p.x + eyeOffsetX - eyeR, p.y + eyeOffsetY);
              ctx.lineTo(p.x + eyeOffsetX + eyeR, p.y + eyeOffsetY);
              ctx.stroke();
            }
          }
        }

        if (trailsRef.current.size > activeIds.size) {
          for (const id of trailsRef.current.keys()) {
            if (!activeIds.has(id)) {
              trailsRef.current.delete(id);
            }
          }
        }

        if (latest.isMicroscopeVisible && latest.selectedHolikId !== null) {
          const target = particles.find((pt) => pt.id === latest.selectedHolikId);
          if (target) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(target.x, target.y, target.r + 9, 0, Math.PI * 2);
            ctx.strokeStyle = '#22d3ee';
            ctx.lineWidth = 2;
            ctx.setLineDash([4, 3]);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      animId = requestAnimationFrame(drawFrame);
    };

    animId = requestAnimationFrame(drawFrame);

    return () => {
      cancelAnimationFrame(animId);
      ro?.disconnect();
      window.removeEventListener('resize', resizeCanvas);
    };
  }, [visible, particlesRef, stageSizeRef, energyPulseUntilRef]);

  // Reset pointer & re-measure when stage visibility changes
  useEffect(() => {
    if (!visible) {
      pointerRef.current.active = false;
      pointerRef.current.down = false;
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || !canvas.parentElement) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(280, Math.floor(rect.width));
    const h = Math.max(320, Math.floor(rect.height));
    stageSizeRef.current = { width: w, height: h };
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }, [visible, stageSizeRef]);

  const updatePointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    pointerRef.current.x = e.clientX - rect.left;
    pointerRef.current.y = e.clientY - rect.top;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    initAudio();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic/non-capturable pointer events
    }
    updatePointerPos(e);
    pointerRef.current.active = true;
    pointerRef.current.down = true;

    if (isMicroscopeVisible && particlesRef.current.length > 0) {
      let best: HolikParticle | null = null;
      let bestDist = 42;
      for (const p of particlesRef.current) {
        const d = Math.hypot(p.x - pointerRef.current.x, p.y - pointerRef.current.y);
        if (d < bestDist) {
          bestDist = d;
          best = p;
        }
      }
      if (best) {
        onSelectHolik(best.id);
        playTone(700, 0.08, 'sine', 0.06);
        return;
      }
    }

    if (tool === 'spawn') {
      onBurst(pointerRef.current.x, pointerRef.current.y, 8, 4.5);
    }
  };

  return (
    <section
      id="stage-section"
      className={`${visible ? 'flex' : 'hidden'} lg:col-span-8 flex-col gap-3`}
    >
      <div className="relative flex-1 min-h-[380px] sm:min-h-[480px] lg:min-h-[560px] rounded-2xl overflow-hidden border border-slate-700/60 canvas-grid-bg shadow-2xl">
        <canvas
          ref={canvasRef}
          id="holikim-canvas"
          data-testid="holikim-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={(e) => {
            updatePointerPos(e);
            pointerRef.current.active = true;
          }}
          onPointerUp={() => {
            pointerRef.current.down = false;
          }}
          onPointerCancel={() => {
            pointerRef.current.active = false;
            pointerRef.current.down = false;
          }}
          onPointerLeave={() => {
            pointerRef.current.active = false;
            pointerRef.current.down = false;
          }}
          className="w-full h-full block cursor-crosshair touch-none"
        />

        {/* Floating Top-Right Hint */}
        <div className="pointer-events-none absolute top-3 right-3 px-3 py-1.5 rounded-xl bg-slate-950/80 backdrop-blur-md border border-slate-700/60 text-xs text-slate-200 flex items-center gap-2 shadow-md">
          <span className="text-amber-300" aria-hidden="true">
            ●
          </span>
          <span id="hint-text">{TOOL_HINTS[tool]}</span>
        </div>

        {/* Floating Bottom Tool Bar */}
        <div className="absolute bottom-3 inset-x-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 glass-panel px-2.5 py-2 rounded-2xl shadow-lg">
            {TOOL_BUTTONS.map((btn) => {
              const active = tool === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  data-tool={btn.id}
                  onClick={() => onSelectTool(btn.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'text-slate-200 hover:bg-slate-800/90'
                  }`}
                >
                  <span>{btn.label}</span>
                  <kbd
                    className={`px-1.5 py-0.5 text-[10px] rounded font-mono ${
                      active ? 'bg-black/20' : 'bg-white/10'
                    }`}
                  >
                    {btn.keyHint}
                  </kbd>
                </button>
              );
            })}
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5 glass-panel px-2.5 py-2 rounded-2xl shadow-lg">
            <button
              id="btn-burst"
              type="button"
              onClick={() => onBurst()}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white transition cursor-pointer"
            >
              🎆 פיצוץ מרכזי
            </button>
            <button
              id="btn-clear"
              type="button"
              onClick={onClear}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-rose-600/80 text-slate-200 hover:text-white transition cursor-pointer"
            >
              🗑️ נקה
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
