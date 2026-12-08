import React from 'react';
import { PALETTE_LABELS, TRAIL_LABELS } from '../data/clickodeCatalog';
import type { PaletteId } from '../types/holik';

interface SandboxPanelProps {
  palette: PaletteId;
  onChangePalette: (p: PaletteId) => void;
  gravity: number;
  onChangeGravity: (val: number) => void;
  size: number;
  onChangeSize: (val: number) => void;
  bounce: number;
  onChangeBounce: (val: number) => void;
  trailLevel: number;
  onChangeTrailLevel: (val: number) => void;
  creaturesMode: boolean;
  onToggleCreatures: () => void;
  onRain: () => void;
  onToggleZeroG: () => void;
}

const PALETTE_SWATCHES: { id: PaletteId; gradient: string }[] = [
  { id: 'sand', gradient: 'from-amber-300 to-orange-500' },
  { id: 'cyber', gradient: 'from-cyan-400 to-fuchsia-500' },
  { id: 'ocean', gradient: 'from-sky-300 to-indigo-600' },
  { id: 'sunset', gradient: 'from-rose-400 to-amber-500' },
  { id: 'rainbow', gradient: 'from-emerald-400 via-amber-400 to-pink-500' },
];

export const SandboxPanel: React.FC<SandboxPanelProps> = ({
  palette,
  onChangePalette,
  gravity,
  onChangeGravity,
  size,
  onChangeSize,
  bounce,
  onChangeBounce,
  trailLevel,
  onChangeTrailLevel,
  creaturesMode,
  onToggleCreatures,
  onRain,
  onToggleZeroG,
}) => {
  return (
    <div id="panel-sandbox" className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-white">שליטה בחוליקים</h2>
        <button
          id="btn-toggle-creatures"
          type="button"
          onClick={onToggleCreatures}
          className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-500/40 hover:bg-amber-500/25 transition cursor-pointer whitespace-nowrap shadow-sm"
        >
          {creaturesMode ? 'מצב: חוליקים חיים 👀' : 'מצב: אבק זוהר ✨'}
        </button>
      </div>

      {/* Color Palette */}
      <div>
        <div className="flex items-center justify-between text-xs font-semibold text-slate-400 mb-2">
          <span>פלטת צבעים</span>
          <span className="text-amber-300">{PALETTE_LABELS[palette]}</span>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {PALETTE_SWATCHES.map((sw) => {
            const active = palette === sw.id;
            return (
              <button
                key={sw.id}
                type="button"
                aria-label={`פלטת ${PALETTE_LABELS[sw.id]}`}
                title={PALETTE_LABELS[sw.id]}
                onClick={() => onChangePalette(sw.id)}
                className={`h-9 rounded-xl border-2 bg-gradient-to-br ${sw.gradient} transition cursor-pointer ${
                  active
                    ? 'border-white ring-2 ring-amber-400/60 scale-105 shadow-md'
                    : 'border-slate-900/60 opacity-85 hover:opacity-100'
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Physics Sliders */}
      <div className="space-y-4">
        <div>
          <label htmlFor="slider-gravity" className="flex justify-between text-xs mb-1">
            <span className="text-slate-300 font-medium">כוח משיכה (כבידה)</span>
            <span className="text-amber-300 font-bold font-mono-tech">{gravity.toFixed(2)}</span>
          </label>
          <input
            id="slider-gravity"
            type="range"
            min="-0.30"
            max="0.50"
            step="0.02"
            value={gravity}
            onChange={(e) => onChangeGravity(parseFloat(e.target.value))}
            className="w-full cursor-pointer"
          />
        </div>

        <div>
          <label htmlFor="slider-size" className="flex justify-between text-xs mb-1">
            <span className="text-slate-300 font-medium">גודל חוליק</span>
            <span className="text-amber-300 font-bold font-mono-tech">{size}</span>
          </label>
          <input
            id="slider-size"
            type="range"
            min="2"
            max="14"
            step="1"
            value={size}
            onChange={(e) => onChangeSize(parseInt(e.target.value, 10))}
            className="w-full cursor-pointer"
          />
        </div>

        <div>
          <label htmlFor="slider-bounce" className="flex justify-between text-xs mb-1">
            <span className="text-slate-300 font-medium">קפיציות מהקירות</span>
            <span className="text-amber-300 font-bold font-mono-tech">{bounce.toFixed(2)}</span>
          </label>
          <input
            id="slider-bounce"
            type="range"
            min="0.20"
            max="0.98"
            step="0.02"
            value={bounce}
            onChange={(e) => onChangeBounce(parseFloat(e.target.value))}
            className="w-full cursor-pointer"
          />
        </div>

        <div>
          <label htmlFor="slider-trail" className="flex justify-between text-xs mb-1">
            <span className="text-slate-300 font-medium">אורך שובל זוהר</span>
            <span className="text-amber-300 font-bold">{TRAIL_LABELS[trailLevel]}</span>
          </label>
          <input
            id="slider-trail"
            type="range"
            min="1"
            max="5"
            step="1"
            value={trailLevel}
            onChange={(e) => onChangeTrailLevel(parseInt(e.target.value, 10))}
            className="w-full cursor-pointer"
          />
        </div>
      </div>

      {/* Quick Actions */}
      <div className="pt-2 border-t border-slate-800 grid grid-cols-2 gap-2">
        <button
          id="btn-rain"
          type="button"
          onClick={onRain}
          className="px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-xs font-bold text-slate-200 transition cursor-pointer"
        >
          🌧️ גשם חוליקים
        </button>
        <button
          id="btn-zero-g"
          type="button"
          onClick={onToggleZeroG}
          className="px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-xs font-bold text-slate-200 transition cursor-pointer"
        >
          {Math.abs(gravity) < 0.001 ? '🌍 החזר כבידה' : '🪐 אפס כבידה'}
        </button>
      </div>
    </div>
  );
};
