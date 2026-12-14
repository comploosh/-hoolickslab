import React from 'react';
import { TRAIL_LABELS } from '../data/clickodeCatalog';
import type { HolikDef } from '../types/holik';
import { formatKlonks } from '../utils/holikEconomy';
import { HolikAvatar } from './HolikAvatar';

interface SandboxPanelProps {
  activeHolik: HolikDef;
  unlockedCount: number;
  klonks: number;
  onOpenChest: () => void;
  onOpenShop: () => void;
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

export const SandboxPanel: React.FC<SandboxPanelProps> = ({
  activeHolik,
  unlockedCount,
  klonks,
  onOpenChest,
  onOpenShop,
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

      {/* Equipped Holik + Chest & Shop Buttons (replaces Color Palettes completely) */}
      <div className="p-3.5 rounded-2xl bg-slate-950/75 border border-slate-800 space-y-3">
        <div className="flex items-center gap-3">
          <HolikAvatar holik={activeHolik} size={46} />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] text-slate-400">החוליק הפעיל על הבמה</div>
            <div data-testid="active-holik-name" className="text-sm font-extrabold text-amber-300 truncate">
              {activeHolik.name}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {activeHolik.isStarter
                ? 'חוליק פתיחה חינמי'
                : `מועיל ב-${activeHolik.abilities.length} משחקים`}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            id="btn-open-holik-chest"
            type="button"
            onClick={onOpenChest}
            className="px-3 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-200 text-xs font-extrabold transition cursor-pointer text-center"
          >
            📦 תיבת החוליקים שלך ({unlockedCount})
          </button>
          <button
            id="btn-open-holik-shop"
            type="button"
            onClick={onOpenShop}
            className="px-3 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold transition cursor-pointer text-center"
          >
            🛒 חנות חוליקים ({formatKlonks(klonks)})
          </button>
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
