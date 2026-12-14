import React from 'react';
import type { SiteUser, TabId } from '../types/holik';
import { formatKlonks } from '../utils/holikEconomy';

interface HeaderProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  particleCount: number;
  fps: number;
  isMuted: boolean;
  onToggleMute: () => void;
  currentUser: SiteUser | null;
  isAdminUnlocked: boolean;
  onLogout: () => void;
}

const NAV_ITEMS: { id: TabId; label: string }[] = [
  { id: 'sandbox', label: 'מעבדת החוליקים' },
  { id: 'clickode', label: 'קליקוד' },
  { id: 'presets', label: 'עולמות מוכנים' },
  { id: 'articles', label: 'מאמרים והרצאות' },
  { id: 'microscope', label: 'סריקת חוליקים' },
  { id: 'history', label: 'תולדות החוליקים' },
  { id: 'games', label: 'משחקי חוליק 🎮' },
  { id: 'ai', label: 'חוליק AI ✨' },
];

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  particleCount,
  fps,
  isMuted,
  onToggleMute,
  currentUser,
  isAdminUnlocked,
  onLogout,
}) => {
  return (
    <header className="glass-panel md:sticky md:top-0 z-30 border-b border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Brand */}
        <div className="flex items-center gap-3 shrink-0">
          <div
            data-testid="brand-svg-logo"
            className="w-10 h-10 rounded-xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 border border-amber-400/40 flex items-center justify-center shadow-lg shadow-amber-500/20 overflow-hidden shrink-0"
          >
            <svg
              className="w-9 h-9"
              viewBox="0 0 64 64"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              role="img"
              aria-label="לוגו מעבדת החוליקים — קוד, חול וחלקיקים"
            >
              <defs>
                <linearGradient id="holikSandGrad" x1="10" y1="38" x2="54" y2="56" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#fde68a" />
                  <stop offset="55%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#ea580c" />
                </linearGradient>
                <linearGradient id="holikCodeGrad" x1="14" y1="18" x2="50" y2="38" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#38bdf8" />
                  <stop offset="100%" stopColor="#818cf8" />
                </linearGradient>
              </defs>
              <path
                d="M8 48 C18 39, 28 45, 38 41 C45 38, 51 40, 56 44 L56 56 L8 56 Z"
                fill="url(#holikSandGrad)"
                opacity="0.92"
              />
              <circle cx="19" cy="49" r="1.4" fill="#fef3c7" opacity="0.85" />
              <circle cx="32" cy="47" r="1.3" fill="#fef3c7" opacity="0.8" />
              <circle cx="45" cy="46" r="1.5" fill="#fed7aa" opacity="0.85" />
              <path
                d="M21 20 L13 28 L21 36 M43 20 L51 28 L43 36"
                stroke="url(#holikCodeGrad)"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="32" cy="24" r="4.2" fill="#fbbf24" />
              <circle cx="32" cy="24" r="7" stroke="#fbbf24" strokeOpacity="0.32" strokeWidth="1.2" />
              <circle cx="26" cy="14" r="2.3" fill="#38bdf8" />
              <circle cx="39" cy="15" r="2" fill="#fde68a" />
              <circle cx="33" cy="34" r="2.2" fill="#fb923c" />
            </svg>
          </div>
          <div>
            <span className="block text-xl sm:text-2xl font-extrabold tracking-tight bg-gradient-to-l from-amber-300 via-orange-300 to-indigo-300 bg-clip-text text-transparent whitespace-nowrap">
              מעבדת החוליקים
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

          {isAdminUnlocked && (
            <button
              id="tab-admin"
              type="button"
              onClick={() => onSelectTab('admin')}
              className={`px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold transition whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'admin'
                  ? 'bg-emerald-500 text-slate-950 shadow'
                  : 'text-emerald-300 hover:text-white hover:bg-emerald-950/60'
              }`}
            >
              🛡️ מסך מנהל
            </button>
          )}
        </nav>

        {/* User Balance, Stats & Audio */}
        <div className="flex items-center gap-2 shrink-0">
          {currentUser && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-amber-500/35 text-xs">
              <span className="text-slate-200 font-bold max-w-[90px] truncate" title={currentUser.username}>
                {currentUser.username}
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span
                data-testid="header-klonks-balance"
                className="text-amber-300 font-extrabold font-mono-tech tabular-nums whitespace-nowrap"
              >
                {formatKlonks(currentUser.klonks)}
              </span>
              <button
                id="btn-site-logout"
                type="button"
                onClick={onLogout}
                title="התנתק מהחשבון"
                className="text-[11px] text-slate-400 hover:text-rose-300 pr-1 transition cursor-pointer"
              >
                יציאה
              </button>
            </div>
          )}

          <div className="hidden xl:flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs font-mono-tech tabular-nums">
            <span className="text-slate-400">
              חוליקים: <strong id="stat-count" className="text-amber-300 font-bold">{particleCount}</strong>
            </span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-400">
              <strong id="stat-fps" className="text-emerald-400 font-bold">{fps}</strong> FPS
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
              <svg className="w-5 h-5 text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
