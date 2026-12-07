import React from 'react';

export type PresetId = 'galaxy' | 'sandstorm' | 'fireworks' | 'creatures';

interface PresetsPanelProps {
  onApplyPreset: (preset: PresetId) => void;
}

const PRESETS: {
  id: PresetId;
  title: string;
  desc: string;
  accent: string;
  hoverBorder: string;
}[] = [
  {
    id: 'galaxy',
    title: '🌌 מערבולת גלקטית',
    desc: 'אפס כבידה, תנועה סיבובית וצבעי אוקיינוס',
    accent: 'text-indigo-300',
    hoverBorder: 'hover:border-indigo-400/50',
  },
  {
    id: 'sandstorm',
    title: '🏜️ סופת חוליקים',
    desc: 'חול זהב קופצני עם כבידה חזקה',
    accent: 'text-amber-300',
    hoverBorder: 'hover:border-amber-400/50',
  },
  {
    id: 'fireworks',
    title: '🎆 זיקוקי ניאון',
    desc: 'פיצוצי צבע זוהרים עם שובל ארוך',
    accent: 'text-pink-300',
    hoverBorder: 'hover:border-pink-400/50',
  },
  {
    id: 'creatures',
    title: '👀 מושבת החוליקים',
    desc: 'חוליקים גדולים עם עיניים שעוקבות אחריכם',
    accent: 'text-emerald-300',
    hoverBorder: 'hover:border-emerald-400/50',
  },
];

export const PresetsPanel: React.FC<PresetsPanelProps> = ({ onApplyPreset }) => {
  return (
    <div id="panel-presets" className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
      <h2 className="text-base font-bold text-white">עולמות חוליקים מוכנים</h2>
      <p className="text-xs text-slate-400">טענו סצנה בלחיצה אחת ושנו אותה כרצונכם</p>

      <div className="space-y-2.5">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onApplyPreset(p.id)}
            className={`w-full text-right p-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/60 ${p.hoverBorder} transition flex items-center justify-between cursor-pointer`}
          >
            <div>
              <div className={`font-bold text-sm ${p.accent}`}>{p.title}</div>
              <div className="text-xs text-slate-400 mt-0.5">{p.desc}</div>
            </div>
            <span className="text-xs text-slate-500">הפעל ←</span>
          </button>
        ))}
      </div>
    </div>
  );
};
