import React, { useEffect, useRef, useState } from 'react';
import type { HolikParticle } from '../types/holik';
import {
  formatHolikOptionLabel,
  getHolikSpeciesInfo,
  HOLIK_SPECIES,
} from '../utils/holikIdentity';
import {
  getMicroscopeDetailState,
  MICROSCOPE_DEPTH_STAGES,
} from '../utils/microscopeLod';

interface MicroscopePanelProps {
  particlesRef: React.MutableRefObject<HolikParticle[]>;
  particleSnapshot: HolikParticle[];
  selectedHolikId: number | null;
  onSelectHolik: (id: number | null) => void;
  creaturesMode: boolean;
  onSpawnMicroHolik: () => void;
  onPickRandomHolik: () => void;
}

export const MicroscopePanel: React.FC<MicroscopePanelProps> = ({
  particlesRef,
  particleSnapshot,
  selectedHolikId,
  onSelectHolik,
  creaturesMode,
  onSpawnMicroHolik,
  onPickRandomHolik,
}) => {
  const [zoom, setZoom] = useState(80);
  const microCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const speedRef = useRef<HTMLSpanElement | null>(null);
  const coordsRef = useRef<HTMLSpanElement | null>(null);

  const selectedParticle =
    particleSnapshot.find((p) => p.id === selectedHolikId) ||
    particlesRef.current.find((p) => p.id === selectedHolikId) ||
    null;

  const speciesInfo = getHolikSpeciesInfo(selectedParticle?.speciesId);
  const detailState = getMicroscopeDetailState(zoom);

  useEffect(() => {
    const canvas = microCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let stageW = 0;
    let stageH = 0;

    const updateSize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      stageW = Math.floor(rect.width);
      stageH = Math.floor(rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(stageW * dpr);
      const targetH = Math.round(stageH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    let resizeRafId = 0;
    const scheduleUpdateSize = () => {
      if (resizeRafId) return;
      resizeRafId = requestAnimationFrame(() => {
        resizeRafId = 0;
        updateSize();
      });
    };

    updateSize();
    const ro =
      typeof ResizeObserver !== 'undefined' && canvas.parentElement
        ? new ResizeObserver(scheduleUpdateSize)
        : null;
    if (ro && canvas.parentElement) {
      ro.observe(canvas.parentElement);
    }
    window.addEventListener('resize', scheduleUpdateSize);

    const render = () => {
      if (stageW > 0 && stageH > 0) {
        const w = stageW;
        const h = stageH;
        ctx.clearRect(0, 0, w, h);

          // Scientific optical stage rings & degree ticks
          const cx = w / 2;
          const cy = h / 2;
          const ringR = Math.min(w, h) * 0.43;

          ctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(cx, 12);
          ctx.lineTo(cx, h - 12);
          ctx.moveTo(12, cy);
          ctx.lineTo(w - 12, cy);
          ctx.stroke();

          // Micrometer tick marks along axes (spacing responds to zoom scale)
          const tickStep = Math.max(10, Math.round(20 - (zoom / 200) * 6));
          for (let offset = -ringR; offset <= ringR; offset += tickStep) {
            ctx.beginPath();
            ctx.moveTo(cx + offset, cy - 4);
            ctx.lineTo(cx + offset, cy + 4);
            ctx.moveTo(cx - 4, cy + offset);
            ctx.lineTo(cx + 4, cy + offset);
            ctx.stroke();
          }

          // Outer calibrated reticle ring + degree notches
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.34)';
          ctx.beginPath();
          ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(34, 211, 238, 0.18)';
          ctx.setLineDash([4, 6]);
          ctx.beginPath();
          ctx.arc(cx, cy, ringR * 0.66, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          for (let deg = 0; deg < 360; deg += 15) {
            const rad = (deg * Math.PI) / 180;
            const inner = deg % 45 === 0 ? ringR - 10 : ringR - 5;
            ctx.strokeStyle =
              deg % 45 === 0 ? 'rgba(34, 211, 238, 0.5)' : 'rgba(34, 211, 238, 0.25)';
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(rad) * inner, cy + Math.sin(rad) * inner);
            ctx.lineTo(cx + Math.cos(rad) * ringR, cy + Math.sin(rad) * ringR);
            ctx.stroke();
          }

          const p = particlesRef.current.find((pt) => pt.id === selectedHolikId);
          if (p) {
            const detail = getMicroscopeDetailState(zoom);
            const zoomNorm = (detail.zoom - 15) / (200 - 15);
            const maxAllowedR = Math.min(w, h) * 0.38;
            const baseMacroR = Math.max(12, Math.min(22, p.r * 1.15));
            const magR = baseMacroR + (maxAllowedR - baseMacroR) * Math.pow(zoomNorm, 0.78);
            const t = performance.now() * 0.002;

            const safeHex = /^#[0-9a-fA-F]{6}$/.test(p.color) ? p.color : '#fbbf24';

            // --- STAGE 1: Macro Aura & Base Body ---
            const grad = ctx.createRadialGradient(
              cx - magR * 0.22,
              cy - magR * 0.22,
              Math.max(1, magR * 0.15),
              cx,
              cy,
              magR * 1.44
            );
            grad.addColorStop(0, safeHex);
            grad.addColorStop(0.65, `${safeHex}77`);
            grad.addColorStop(1, 'transparent');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(cx, cy, Math.max(2, magR * 1.44), 0, Math.PI * 2);
            ctx.fill();

            // Volumetric body shading
            const bodyGrad = ctx.createRadialGradient(
              cx - magR * 0.28,
              cy - magR * 0.28,
              Math.max(1, magR * 0.1),
              cx,
              cy,
              Math.max(2, magR)
            );
            bodyGrad.addColorStop(0, '#ffffff44');
            bodyGrad.addColorStop(0.35, p.color);
            bodyGrad.addColorStop(1, '#020617cc');

            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(cx, cy, Math.max(2, magR), 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = bodyGrad;
            ctx.beginPath();
            ctx.arc(cx, cy, Math.max(2, magR), 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = 'rgba(255,255,255,0.55)';
            ctx.lineWidth = 1.6 + detail.membraneAlpha * 0.9;
            ctx.stroke();

            // --- STAGE 2: Lipid Bilayer Membrane, Outer Cilia & Cytoplasmic Flow ---
            if (detail.membraneAlpha > 0.01) {
              ctx.save();
              ctx.globalAlpha = detail.membraneAlpha;

              // Undulating outer cilia hairs (batched into a single stroke)
              const ciliaCount = 32;
              const ciliaBaseLen = Math.max(3, magR * 0.085);
              ctx.strokeStyle = 'rgba(224, 242, 254, 0.52)';
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              for (let i = 0; i < ciliaCount; i++) {
                const baseAngle = (i / ciliaCount) * Math.PI * 2 + t * 0.12;
                const sway = Math.sin(t * 2.1 + i * 0.8 + p.id) * 0.14;
                const x1 = cx + Math.cos(baseAngle) * magR;
                const y1 = cy + Math.sin(baseAngle) * magR;
                const x2 = cx + Math.cos(baseAngle + sway) * (magR + ciliaBaseLen);
                const y2 = cy + Math.sin(baseAngle + sway) * (magR + ciliaBaseLen);
                ctx.moveTo(x1, y1);
                ctx.lineTo(x2, y2);
              }
              ctx.stroke();

              // Inner bilayer wall + phospholipid heads (batched)
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
              ctx.lineWidth = 1.3;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.arc(cx, cy, Math.max(1, magR * 0.89), t * 0.15, t * 0.15 + Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);

              const lipidCount = 24;
              const beadR = Math.max(0.8, magR * 0.018);
              ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
              ctx.beginPath();
              for (let i = 0; i < lipidCount; i++) {
                const a = (i / lipidCount) * Math.PI * 2 - t * 0.1;
                const lx = cx + Math.cos(a) * magR * 0.94;
                const ly = cy + Math.sin(a) * magR * 0.94;
                ctx.moveTo(lx + beadR, ly);
                ctx.arc(lx, ly, beadR, 0, Math.PI * 2);
              }
              ctx.fill();

              // Cytoplasmic swirl streams
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
              ctx.lineWidth = 1.2;
              for (let k = 0; k < 2; k++) {
                const arcOffset = t * (k === 0 ? 0.65 : -0.5) + k * Math.PI;
                ctx.beginPath();
                ctx.arc(cx, cy, Math.max(1, magR * (0.72 - k * 0.14)), arcOffset, arcOffset + Math.PI * 0.85);
                ctx.stroke();
              }

              ctx.restore();
            }

            // --- STAGE 3: Organelles (Mitochondria, Vacuoles) & Species Anatomy ---
            if (detail.organellesAlpha > 0.01) {
              ctx.save();
              ctx.globalAlpha = detail.organellesAlpha;

              // Clip internal organelles neatly inside the cell membrane
              ctx.beginPath();
              ctx.arc(cx, cy, Math.max(1, magR * 0.87), 0, Math.PI * 2);
              ctx.clip();

              // Species-specific internal structures
              if (p.speciesId === 'aurum') {
                // Golden crystal facets & shimmering micro-gold granules
                ctx.strokeStyle = 'rgba(253, 230, 138, 0.48)';
                ctx.lineWidth = 1.1;
                const sides = 6;
                for (let ring = 0; ring < 2; ring++) {
                  const polyR = magR * (0.58 + ring * 0.16);
                  ctx.beginPath();
                  for (let s = 0; s <= sides; s++) {
                    const ang = (s / sides) * Math.PI * 2 + t * (ring === 0 ? 0.22 : -0.15);
                    const px = cx + Math.cos(ang) * polyR;
                    const py = cy + Math.sin(ang) * polyR;
                    if (s === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                  }
                  ctx.stroke();
                }
              } else if (p.speciesId === 'vortex') {
                // Electric vortex turbine spirals & spark arcs
                ctx.strokeStyle = 'rgba(34, 211, 238, 0.6)';
                ctx.lineWidth = 1.3;
                for (let arm = 0; arm < 3; arm++) {
                  ctx.beginPath();
                  for (let step = 0; step <= 18; step++) {
                    const frac = step / 18;
                    const ang = arm * ((Math.PI * 2) / 3) + frac * 2.4 - t * 1.1;
                    const sr = magR * (0.24 + frac * 0.56);
                    const px = cx + Math.cos(ang) * sr;
                    const py = cy + Math.sin(ang) * sr;
                    if (step === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                  }
                  ctx.stroke();
                }
              } else {
                // Umbra shadow eclipse crescents & violet void rings
                ctx.strokeStyle = 'rgba(196, 181, 253, 0.5)';
                ctx.lineWidth = 1.4;
                for (let c = 0; c < 3; c++) {
                  const ca = (c / 3) * Math.PI * 2 + t * 0.3;
                  const ox = cx + Math.cos(ca) * magR * 0.45;
                  const oy = cy + Math.sin(ca) * magR * 0.45;
                  ctx.beginPath();
                  ctx.arc(ox, oy, Math.max(1, magR * 0.18), ca, ca + Math.PI * 1.25);
                  ctx.stroke();
                }
              }

              // Orbiting Mitochondria with inner cristae folds & vacuoles
              for (let m = 0; m < 5; m++) {
                const orbitA = (m / 5) * Math.PI * 2 + (p.id % 7) * 0.4 + t * (m % 2 === 0 ? 0.25 : -0.2);
                const dist = magR * (0.5 + (m % 3) * 0.11);
                const mx = cx + Math.cos(orbitA) * dist;
                const my = cy + Math.sin(orbitA) * dist;

                if (m % 2 === 0) {
                  // Capsule mitochondrion
                  ctx.save();
                  ctx.translate(mx, my);
                  ctx.rotate(orbitA + Math.PI / 2);
                  const mw = Math.max(3, magR * 0.14);
                  const mh = Math.max(1.8, magR * 0.068);
                  ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
                  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
                  ctx.lineWidth = 1;
                  ctx.beginPath();
                  ctx.ellipse(0, 0, mw, mh, 0, 0, Math.PI * 2);
                  ctx.fill();
                  ctx.stroke();

                  // Cristae zigzag line inside mitochondrion
                  ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
                  ctx.lineWidth = 0.9;
                  ctx.beginPath();
                  ctx.moveTo(-mw * 0.65, 0);
                  ctx.lineTo(-mw * 0.25, -mh * 0.45);
                  ctx.lineTo(0, mh * 0.45);
                  ctx.lineTo(mw * 0.25, -mh * 0.45);
                  ctx.lineTo(mw * 0.65, 0);
                  ctx.stroke();
                  ctx.restore();
                } else {
                  // Translucent vacuole bubble
                  const vr = Math.max(2, magR * 0.075);
                  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
                  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
                  ctx.lineWidth = 0.9;
                  ctx.beginPath();
                  ctx.arc(mx, my, vr, 0, Math.PI * 2);
                  ctx.fill();
                  ctx.stroke();
                }
              }

              ctx.restore();
            }

            // --- STAGE 4: Cell Nucleus, Chromatin & Anatomical Micro-Callouts ---
            const nucX = cx;
            const nucY = creaturesMode ? cy + magR * 0.2 : cy;
            const nucR = Math.max(3, magR * 0.29);

            if (detail.nucleusAlpha > 0.01) {
              ctx.save();
              ctx.globalAlpha = detail.nucleusAlpha;

              // Nucleus body
              const nucGrad = ctx.createRadialGradient(
                nucX - nucR * 0.25,
                nucY - nucR * 0.25,
                Math.max(0.5, nucR * 0.1),
                nucX,
                nucY,
                nucR
              );
              nucGrad.addColorStop(0, 'rgba(34, 211, 238, 0.45)');
              nucGrad.addColorStop(0.6, 'rgba(15, 23, 42, 0.76)');
              nucGrad.addColorStop(1, 'rgba(2, 6, 23, 0.92)');

              ctx.fillStyle = nucGrad;
              ctx.beginPath();
              ctx.arc(nucX, nucY, nucR, 0, Math.PI * 2);
              ctx.fill();

              // Nuclear envelope with nuclear pores (dashed arcs)
              ctx.strokeStyle = 'rgba(103, 232, 249, 0.78)';
              ctx.lineWidth = 1.6;
              ctx.setLineDash([Math.max(4, nucR * 0.25), Math.max(2, nucR * 0.1)]);
              ctx.beginPath();
              ctx.arc(nucX, nucY, nucR, t * 0.3, t * 0.3 + Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);

              // Chromatin filament loops inside nucleus
              ctx.strokeStyle = 'rgba(251, 191, 36, 0.48)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              for (let step = 0; step <= 24; step++) {
                const a = (step / 24) * Math.PI * 2;
                const rWave = nucR * (0.48 + Math.sin(a * 3 + t) * 0.18);
                const px = nucX + Math.cos(a) * rWave;
                const py = nucY + Math.sin(a) * rWave;
                if (step === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.closePath();
              ctx.stroke();

              // Dense bright nucleolus core
              ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
              ctx.beginPath();
              ctx.arc(nucX, nucY, Math.max(1.5, nucR * 0.22), 0, Math.PI * 2);
              ctx.fill();

              // Micro-callout leader labels when specimen is large enough
              if (magR >= 65) {
                ctx.font = '600 10px "Heebo", sans-serif';
                ctx.fillStyle = 'rgba(165, 243, 252, 0.9)';
                ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
                ctx.lineWidth = 0.9;

                // Membrane callout (top-right edge)
                const memPx = cx + magR * 0.72;
                const memPy = cy - magR * 0.64;
                const memLabelX = Math.min(w - 50, memPx + 18);
                ctx.beginPath();
                ctx.moveTo(memPx, memPy);
                ctx.lineTo(Math.min(w - 52, memPx + 14), memPy - 10);
                ctx.stroke();
                ctx.fillText('ממברנה', memLabelX, Math.max(14, memPy - 8));

                // Nucleus callout (bottom-left)
                const nPx = nucX - nucR * 0.72;
                const nPy = nucY + nucR * 0.65;
                const nucEndX = Math.max(48, nPx - 16);
                ctx.beginPath();
                ctx.moveTo(nPx, nPy);
                ctx.lineTo(nucEndX, nPy + 12);
                ctx.stroke();
                ctx.fillText('גרעין', Math.max(8, nucEndX - 28), Math.min(h - 14, nPy + 15));
              }

              ctx.restore();
            }

            // --- STAGE 5: DNA Double Helix, Hex Quantum Nano-Lattice & Micro-Code ---
            if (detail.quantumDnaAlpha > 0.01) {
              ctx.save();
              ctx.globalAlpha = detail.quantumDnaAlpha;

              // Subtle quantum nano-lattice inside cell core (batched single path)
              ctx.save();
              ctx.beginPath();
              ctx.arc(cx, cy, Math.max(2, magR * 0.85), 0, Math.PI * 2);
              ctx.clip();
              ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
              ctx.lineWidth = 0.8;
              const hexStep = Math.max(16, magR * 0.24);
              ctx.beginPath();
              for (let gx = cx - magR; gx <= cx + magR; gx += hexStep) {
                ctx.moveTo(gx, cy - magR);
                ctx.lineTo(gx, cy + magR);
              }
              for (let gy = cy - magR; gy <= cy + magR; gy += hexStep) {
                ctx.moveTo(cx - magR, gy);
                ctx.lineTo(cx + magR, gy);
              }
              ctx.stroke();
              ctx.restore();

              // Spinning Holik-DNA double helix across nucleus
              const helixLen = nucR * 1.45;
              const helixAmp = Math.max(3, nucR * 0.26);
              const steps = 16;

              ctx.save();
              ctx.translate(nucX, nucY);
              ctx.rotate(-0.28);

              // Base-pair rungs (batched single path)
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              for (let i = 1; i < steps; i++) {
                const x = -helixLen / 2 + (i / steps) * helixLen;
                const phase = i * 0.65 + t * 2.4;
                const y1 = Math.sin(phase) * helixAmp;
                const y2 = -Math.sin(phase) * helixAmp;
                ctx.moveTo(x, y1);
                ctx.lineTo(x, y2);
              }
              ctx.stroke();

              // Strand A (Cyan)
              ctx.strokeStyle = '#38bdf8';
              ctx.lineWidth = 1.7;
              ctx.beginPath();
              for (let i = 0; i <= steps; i++) {
                const x = -helixLen / 2 + (i / steps) * helixLen;
                const y = Math.sin(i * 0.65 + t * 2.4) * helixAmp;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
              }
              ctx.stroke();

              // Strand B (Gold)
              ctx.strokeStyle = '#fbbf24';
              ctx.lineWidth = 1.7;
              ctx.beginPath();
              for (let i = 0; i <= steps; i++) {
                const x = -helixLen / 2 + (i / steps) * helixLen;
                const y = -Math.sin(i * 0.65 + t * 2.4) * helixAmp;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
              }
              ctx.stroke();
              ctx.restore();

              // Projected holographic specimen micro-code inside cell
              ctx.font = '700 9px "Fira Code", monospace';
              ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
              ctx.textAlign = 'center';
              ctx.fillText(p.holikCode, nucX, nucY + nucR + 13);
              ctx.textAlign = 'start';

              ctx.restore();
            }

            // --- Eyes (with progressive Iris Fibers & Corneal Glint at high zoom) ---
            if (creaturesMode) {
              const eyeOffX = magR * 0.34;
              const eyeOffY = -magR * 0.2;
              const eyeR = Math.max(3, magR * 0.165);
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.arc(cx - eyeOffX, cy + eyeOffY, eyeR, 0, Math.PI * 2);
              ctx.arc(cx + eyeOffX, cy + eyeOffY, eyeR, 0, Math.PI * 2);
              ctx.fill();

              const lookAngle = Math.atan2(p.vy, p.vx);
              const pxOff = Math.cos(lookAngle) * eyeR * 0.32;
              const pyOff = Math.sin(lookAngle) * eyeR * 0.32;
              const pupilR = Math.max(1.5, eyeR * 0.54);

              // Iris ring + batched fine iris fibers at stage 4+
              if (detail.nucleusAlpha > 0.05) {
                ctx.save();
                ctx.globalAlpha = detail.nucleusAlpha;
                for (const side of [-1, 1]) {
                  const ex = cx + side * eyeOffX + pxOff * 0.7;
                  const ey = cy + eyeOffY + pyOff * 0.7;
                  ctx.fillStyle = speciesInfo.accentColor;
                  ctx.beginPath();
                  ctx.arc(ex, ey, Math.max(1.8, pupilR * 1.32), 0, Math.PI * 2);
                  ctx.fill();

                  ctx.strokeStyle = 'rgba(15, 23, 42, 0.6)';
                  ctx.lineWidth = 0.8;
                  ctx.beginPath();
                  for (let f = 0; f < 10; f++) {
                    const fa = (f / 10) * Math.PI * 2;
                    ctx.moveTo(ex + Math.cos(fa) * pupilR * 0.5, ey + Math.sin(fa) * pupilR * 0.5);
                    ctx.lineTo(ex + Math.cos(fa) * pupilR * 1.28, ey + Math.sin(fa) * pupilR * 1.28);
                  }
                  ctx.stroke();
                }
                ctx.restore();
              }

              ctx.fillStyle = '#0f172a';
              ctx.beginPath();
              ctx.arc(cx - eyeOffX + pxOff, cy + eyeOffY + pyOff, pupilR, 0, Math.PI * 2);
              ctx.arc(cx + eyeOffX + pxOff, cy + eyeOffY + pyOff, pupilR, 0, Math.PI * 2);
              ctx.fill();

              // Corneal reflection highlight
              if (detail.membraneAlpha > 0.1) {
                ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
                const glintR = Math.max(1, pupilR * 0.35);
                ctx.beginPath();
                ctx.arc(
                  cx - eyeOffX + pxOff - pupilR * 0.3,
                  cy + eyeOffY + pyOff - pupilR * 0.3,
                  glintR,
                  0,
                  Math.PI * 2
                );
                ctx.arc(
                  cx + eyeOffX + pxOff - pupilR * 0.3,
                  cy + eyeOffY + pyOff - pupilR * 0.3,
                  glintR,
                  0,
                  Math.PI * 2
                );
                ctx.fill();
              }
            }

            if (speedRef.current) {
              speedRef.current.textContent = Math.hypot(p.vx, p.vy).toFixed(2);
            }
            if (coordsRef.current) {
              coordsRef.current.textContent = `(${Math.round(p.x)}, ${Math.round(p.y)})`;
            }
          }
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(animId);
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      ro?.disconnect();
      window.removeEventListener('resize', scheduleUpdateSize);
    };
  }, [particlesRef, selectedHolikId, zoom, creaturesMode, speciesInfo.accentColor]);

  const list = particleSnapshot.slice(0, 60);
  const calibrationMicrons = Math.max(1, Math.round(320 / zoom));

  return (
    <div id="panel-microscope" className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white">
            🔬 סריקת חוליקים — מעבדת מיקרוסקופ אופטית
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            בחרו חוליק מהרשימה, הגדילו בעדשת המעבדה כדי לחשוף אברונים, גרעין ו-DNA ובחנו את המין ותת-המין שלו
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            id="btn-spawn-micro-holik"
            type="button"
            onClick={onSpawnMicroHolik}
            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition cursor-pointer"
          >
            ✨ צור חוליק חדש
          </button>
          <button
            id="btn-pick-random-holik"
            type="button"
            onClick={onPickRandomHolik}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition cursor-pointer"
          >
            🎲 בחר אקראי
          </button>
        </div>
      </div>

      {/* Scientific Lab Instrument + Specimen Card Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Magnification Viewport + Compact Lab Specimen Card Beside It */}
        <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          {/* Optical Viewport */}
          <div className="md:col-span-7 flex flex-col gap-3">
            <div className="relative rounded-2xl overflow-hidden border border-cyan-500/40 bg-slate-950 lab-grid-bg h-72 sm:h-80 flex items-center justify-center shadow-inner">
              <canvas ref={microCanvasRef} id="microscope-canvas" className="w-full h-full block" />

              {/* Top Instrument Readouts */}
              <div className="pointer-events-none absolute top-3 inset-x-3 flex items-center justify-between gap-2 text-[11px] font-mono-tech">
                <span className="px-2.5 py-1 rounded-md bg-slate-950/90 border border-cyan-500/40 text-cyan-300">
                  הגדלה: <strong id="val-zoom">{zoom}</strong>x
                </span>
                <span
                  data-testid="microscope-depth-stage"
                  className="px-2.5 py-1 rounded-md bg-slate-950/90 border border-emerald-500/40 text-emerald-300"
                >
                  שכבה {detailState.stage}/5 · {detailState.stageLabel}
                </span>
                <span className="hidden sm:inline px-2.5 py-1 rounded-md bg-slate-950/90 border border-slate-700 text-slate-300">
                  {selectedParticle ? `דגימה #${selectedParticle.id}` : 'ללא נעילה'}
                </span>
              </div>

              {/* Bottom Calibration Bar */}
              <div className="pointer-events-none absolute bottom-2.5 inset-x-3 flex items-center justify-between text-[10px] font-mono-tech text-cyan-400/80">
                <span>רשת קליברציה: {calibrationMicrons}μm</span>
                <span>שדה אופטי פעיל · חדירות שכבה {detailState.stage}</span>
              </div>

              {!selectedParticle && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400 bg-slate-950/60">
                  אין חוליקים — לחצו על &quot;צור חוליק חדש&quot; למעלה
                </div>
              )}
            </div>

            {/* Zoom Control + 5-Stage Progressive Depth Selector */}
            <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-800 space-y-2.5">
              <label htmlFor="slider-zoom" className="flex justify-between text-xs">
                <span className="text-slate-300 font-medium">זום מיקרוסקופ (15x – 200x)</span>
                <span className="text-cyan-300 font-bold font-mono-tech">
                  {zoom}x · {detailState.stageLabel}
                </span>
              </label>
              <input
                id="slider-zoom"
                type="range"
                min="15"
                max="200"
                step="5"
                value={zoom}
                onChange={(e) => setZoom(parseInt(e.target.value, 10))}
                className="w-full cursor-pointer"
              />
              <div className="grid grid-cols-5 gap-1.5 pt-0.5">
                {MICROSCOPE_DEPTH_STAGES.map((st) => {
                  const unlocked = zoom >= st.minZoom;
                  const active = detailState.stage === st.stage;
                  return (
                    <button
                      key={st.stage}
                      type="button"
                      data-testid={`depth-stage-btn-${st.stage}`}
                      onClick={() => setZoom(st.targetZoom)}
                      className={`px-1.5 py-1.5 rounded-lg text-[10px] font-bold border transition cursor-pointer text-center ${
                        active
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : unlocked
                          ? 'bg-slate-800/80 border-slate-700 text-slate-200 hover:border-cyan-500/50'
                          : 'bg-slate-950/70 border-slate-800/70 text-slate-500 hover:text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-mono-tech text-[9px] opacity-80">{st.targetZoom}x</div>
                      <div className="truncate">{st.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Precision Specimen Details Card Right Next to Magnification */}
          <div className="md:col-span-5 flex flex-col justify-between gap-3 p-4 rounded-2xl bg-slate-950/85 border border-cyan-500/30">
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-bold text-cyan-300">
                  כרטיסיית דגימה מעבדתית
                </span>
                {selectedParticle && (
                  <span
                    className="w-3 h-3 rounded-full border border-white/40 shrink-0"
                    style={{ backgroundColor: selectedParticle.color }}
                    title={selectedParticle.color}
                  />
                )}
              </div>

              {selectedParticle ? (
                <dl className="space-y-2.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
                    <dt className="text-[11px] text-slate-400 mb-0.5">שם מדעי</dt>
                    <dd
                      data-testid="microscope-scientific-name"
                      dir="ltr"
                      className="text-sm font-bold italic text-amber-200 text-right"
                    >
                      {selectedParticle.scientificName}
                    </dd>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
                    <dt className="text-[11px] text-slate-400 mb-0.5">תת-מין (ייחודי לפרט זה)</dt>
                    <dd
                      data-testid="microscope-subspecies"
                      className="text-sm font-bold text-emerald-300"
                    >
                      {selectedParticle.subspeciesName}
                    </dd>
                    <dd
                      dir="ltr"
                      className="text-[11px] font-mono-tech text-emerald-200/70 text-right mt-0.5"
                    >
                      {selectedParticle.subspeciesLatin}
                    </dd>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
                      <dt className="text-[11px] text-slate-400 mb-0.5">גיל החוליק</dt>
                      <dd
                        data-testid="microscope-age-days"
                        className="text-sm font-bold text-white font-mono-tech"
                      >
                        {selectedParticle.ageDays} ימים
                      </dd>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
                      <dt className="text-[11px] text-slate-400 mb-0.5">קידוד חוליק</dt>
                      <dd
                        data-testid="microscope-holik-code"
                        dir="ltr"
                        className="text-xs font-bold text-cyan-300 font-mono-tech text-right truncate"
                        title={selectedParticle.holikCode}
                      >
                        {selectedParticle.holikCode}
                      </dd>
                    </div>
                  </div>
                </dl>
              ) : (
                <div className="text-xs text-slate-500 py-8 text-center">
                  בחרו דגימה כדי להציג נתוני מעבדה
                </div>
              )}
            </div>

            {/* Live Kinetic Sub-readout */}
            {selectedParticle && (
              <div className="pt-3 border-t border-slate-800 grid grid-cols-2 gap-2 text-[11px] text-slate-400">
                <div>
                  רדיוס:{' '}
                  <bdi dir="ltr" className="text-slate-100 font-bold font-mono-tech">
                    {selectedParticle.r.toFixed(1)}px
                  </bdi>
                </div>
                <div>
                  מהירות:{' '}
                  <strong ref={speedRef} className="text-emerald-300 font-mono-tech">
                    {Math.hypot(selectedParticle.vx, selectedParticle.vy).toFixed(2)}
                  </strong>
                </div>
                <div className="col-span-2">
                  קואורדינטות:{' '}
                  <bdi dir="ltr">
                    <strong ref={coordsRef} className="text-slate-200 font-mono-tech">
                      ({Math.round(selectedParticle.x)}, {Math.round(selectedParticle.y)})
                    </strong>
                  </bdi>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Selector & Preserved Golden Holik Species Info Column */}
        <div className="lg:col-span-4 flex flex-col gap-3.5">
          <div className="p-4 rounded-xl bg-slate-900/85 border border-slate-800">
            <label
              htmlFor="select-holik"
              className="block text-xs font-semibold text-slate-300 mb-2"
            >
              בחירת חוליק לבדיקה:
            </label>
            <select
              id="select-holik"
              value={selectedParticle ? String(selectedParticle.id) : ''}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                onSelectHolik(Number.isNaN(val) ? null : val);
              }}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-400"
            >
              {list.length === 0 ? (
                <option value="">אין חוליקים על הבמה</option>
              ) : (
                list.map((p) => (
                  <option key={p.id} value={p.id}>
                    {formatHolikOptionLabel(p.id)}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* 3-Species Taxonomy Classification + Active Species & Subspecies */}
          <div
            data-testid="microscope-species-card"
            className="p-4 rounded-xl bg-slate-900/85 border border-amber-500/30 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-amber-300">
                🧬 שלושת מיני החוליקים — סיווג הדגימה
              </div>
              <span className="text-[11px] text-slate-400">3 מינים במעבדה</span>
            </div>

            <div className="space-y-1.5">
              {HOLIK_SPECIES.map((sp, idx) => {
                const isActive = selectedParticle ? sp.id === speciesInfo.id : idx === 0;
                return (
                  <div
                    key={sp.id}
                    data-testid={`species-option-${sp.id}`}
                    data-active={isActive ? 'true' : 'false'}
                    className={`p-2.5 rounded-xl border transition text-xs ${
                      isActive
                        ? 'bg-slate-950/95 border-amber-400/60 shadow-sm'
                        : 'bg-slate-950/40 border-slate-800/80 opacity-65'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold text-white">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: sp.accentColor }}
                        />
                        <span>{sp.shortName}</span>
                      </div>
                      {isActive && (
                        <span className="text-[10px] font-bold text-amber-300">
                          מין הדגימה
                        </span>
                      )}
                    </div>
                    <div dir="ltr" className="text-[10px] font-mono-tech text-slate-400 text-right mt-0.5">
                      {sp.latinTag}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
              <div className="text-xs font-bold text-white">{speciesInfo.name}</div>
              <p className="text-xs text-slate-300 leading-relaxed">{speciesInfo.desc}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
