import React, { useMemo, useState } from 'react';
import {
  ALL_HOLIKS,
  GAME_SHORT_NAMES_HE,
  TIER_LABELS_HE,
} from '../data/holikCatalog';
import type { HolikDef } from '../types/holik';
import { HolikAvatar } from './HolikAvatar';

interface HolikChestModalProps {
  open: boolean;
  unlockedIds: string[];
  activeHolikId: string;
  onEquipHolik: (holikId: string) => Promise<void> | void;
  onOpenShop: () => void;
  onClose: () => void;
}

export const HolikChestModal: React.FC<HolikChestModalProps> = ({
  open,
  unlockedIds,
  activeHolikId,
  onEquipHolik,
  onOpenShop,
  onClose,
}) => {
  const [filter, setFilter] = useState<'all' | 'starter' | 'purchased'>('all');
  const [search, setSearch] = useState('');

  const unlockedSet = useMemo(() => new Set(unlockedIds), [unlockedIds]);

  const ownedHoliks: HolikDef[] = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ALL_HOLIKS.filter((h) => {
      if (!unlockedSet.has(h.id)) return false;
      if (filter === 'starter' && !h.isStarter) return false;
      if (filter === 'purchased' && h.isStarter) return false;
      if (q && !h.name.toLowerCase().includes(q) && !h.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [unlockedSet, filter, search]);

  if (!open) return null;

  const purchasedOwnedCount = ALL_HOLIKS.filter((h) => !h.isStarter && unlockedSet.has(h.id)).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="holik-chest-title"
        data-testid="holik-chest-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-3xl bg-slate-900 border border-amber-500/35 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="holik-chest-title" className="text-xl font-extrabold text-white">
              תיבת החוליקים שלך ({unlockedIds.length} פתוחים)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              בחרו חוליק כדי להפוך את כל החוליקים על הבמה הראשית למראה שלו ולקבל את היכולות שלו במשחקים
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenShop();
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition cursor-pointer"
            >
              🛒 לחנות החוליקים
            </button>
            <button
              type="button"
              aria-label="סגור תיבת חוליקים"
              onClick={onClose}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="px-5 py-3 bg-slate-950/60 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${
                filter === 'all' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              הכל ({unlockedIds.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('starter')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${
                filter === 'starter' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              50 חינמיים
            </button>
            <button
              type="button"
              onClick={() => setFilter('purchased')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${
                filter === 'purchased' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              נקנו בחנות ({purchasedOwnedCount})
            </button>
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="חיפוש בתיבה..."
            className="w-full sm:w-56 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
          />
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {ownedHoliks.length === 0 ? (
            <div className="col-span-full py-12 text-center text-sm text-slate-400">
              לא נמצאו חוליקים תואמים בסינון זה.
            </div>
          ) : (
            ownedHoliks.map((h) => {
              const isEquipped = h.id === activeHolikId;
              return (
                <button
                  key={h.id}
                  type="button"
                  data-testid={`chest-holik-${h.id}`}
                  onClick={() => void onEquipHolik(h.id)}
                  className={`text-right p-3.5 rounded-2xl border transition flex flex-col gap-2.5 cursor-pointer ${
                    isEquipped
                      ? 'bg-amber-500/15 border-amber-400 shadow-lg shadow-amber-500/10'
                      : 'bg-slate-950/75 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <HolikAvatar holik={h} size={46} />
                    <span className="text-[11px] font-bold text-slate-400">
                      {isEquipped ? (
                        <strong className="text-amber-300">נבחר כעת ✓</strong>
                      ) : (
                        TIER_LABELS_HE[h.tier]
                      )}
                    </span>
                  </div>

                  <div>
                    <div className="text-sm font-extrabold text-white truncate">{h.name}</div>
                    <p className="text-[11px] text-slate-400 line-clamp-2 mt-0.5 leading-relaxed">
                      {h.description}
                    </p>
                  </div>

                  {h.isStarter ? (
                    <div className="mt-auto pt-2 border-t border-slate-800/70 text-[11px] text-slate-500">
                      חוליק חינמי · ללא יכולות משחק מיוחדות
                    </div>
                  ) : (
                    <div className="mt-auto pt-2 border-t border-slate-800/70 text-[11px] text-emerald-300 space-y-0.5">
                      <div className="font-bold">יתרונות ({h.abilities.length} משחקים):</div>
                      {h.abilities.slice(0, 2).map((ab, idx) => (
                        <div key={`${ab.gameId}-${idx}`} className="text-slate-300 truncate">
                          • {GAME_SHORT_NAMES_HE[ab.gameId]}: {ab.label}
                        </div>
                      ))}
                      {h.abilities.length > 2 && (
                        <div className="text-amber-300/90">+{h.abilities.length - 2} משחקים נוספים</div>
                      )}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
