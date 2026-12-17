import React, { useCallback, useEffect, useState } from 'react';
import { getHolikById, SHOP_HOLIKS } from '../data/holikCatalog';
import type {
  AdminOverviewData,
  CustomArticleRecord,
  SiteAnnouncement,
} from '../types/holik';
import { playTone } from '../utils/audio';
import { formatKlonks, formatSessionDurationHe } from '../utils/holikEconomy';
import { HolikAvatar } from './HolikAvatar';

interface AdminDashboardPanelProps {
  adminToken: string;
  currentAnnouncement: SiteAnnouncement | null;
  customArticles: CustomArticleRecord[];
  onRefreshPublicContent: () => Promise<void> | void;
  onOpenGoogleDocsArticles?: () => void;
  onLockAdmin: () => void;
}

type AdminSection = 'users' | 'articles' | 'announcement';

function formatHebrewTimestamp(ts: string | number | null | undefined): string {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString('he-IL', {
      dateStyle: 'short',
      timeStyle: 'medium',
    });
  } catch {
    return String(ts);
  }
}

export const AdminDashboardPanel: React.FC<AdminDashboardPanelProps> = ({
  adminToken,
  currentAnnouncement,
  customArticles,
  onRefreshPublicContent,
  onOpenGoogleDocsArticles,
  onLockAdmin,
}) => {
  const [section, setSection] = useState<AdminSection>('users');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [userSearch, setUserSearch] = useState('');
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [grantHolikSelection, setGrantHolikSelection] = useState<Record<string, string>>({});
  const [newPasswordInput, setNewPasswordInput] = useState<Record<string, string>>({});
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  // Article upload form
  const [artTitle, setArtTitle] = useState('');
  const [artAuthor, setArtAuthor] = useState('');
  const [artInstitution, setArtInstitution] = useState('המכון הממלכתי לחוליקולוגיה');
  const [artYear, setArtYear] = useState(String(new Date().getFullYear()));
  const [artAbstract, setArtAbstract] = useState('');
  const [artMethodology, setArtMethodology] = useState('');
  const [artFindings, setArtFindings] = useState('');
  const [artConclusions, setArtConclusions] = useState('');
  const [submittingArticle, setSubmittingArticle] = useState(false);

  // Announcement state
  const [announcementText, setAnnouncementText] = useState(currentAnnouncement?.message ?? '');
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);

  useEffect(() => {
    setAnnouncementText(currentAnnouncement?.message ?? '');
  }, [currentAnnouncement]);

  const fetchOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.status === 401) {
        setError('פג תוקף הפעלת המנהל. נדרש אימות מחדש.');
        return;
      }
      const data = (await res.json()) as AdminOverviewData;
      setOverview(data);
      setError(null);
    } catch {
      setError('שגיאה בטעינת נתוני המערכת.');
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void fetchOverview();
    const timer = setInterval(() => {
      void fetchOverview();
    }, 12000);
    return () => clearInterval(timer);
  }, [fetchOverview]);

  const handleAdjustUser = async (
    userId: string,
    payload: { addKlonks?: number; deltaKlonks?: number; grantHolikId?: string; newPassword?: string }
  ) => {
    try {
      const normalizedPayload: Record<string, unknown> = { ...payload };
      if (typeof payload.addKlonks === 'number' && normalizedPayload.deltaKlonks === undefined) {
        normalizedPayload.deltaKlonks = payload.addKlonks;
        delete normalizedPayload.addKlonks;
      }
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/adjust`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(normalizedPayload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message || 'עדכון המשתמש נכשל.');
        return;
      }
      setNotice('פרטי המשתמש עודכנו בהצלחה.');
      playTone(640, 0.08, 'triangle', 0.05);
      if (data?.overview) {
        setOverview(data.overview as AdminOverviewData);
      } else {
        await fetchOverview();
      }
    } catch {
      setError('תקלה בתקשורת עם השרת.');
    }
  };

  const handleDeleteUser = async (userId: string) => {
    if (confirmDeleteUserId !== userId) {
      setConfirmDeleteUserId(userId);
      return;
    }
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        setConfirmDeleteUserId(null);
        setNotice('המשתמש נמחק מהמערכת.');
        await fetchOverview();
      }
    } catch {
      setError('שגיאה במחיקת המשתמש.');
    }
  };

  const handleCreateArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!artTitle.trim() || !artAbstract.trim()) return;
    setSubmittingArticle(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/articles', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title: artTitle.trim(),
          author: artAuthor.trim() || 'הנהלת מעבדת החוליקים',
          institution: artInstitution.trim(),
          year: artYear.trim(),
          abstract: artAbstract.trim(),
          methodology: artMethodology.trim(),
          findings: artFindings.trim(),
          conclusions: artConclusions.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message || 'פרסום המאמר נכשל.');
        return;
      }
      setArtTitle('');
      setArtAuthor('');
      setArtAbstract('');
      setArtMethodology('');
      setArtFindings('');
      setArtConclusions('');
      setNotice('המאמר פורסם בהצלחה לכל המשתמשים בארכיון המאמרים!');
      playTone(720, 0.1, 'triangle', 0.06);
      await onRefreshPublicContent();
    } catch {
      setError('תקלה בפרסום המאמר.');
    } finally {
      setSubmittingArticle(false);
    }
  };

  const handleDeleteArticle = async (articleId: string) => {
    try {
      const res = await fetch(`/api/admin/articles/${encodeURIComponent(articleId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        setNotice('המאמר הוסר מהארכיון.');
        await onRefreshPublicContent();
      }
    } catch {
      setError('שגיאה במחיקת המאמר.');
    }
  };

  const handleSaveAnnouncement = async (message: string) => {
    setSavingAnnouncement(true);
    try {
      const res = await fetch('/api/admin/announcement', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ message }),
      });
      if (res.ok) {
        setNotice(message.trim() ? 'הודעת המערכת עודכנה באתר!' : 'הודעת המערכת הוסרה.');
        playTone(620, 0.08, 'sine', 0.05);
        await onRefreshPublicContent();
      }
    } catch {
      setError('שגיאה בעדכון הודעת המערכת.');
    } finally {
      setSavingAnnouncement(false);
    }
  };

  const filteredUsers = (overview?.users ?? []).filter((u) =>
    u.username.toLowerCase().includes(userSearch.trim().toLowerCase())
  );

  return (
    <section
      id="panel-admin"
      data-testid="admin-dashboard-panel"
      aria-label="מסך מנהל רשמי"
      className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col gap-5 border border-emerald-500/40"
    >
      {/* Top Official Admin Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-2xl">
            🛡️
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white">
              מסך מנהל רשמי — מעבדת החוליקים
            </h2>
            <p className="text-xs text-emerald-300/90">
              מעקב משתמשים מחוברים, היסטוריית כניסות וזמני שהייה, ניהול קלונקים, פרסום מאמרים והודעות מערכת
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchOverview()}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition cursor-pointer"
          >
            🔄 רענן נתונים
          </button>
          <button
            id="btn-admin-lock"
            type="button"
            onClick={onLockAdmin}
            className="px-3.5 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/40 text-xs font-bold text-rose-200 transition cursor-pointer"
          >
            🔒 נעל מסך מנהל
          </button>
        </div>
      </div>

      {/* Live KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-slate-950/85 border border-slate-800 p-4">
          <div className="text-xs text-slate-400">משתמשים רשומים</div>
          <div
            data-testid="admin-kpi-users"
            className="text-2xl font-extrabold text-white font-mono-tech tabular-nums mt-1"
          >
            {overview ? overview.stats.totalUsers.toLocaleString('he-IL') : '—'}
          </div>
        </div>
        <div className="rounded-2xl bg-slate-950/85 border border-emerald-500/35 p-4">
          <div className="text-xs text-emerald-300">מחוברים כעת</div>
          <div
            data-testid="admin-kpi-online"
            className="text-2xl font-extrabold text-emerald-300 font-mono-tech tabular-nums mt-1"
          >
            {overview ? overview.stats.onlineUsers.toLocaleString('he-IL') : '—'}
          </div>
        </div>
        <div className="rounded-2xl bg-slate-950/85 border border-slate-800 p-4">
          <div className="text-xs text-slate-400">סך כניסות רשומות</div>
          <div className="text-2xl font-extrabold text-sky-300 font-mono-tech tabular-nums mt-1">
            {overview ? overview.stats.totalSessions.toLocaleString('he-IL') : '—'}
          </div>
        </div>
        <div className="rounded-2xl bg-slate-950/85 border border-amber-500/35 p-4">
          <div className="text-xs text-amber-300">קלונקים בכלכלה</div>
          <div className="text-2xl font-extrabold text-amber-300 font-mono-tech tabular-nums mt-1">
            {overview ? overview.stats.totalKlonksInEconomy.toLocaleString('he-IL') : '—'}
          </div>
        </div>
      </div>

      {/* Feedback banners */}
      {error && (
        <div role="alert" className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl bg-emerald-950/60 border border-emerald-500/40 px-4 py-2.5 text-xs text-emerald-200 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-emerald-300 hover:text-white cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Navigation Sub-tabs */}
      <div className="flex flex-wrap gap-2 bg-slate-950/80 p-1.5 rounded-xl border border-slate-800 text-xs font-bold self-start">
        <button
          id="admin-tab-users"
          type="button"
          onClick={() => setSection('users')}
          className={`px-4 py-2 rounded-lg transition cursor-pointer ${
            section === 'users' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          👥 משתמשים, כניסות וזמני שהייה
        </button>
        <button
          id="admin-tab-articles"
          type="button"
          onClick={() => setSection('articles')}
          className={`px-4 py-2 rounded-lg transition cursor-pointer ${
            section === 'articles' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          📰 העלאת וניהול מאמרים ({customArticles.length})
        </button>
        <button
          id="admin-tab-announcement"
          type="button"
          onClick={() => setSection('announcement')}
          className={`px-4 py-2 rounded-lg transition cursor-pointer ${
            section === 'announcement' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          📢 הודעת מערכת באתר
        </button>
        {onOpenGoogleDocsArticles && (
          <button
            type="button"
            onClick={onOpenGoogleDocsArticles}
            className="px-4 py-2 rounded-lg text-sky-300 hover:bg-slate-800 transition cursor-pointer"
          >
            📝 ניהול גם ב-Google Docs
          </button>
        )}
      </div>

      {/* SECTION 1: USERS & SESSIONS */}
      {section === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="חפש משתמש לפי שם..."
              className="w-full sm:w-72 rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
            />
            <span className="text-xs text-slate-400">
              מציג {filteredUsers.length} מתוך {overview?.users.length ?? 0} משתמשים
            </span>
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-slate-400">טוען נתוני משתמשים...</div>
          ) : filteredUsers.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 rounded-2xl bg-slate-950/60 border border-slate-800">
              לא נמצאו משתמשים התואמים לחיפוש.
            </div>
          ) : (
            <div className="space-y-3" data-testid="admin-users-list">
              {filteredUsers.map((u) => {
                const holik = getHolikById(u.activeHolikId);
                const isExpanded = expandedUserId === u.id;
                const selectedGrantId = grantHolikSelection[u.id] || SHOP_HOLIKS[0].id;
                return (
                  <div
                    key={u.id}
                    data-testid={`admin-user-row-${u.username}`}
                    className="rounded-2xl bg-slate-950/85 border border-slate-800 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <HolikAvatar holik={holik} size={38} />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-extrabold text-white">{u.username}</span>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                                u.isOnline
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                                  : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {u.isOnline ? '🟢 מחובר כעת' : '⚪ לא מקוון'}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                            <span>חוליק פעיל: {holik.name}</span>
                            <span>·</span>
                            <span>בבעלותו {u.unlockedCount} חוליקים</span>
                            <span>·</span>
                            <span className="text-amber-300 font-bold tabular-nums">
                              {formatKlonks(u.klonks)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs">
                        <div>
                          <div className="text-slate-400">כניסה אחרונה</div>
                          <div className="text-slate-200 font-mono-tech tabular-nums">
                            {formatHebrewTimestamp(u.lastLoginAt)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">מס׳ כניסות</div>
                          <div className="text-sky-300 font-bold font-mono-tech tabular-nums">
                            {u.totalLogins}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">זמן שהייה כולל</div>
                          <div className="text-emerald-300 font-bold tabular-nums">
                            {formatSessionDurationHe(u.totalTimeSeconds)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setExpandedUserId(isExpanded ? null : u.id)}
                          className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer"
                        >
                          {isExpanded ? 'הסתר פירוט ▲' : 'כניסות וניהול ▼'}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="pt-3 border-t border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-4">
                        {/* Session Timestamps & Durations */}
                        <div className="lg:col-span-7 space-y-2">
                          <h4 className="text-xs font-bold text-sky-300">
                            ⏱️ היסטוריית כניסות מדויקת ({u.sessions.length})
                          </h4>
                          <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                            {u.sessions.length === 0 ? (
                              <p className="text-xs text-slate-500">אין כניסות מתועדות.</p>
                            ) : (
                              u.sessions.map((s) => (
                                <div
                                  key={s.id}
                                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-[11px]"
                                >
                                  <div className="space-y-0.5">
                                    <div className="text-slate-200 font-mono-tech tabular-nums">
                                      נכנס: {formatHebrewTimestamp(s.loginAt)}
                                    </div>
                                    <div className="text-slate-400 font-mono-tech tabular-nums">
                                      {s.logoutAt
                                        ? `יצא: ${formatHebrewTimestamp(s.logoutAt)}`
                                        : s.isActive
                                          ? 'סטטוס: פעיל כעת באתר'
                                          : `פעילות אחרונה: ${formatHebrewTimestamp(s.lastSeenAt)}`}
                                    </div>
                                  </div>
                                  <div className="font-bold text-emerald-300 tabular-nums">
                                    משך: {formatSessionDurationHe(s.durationSeconds)}
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>

                        {/* Admin Actions for this User */}
                        <div className="lg:col-span-5 space-y-3 bg-slate-900/70 border border-slate-800 rounded-xl p-3.5 text-xs">
                          <h4 className="font-bold text-amber-300">⚙️ פעולות ניהול למשתמש</h4>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleAdjustUser(u.id, { addKlonks: 50 })}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 font-bold cursor-pointer"
                            >
                              +50 קלונקים
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleAdjustUser(u.id, { addKlonks: 500 })}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 font-bold cursor-pointer"
                            >
                              +500 קלונקים
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleAdjustUser(u.id, { addKlonks: -50 })}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-rose-300 font-bold cursor-pointer"
                            >
                              -50 קלונקים
                            </button>
                          </div>

                          <div className="flex gap-1.5">
                            <select
                              value={selectedGrantId}
                              onChange={(e) =>
                                setGrantHolikSelection((prev) => ({ ...prev, [u.id]: e.target.value }))
                              }
                              className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white text-[11px]"
                            >
                              {SHOP_HOLIKS.map((h) => (
                                <option key={h.id} value={h.id}>
                                  {h.name} ({h.price} קלונקים)
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                void handleAdjustUser(u.id, { grantHolikId: selectedGrantId })
                              }
                              className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold cursor-pointer shrink-0"
                            >
                              הענק חוליק
                            </button>
                          </div>

                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              dir="ltr"
                              value={newPasswordInput[u.id] ?? ''}
                              onChange={(e) =>
                                setNewPasswordInput((prev) => ({ ...prev, [u.id]: e.target.value }))
                              }
                              placeholder="איפוס סיסמה (לפחות 4 תווים)..."
                              className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const pw = newPasswordInput[u.id] ?? '';
                                if (pw.length >= 4) {
                                  void handleAdjustUser(u.id, { newPassword: pw });
                                  setNewPasswordInput((prev) => ({ ...prev, [u.id]: '' }));
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold cursor-pointer shrink-0"
                            >
                              שנה סיסמה
                            </button>
                          </div>

                          <div className="pt-1 border-t border-slate-800 flex justify-end">
                            <button
                              type="button"
                              onClick={() => void handleDeleteUser(u.id)}
                              className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 font-bold cursor-pointer"
                            >
                              {confirmDeleteUserId === u.id ? 'אשר מחיקת משתמש סופית' : '🗑️ מחק משתמש'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: PUBLISH & MANAGE ARTICLES */}
      {section === 'articles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleCreateArticle}
            className="lg:col-span-7 rounded-2xl bg-slate-950/85 border border-slate-800 p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-extrabold text-amber-300">
              ➕ פרסום מאמר מדעי חדש באתר (נשמר לכולם)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="admin-art-title" className="block text-slate-400 mb-1">
                  כותרת המאמר *
                </label>
                <input
                  id="admin-art-title"
                  type="text"
                  required
                  value={artTitle}
                  onChange={(e) => setArtTitle(e.target.value)}
                  placeholder="למשל: אפקט הקלונק המצטבר בקרב חוליקים זוהרים"
                  className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div>
                <label htmlFor="admin-art-author" className="block text-slate-400 mb-1">
                  מחבר/ת
                </label>
                <input
                  id="admin-art-author"
                  type="text"
                  value={artAuthor}
                  onChange={(e) => setArtAuthor(e.target.value)}
                  placeholder="פרופ׳ חוליק..."
                  className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div>
                <label htmlFor="admin-art-year" className="block text-slate-400 mb-1">
                  שנה
                </label>
                <input
                  id="admin-art-year"
                  type="text"
                  value={artYear}
                  onChange={(e) => setArtYear(e.target.value)}
                  className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="admin-art-inst" className="block text-slate-400 mb-1">
                  מוסד מחקרי
                </label>
                <input
                  id="admin-art-inst"
                  type="text"
                  value={artInstitution}
                  onChange={(e) => setArtInstitution(e.target.value)}
                  className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="admin-art-abstract" className="block text-slate-400 mb-1">
                  תקציר (Abstract) *
                </label>
                <textarea
                  id="admin-art-abstract"
                  rows={2}
                  required
                  value={artAbstract}
                  onChange={(e) => setArtAbstract(e.target.value)}
                  className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div>
                <label htmlFor="admin-art-method" className="block text-slate-400 mb-1">
                  מתודולוגיה
                </label>
                <textarea
                  id="admin-art-method"
                  rows={2}
                  value={artMethodology}
                  onChange={(e) => setArtMethodology(e.target.value)}
                  className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div>
                <label htmlFor="admin-art-findings" className="block text-slate-400 mb-1">
                  ממצאים
                </label>
                <textarea
                  id="admin-art-findings"
                  rows={2}
                  value={artFindings}
                  onChange={(e) => setArtFindings(e.target.value)}
                  className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="admin-art-conclusions" className="block text-slate-400 mb-1">
                  מסקנות
                </label>
                <textarea
                  id="admin-art-conclusions"
                  rows={2}
                  value={artConclusions}
                  onChange={(e) => setArtConclusions(e.target.value)}
                  className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-white focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            <button
              id="btn-admin-publish-article"
              type="submit"
              disabled={submittingArticle}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold transition cursor-pointer disabled:opacity-60"
            >
              {submittingArticle ? 'מפרסם...' : '📰 פרסם מאמר בארכיון המעבדה'}
            </button>
          </form>

          <div className="lg:col-span-5 rounded-2xl bg-slate-950/85 border border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-white">
              📚 מאמרים שפורסמו מהנהלת האתר ({customArticles.length})
            </h3>
            {customArticles.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                עדיין לא פורסמו מאמרים נוספים דרך מסך המנהל. פרסמו מאמר משמאל והוא יופיע מיד בלשונית &quot;מאמרים&quot; לכל המשתמשים.
              </p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {customArticles.map((art) => (
                  <div
                    key={art.id}
                    className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <strong className="text-amber-200">{art.title}</strong>
                      <button
                        type="button"
                        onClick={() => void handleDeleteArticle(art.id)}
                        className="text-rose-400 hover:text-rose-200 text-[11px] shrink-0 cursor-pointer"
                      >
                        מחק
                      </button>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {art.author} · {art.year}
                    </div>
                    <p className="text-slate-300 line-clamp-2">{art.abstract}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: ANNOUNCEMENT */}
      {section === 'announcement' && (
        <div className="rounded-2xl bg-slate-950/85 border border-slate-800 p-5 space-y-4 max-w-2xl">
          <div>
            <h3 className="text-sm font-extrabold text-white">📢 הודעת הנהלה גלובלית במעבדה</h3>
            <p className="text-xs text-slate-400 mt-1">
              הודעה זו תופיע כפס בולט בראש האתר לכל השחקנים והחוקרים המחוברים. השאירו ריק או לחצו הסר כדי לכבות.
            </p>
          </div>
          <input
            id="admin-announcement-input"
            type="text"
            maxLength={220}
            value={announcementText}
            onChange={(e) => setAnnouncementText(e.target.value)}
            placeholder="לדוגמה: סוף שבוע כפול של חציבות במיינקראפט חוליקים!"
            className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-400"
          />
          <div className="flex items-center gap-2">
            <button
              id="btn-save-announcement"
              type="button"
              disabled={savingAnnouncement}
              onClick={() => void handleSaveAnnouncement(announcementText)}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer disabled:opacity-60"
            >
              שמור ופרסם הודעה
            </button>
            {currentAnnouncement?.message && (
              <button
                type="button"
                disabled={savingAnnouncement}
                onClick={() => {
                  setAnnouncementText('');
                  void handleSaveAnnouncement('');
                }}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-rose-300 text-xs font-bold cursor-pointer"
              >
                הסר הודעה פעילה
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
