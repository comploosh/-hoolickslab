import React from 'react';
import type { HolikGameId } from '../types/holik';

interface GameIconProps {
  gameId: HolikGameId;
  className?: string;
}

export const GameIcon: React.FC<GameIconProps> = ({ gameId, className = 'w-11 h-11' }) => {
  switch (gameId) {
    case 'minecraft':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="6" y="10" width="36" height="28" rx="4" fill="#78350f" />
          <rect x="6" y="10" width="36" height="10" rx="3" fill="#22c55e" />
          <rect x="12" y="20" width="6" height="4" fill="#22c55e" />
          <rect x="28" y="20" width="8" height="3" fill="#22c55e" />
          {/* Cute Holik head peeking over grass block */}
          <circle cx="24" cy="24" r="9" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.8" />
          <circle cx="20.5" cy="23" r="1.8" fill="#0f172a" />
          <circle cx="27.5" cy="23" r="1.8" fill="#0f172a" />
        </svg>
      );
    case 'portal':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <ellipse cx="32" cy="24" rx="8" ry="15" fill="none" stroke="#f59e0b" strokeWidth="3.5" />
          <ellipse cx="32" cy="24" rx="4" ry="9" fill="rgba(251,191,36,0.35)" />
          <line x1="10" y1="34" x2="22" y2="26" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" />
          <circle cx="13" cy="18" r="4" fill="#fbbf24" />
        </svg>
      );
    case 'catcher':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <path d="M9 28 L13 40 L35 40 L39 28 Z" fill="#0284c7" stroke="#38bdf8" strokeWidth="2.2" />
          <circle cx="24" cy="14" r="5.5" fill="#fbbf24" />
          <circle cx="15" cy="22" r="3.5" fill="#38bdf8" />
          <circle cx="33" cy="21" r="3.5" fill="#f43f5e" />
        </svg>
      );
    case 'slingshot':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <path d="M16 14 L24 27 L32 14 M24 27 L24 41" fill="none" stroke="#a855f7" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="16" y1="15" x2="10" y2="23" stroke="#e2e8f0" strokeWidth="1.8" />
          <line x1="32" y1="15" x2="10" y2="23" stroke="#e2e8f0" strokeWidth="1.8" />
          <circle cx="10" cy="23" r="4.5" fill="#fbbf24" />
          <polygon points="38,14 42,20 38,26 34,20" fill="#22d3ee" />
        </svg>
      );
    case 'snake':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <path d="M10 34 H22 V22 H34 V12" fill="none" stroke="#10b981" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="34" cy="12" r="5" fill="#34d399" />
          <circle cx="35.5" cy="11" r="1.4" fill="#0f172a" />
          <circle cx="12" cy="16" r="3.5" fill="#fbbf24" />
        </svg>
      );
    case 'breakout':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="7" y="9" width="10" height="5" rx="1.5" fill="#f43f5e" />
          <rect x="19" y="9" width="10" height="5" rx="1.5" fill="#f59e0b" />
          <rect x="31" y="9" width="10" height="5" rx="1.5" fill="#22d3ee" />
          <rect x="13" y="16" width="10" height="5" rx="1.5" fill="#a855f7" />
          <rect x="25" y="16" width="10" height="5" rx="1.5" fill="#3b82f6" />
          <circle cx="24" cy="29" r="3.8" fill="#fde047" />
          <rect x="13" y="38" width="22" height="4.5" rx="2.2" fill="#38bdf8" />
        </svg>
      );
    case 'space':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <polygon points="24,10 35,34 24,29 13,34" fill="#6366f1" stroke="#c7d2fe" strokeWidth="1.5" />
          <circle cx="24" cy="22" r="4" fill="#fbbf24" />
          <line x1="24" y1="4" x2="24" y2="9" stroke="#22d3ee" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="11" cy="12" r="3" fill="#e11d48" />
          <circle cx="37" cy="12" r="3" fill="#e11d48" />
        </svg>
      );
    case 'flappy':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="30" y="5" width="8" height="14" rx="2" fill="#22c55e" />
          <rect x="30" y="30" width="8" height="14" rx="2" fill="#22c55e" />
          <ellipse cx="14" cy="22" rx="6" ry="3.5" fill="#e0f2fe" />
          <circle cx="19" cy="24" r="7" fill="#38bdf8" />
          <circle cx="21" cy="22.5" r="2" fill="#fff" />
          <circle cx="21.6" cy="22.5" r="1" fill="#0f172a" />
        </svg>
      );
    case 'dodge':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <circle cx="14" cy="13" r="5" fill="#f43f5e" />
          <circle cx="34" cy="17" r="4" fill="#fb923c" />
          <circle cx="24" cy="34" r="6" fill="#38bdf8" stroke="#fff" strokeWidth="1.4" />
          <line x1="10" y1="9" x2="14" y2="13" stroke="#fda4af" strokeWidth="2" />
          <line x1="37" y1="12" x2="34" y2="17" stroke="#fed7aa" strokeWidth="2" />
        </svg>
      );
    case 'memory':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="8" y="8" width="14" height="14" rx="3" fill="#ec4899" />
          <rect x="26" y="8" width="14" height="14" rx="3" fill="#334155" stroke="#64748b" strokeWidth="1.5" />
          <rect x="8" y="26" width="14" height="14" rx="3" fill="#334155" stroke="#64748b" strokeWidth="1.5" />
          <rect x="26" y="26" width="14" height="14" rx="3" fill="#ec4899" />
          <circle cx="15" cy="15" r="3.5" fill="#fde047" />
          <circle cx="33" cy="33" r="3.5" fill="#fde047" />
        </svg>
      );
    case 'whack':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <ellipse cx="24" cy="35" rx="16" ry="6" fill="#1e293b" stroke="#475569" strokeWidth="2" />
          <circle cx="24" cy="24" r="9" fill="#eab308" />
          <circle cx="21" cy="22" r="1.8" fill="#0f172a" />
          <circle cx="27" cy="22" r="1.8" fill="#0f172a" />
          <path d="M35 8 L41 14 L31 21 L27 17 Z" fill="#f43f5e" />
        </svg>
      );
    case 'platformer':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="8" y="34" width="16" height="4.5" rx="2" fill="#14b8a6" />
          <rect x="24" y="23" width="16" height="4.5" rx="2" fill="#2dd4bf" />
          <rect x="11" y="13" width="14" height="4.5" rx="2" fill="#fbbf24" />
          <circle cx="18" cy="28" r="5" fill="#fde047" />
        </svg>
      );
    case 'maze':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="8" y="8" width="32" height="32" rx="4" fill="none" stroke="#8b5cf6" strokeWidth="3.2" />
          <path d="M8 20 H24 V32 M24 8 V14 M32 16 V40" fill="none" stroke="#a78bfa" strokeWidth="3" strokeLinecap="round" />
          <circle cx="15" cy="14" r="3" fill="#fbbf24" />
          <circle cx="35" cy="34" r="3.2" fill="#22c55e" />
        </svg>
      );
    case 'tower':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="10" y="34" width="28" height="6" rx="1.5" fill="#f97316" />
          <rect x="13" y="26" width="22" height="6" rx="1.5" fill="#fb923c" />
          <rect x="16" y="18" width="16" height="6" rx="1.5" fill="#fbbf24" />
          <rect x="20" y="9" width="14" height="5" rx="1.5" fill="#38bdf8" />
        </svg>
      );
    case 'survivor':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <circle cx="24" cy="24" r="14" fill="none" stroke="rgba(225,29,72,0.5)" strokeWidth="2" strokeDasharray="4 3" />
          <circle cx="24" cy="24" r="6" fill="#fbbf24" />
          <circle cx="10" cy="14" r="3.5" fill="#e11d48" />
          <circle cx="38" cy="14" r="3.5" fill="#e11d48" />
          <circle cx="36" cy="36" r="3.5" fill="#e11d48" />
        </svg>
      );
    case 'simon':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <path d="M24 8 A16 16 0 0 1 40 24 H27 A3 3 0 0 0 24 21 Z" fill="#ef4444" />
          <path d="M40 24 A16 16 0 0 1 24 40 V27 A3 3 0 0 0 27 24 Z" fill="#3b82f6" />
          <path d="M24 40 A16 16 0 0 1 8 24 H21 A3 3 0 0 0 24 27 Z" fill="#eab308" />
          <path d="M8 24 A16 16 0 0 1 24 8 V21 A3 3 0 0 0 21 24 Z" fill="#22c55e" />
        </svg>
      );
    case 'math':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="8" y="8" width="32" height="32" rx="6" fill="#1e293b" stroke="#84cc16" strokeWidth="2.5" />
          <path d="M16 18 H22 M19 15 V21" stroke="#a3e635" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M27 18 H33" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M16 30 H32 M16 34 H32" stroke="#fbbf24" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'clicker':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <circle cx="24" cy="24" r="13" fill="#fbbf24" />
          <circle cx="24" cy="24" r="18" fill="none" stroke="#fde047" strokeWidth="1.5" strokeDasharray="4 4" />
          <polygon points="27,25 38,31 32,33 35,40 31,42 28,35 24,39" fill="#ffffff" stroke="#0f172a" strokeWidth="1.4" />
        </svg>
      );
    case 'dino':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <line x1="6" y1="38" x2="42" y2="38" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
          <circle cx="15" cy="26" r="7" fill="#fbbf24" />
          <rect x="31" y="23" width="5" height="14" rx="2" fill="#22c55e" />
          <rect x="27" y="27" width="4" height="3" rx="1" fill="#22c55e" />
        </svg>
      );
    case 'duel_hockey':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="5" y="10" width="38" height="28" rx="6" fill="#0f172a" stroke="#22d3ee" strokeWidth="2.5" />
          <line x1="24" y1="10" x2="24" y2="38" stroke="#475569" strokeWidth="1.8" strokeDasharray="3 2" />
          <circle cx="14" cy="24" r="5.5" fill="#fbbf24" stroke="#fef3c7" strokeWidth="1.5" />
          <circle cx="34" cy="24" r="5.5" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1.5" />
          <circle cx="24" cy="19" r="3" fill="#ffffff" />
        </svg>
      );
    case 'duel_pong':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="8" y="11" width="5" height="20" rx="2.5" fill="#fbbf24" />
          <rect x="35" y="17" width="5" height="20" rx="2.5" fill="#a855f7" />
          <line x1="24" y1="8" x2="24" y2="40" stroke="#64748b" strokeWidth="2" strokeDasharray="4 4" />
          <circle cx="24" cy="22" r="4" fill="#22d3ee" />
          <path d="M16 18 L22 21" stroke="#38bdf8" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
        </svg>
      );
    case 'duel_tanks':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="7" y="19" width="12" height="10" rx="2.5" fill="#fbbf24" />
          <line x1="17" y1="24" x2="23" y2="24" stroke="#fde047" strokeWidth="3" strokeLinecap="round" />
          <rect x="29" y="19" width="12" height="10" rx="2.5" fill="#f43f5e" />
          <line x1="31" y1="24" x2="25" y2="24" stroke="#fda4af" strokeWidth="3" strokeLinecap="round" />
          <circle cx="24" cy="15" r="2.8" fill="#22d3ee" />
          <circle cx="24" cy="33" r="2.8" fill="#fb923c" />
        </svg>
      );
    case 'coop_collect':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <circle cx="15" cy="30" r="6" fill="#fbbf24" stroke="#ffffff" strokeWidth="1.4" />
          <circle cx="33" cy="30" r="6" fill="#10b981" stroke="#ffffff" strokeWidth="1.4" />
          <polygon points="24,8 26.8,14.5 34,15.2 28.5,19.8 30.2,26.8 24,23 17.8,26.8 19.5,19.8 14,15.2 21.2,14.5" fill="#fde047" stroke="#f59e0b" strokeWidth="1.4" />
        </svg>
      );
  }
};
