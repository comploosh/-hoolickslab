import React, { useMemo, useState } from 'react';
import {
  ALL_GAME_IDS,
  GAME_SHORT_NAMES_HE,
  SHOP_HOLIKS,
  TIER_LABELS_HE,
} from '../data/holikCatalog';
import type { HolikGameId, HolikTier } from '../types/holik';
import { formatKlonks } from '../utils/holikEconomy';
import { HolikAvatar } from './HolikAvatar';

interface HolikShopModalProps {
  open: boolean;
  klonks: number;
  unlockedIds: string[];
  activeHolikId: string;
  onBuyHolik: (holikId: string) => Promise<{ ok: boolean; message?: string }>;
  onEquipHolik: (holikId: string) => Promise<void> | void;
  onClose: () => void;
}

export const HolikShopModal: React.FC<HolikShopModalProps> = ({
  open,
  klonks,
  unlockedIds,
  activeHolikId,
  onBuyHolik,
  onEquipHolik,
  onClose,
}) => {
  const [tierFilter, setTierFilter] = useState<'all' | HolikTier>('all');
  const [gameFilter, setGameFilter] = useState<'all' | HolikGameId>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const unlockedSet = useMemo(() => new Set(unlockedIds), [unlockedIds]);

  const filteredShop = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SHOP_HOLIKS.filter((h) => {
      if (tierFilter !== 'all' && h.tier !== tierFilter) return false;
      if (gameFilter !== 'all' && !h.abilities.some((ab) => ab.gameId === gameFilter)) {
        return false;
      }
      if (q && !h.name.toLowerCase().includes(q) && !h.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [tierFilter, gameFilter, search]);

  if (!open) return null;

  const handleBuy = async (holikId: string) => {
    setBusyId(holikId);
    setFeedback(null);
    try {
      const res = await onBuyHolik(holikId);
      if (res.ok) {
        setFeedback({ type: 'ok', text: 'החוליק נרכש בהצלחה וצויד לבמה הראשית ולמשחקים!' });
      } else {
        setFeedback({ type: 'err', text: res.message || 'הרכישה נכשלה.' });
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="holik-shop-title"
        data-testid="holik-shop-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl max-h-[90vh] flex flex-col rounded-3xl bg-slate-900 border border-indigo-500/35 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="holik-shop-title" className="text-xl font-extrabold text-white">
              חנות החוליקים ({SHOP_HOLIKS.length} חוליקים מיוחדים לקנייה)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              כל חוליק נדיר משנה את המראה על הבמה ומעניק כוחות מיוחדים במגוון משחקים — אספו קלונקים ממעבר שלבים!
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-300 text-xs font-extrabold font-mono-tech tabular-nums">
              היתרה שלך: {formatKlonks(klonks)}
            </div>
            <button
              type="button"
              aria-label="סגור חנות חוליקים"
              onClick={onClose}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="px-5 py-3 bg-slate-950/60 border-b border-slate-800 flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="חפש חוליק (פיראט, משנה צבעים, כתר...)"
            className="w-full sm:w-64 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
          />

          <select
            aria-label="סינון לפי רמת נדירות"
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value as 'all' | HolikTier)}
            className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none"
          >
            <option value="all">כל הרמות (200)</option>
            <option value="common">{TIER_LABELS_HE.common}</option>
            <option value="rare">{TIER_LABELS_HE.rare}</option>
            <option value="epic">{TIER_LABELS_HE.epic}</option>
            <option value="legendary">{TIER_LABELS_HE.legendary}</option>
            <option value="mythic">{TIER_LABELS_HE.mythic}</option>
          </select>

          <select
            aria-label="סינון לפי משחק מועדף"
            value={gameFilter}
            onChange={(e) => setGameFilter(e.target.value as 'all' | HolikGameId)}
            className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none"
          >
            <option value="all">יתרון בכל המשחקים</option>
            {ALL_GAME_IDS.map((gid) => (
              <option key={gid} value={gid}>
                חזק ב{GAME_SHORT_NAMES_HE[gid]}
              </option>
            ))}
          </select>

          <span className="text-xs text-slate-400 mr-auto font-mono-tech tabular-nums">
            מוצגים {filteredShop.length} מתוך 200
          </span>
        </div>

        {feedback && (
          <div
            role="status"
            className={`mx-5 mt-3 px-4 py-2.5 rounded-xl border text-xs font-bold ${
              feedback.type === 'ok'
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Catalog Grid */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {filteredShop.map((h) => {
            const owned = unlockedSet.has(h.id);
            const equipped = h.id === activeHolikId;
            const canAfford = klonks >= h.price;

            return (
              <div
                key={h.id}
                data-testid={`shop-card-${h.id}`}
                className={`p-4 rounded-2xl border flex flex-col gap-3 transition ${
                  owned
                    ? 'bg-slate-950/90 border-emerald-500/35'
                    : 'bg-slate-950/75 border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <HolikAvatar holik={h} size={50} />
                  <div className="text-left space-y-0.5">
                    <div className="text-[11px] font-bold text-indigo-300">{TIER_LABELS_HE[h.tier]}</div>
                    <div className="text-xs font-extrabold text-amber-300 font-mono-tech tabular-nums">
                      {formatKlonks(h.price)}
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-extrabold text-white leading-snug">{h.name}</h3>
                  <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{h.description}</p>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800/80 text-[11px] space-y-1">
                  <div className="font-bold text-cyan-300">
                    יכולות ב-{h.abilities.length} משחקים:
                  </div>
                  {h.abilities.slice(0, 3).map((ab, idx) => (
                    <div key={`${ab.gameId}-${idx}`} className="text-slate-300 truncate">
                      • {GAME_SHORT_NAMES_HE[ab.gameId]}: <strong className="text-emerald-300">{ab.label}</strong>
                    </div>
                  ))}
                  {h.abilities.length > 3 && (
                    <div className="text-amber-300/85">
                      ועוד {h.abilities.length - 3} משחקים נוספים
                    </div>
                  )}
                </div>

                <div className="mt-auto pt-1">
                  {owned ? (
                    <button
                      type="button"
                      onClick={() => void onEquipHolik(h.id)}
                      className={`w-full py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                        equipped
                          ? 'bg-emerald-500/20 border border-emerald-400 text-emerald-200'
                          : 'bg-slate-800 hover:bg-slate-700 text-white'
                      }`}
                    >
                      {equipped ? 'מצויד כעת ✓' : 'צייד מהתיבה'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!canAfford || busyId === h.id}
                      onClick={() => void handleBuy(h.id)}
                      className={`w-full py-2 rounded-xl text-xs font-extrabold transition ${
                        canAfford
                          ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                          : 'bg-slate-800/70 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {busyId === h.id
                        ? 'רוכש...'
                        : canAfford
                          ? `קנה ב-${formatKlonks(h.price)}`
                          : `חסרים ${formatKlonks(h.price - klonks)}`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
