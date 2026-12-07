import React from 'react';
import type { TabId } from '../types/holik';

interface HeaderProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  particleCount: number;
  fps: number;
  isMuted: boolean;
  onToggleMute: () => void;
}

const NAV_ITEMS: { id: TabId; label: string }[] = [
  { id: 'sandbox', label: 'מעבדת החוליקים' },
  { id: 'clickode', label: 'קליקוד' },
  { id: 'presets', label: 'עולמות מוכנים' },
  { id: 'articles', label: 'מאמרים והרצאות' },
  { id: 'microscope', label: 'סריקת חוליקים' },
  { id: 'history', label: 'תולדות החוליקים' },
  { id: 'ai', label: 'חוליק AI ✨' },
];

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  particleCount,
  fps,
  isMuted,
  onToggleMute,
}) => {
  return (
    <header className="glass-panel sticky top-0 z-30 border-b border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Brand */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 via-orange-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-amber-500/20">
            <svg
              className="w-6 h-6 text-white"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2.2"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122"
              />
            </svg>
          </div>
          <div>
            <span className="block text-xl sm:text-2xl font-extrabold tracking-tight bg-gradient-to-l from-amber-300 via-orange-300 to-indigo-300 bg-clip-text text-transparent whitespace-nowrap">
              קליקוד חוליקים
            </span>
            <p className="text-xs text-slate-400 hidden xl:block">
              לחץ, תכנת בקליקים והחיה נחילים של חוליקים על המסך
            </p>
          </div>
        </div>

        {/* Navigation */}
        <nav
          aria-label="ניווט ראשי"
          className="flex flex-wrap items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            const isHistory = item.id === 'history';
            return (
              <button
                key={item.id}
                id={`tab-${item.id}`}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? isHistory
                      ? 'bg-rose-500 text-white shadow'
                      : 'bg-amber-500 text-slate-950 shadow'
                    : isHistory
                      ? 'text-rose-300 hover:text-white hover:bg-rose-950/60'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Stats & Audio */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden md:flex items-center gap-3 px-3 py-1.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs font-mono-tech">
            <span className="text-slate-400">
              חוליקים:{' '}
              <strong id="stat-count" className="text-amber-300 font-bold">
                {particleCount}
              </strong>
            </span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-400">
              קצב:{' '}
              <strong id="stat-fps" className="text-emerald-400 font-bold">
                {fps}
              </strong>{' '}
              FPS
            </span>
          </div>
          <button
            id="btn-mute"
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'הפעל צלילים' : 'השתק צלילים'}
            title={isMuted ? 'הפעל צלילים' : 'השתק צלילים'}
            className="p-2 rounded-xl bg-slate-900/90 border border-slate-800 text-slate-300 hover:text-amber-300 hover:border-amber-500/40 transition cursor-pointer"
          >
            {isMuted ? (
              <svg
                className="w-5 h-5 text-rose-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"
                />
              </svg>
            ) : (
              <svg
                className="w-5 h-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
                />
              </svg>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
