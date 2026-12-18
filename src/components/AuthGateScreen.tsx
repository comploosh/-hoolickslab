import React, { useState } from 'react';
import { SHOP_HOLIKS, STARTER_HOLIKS } from '../data/holikCatalog';
import type { SiteUser } from '../types/holik';
import { HolikAvatar } from './HolikAvatar';

interface AuthGateScreenProps {
  initialUsername?: string;
  sessionNotice?: string | null;
  onAuthenticated: (user: SiteUser, userToken: string, userSeal?: string) => void;
}

export const AuthGateScreen: React.FC<AuthGateScreenProps> = ({
  initialUsername = '',
  sessionNotice = null,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState(initialUsername);
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewHoliks = [
    STARTER_HOLIKS[0],
    SHOP_HOLIKS[0], // Pirate eyepatch
    SHOP_HOLIKS[1], // Color shift
    SHOP_HOLIKS[6], // Crown
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.user || !data?.userToken) {
        setErrorMsg(data?.message || 'ההתחברות נכשלה. בדקו שם משתמש וסיסמה.');
        return;
      }
      onAuthenticated(
        data.user as SiteUser,
        String(data.userToken),
        typeof data.userSeal === 'string' ? data.userSeal : undefined
      );
    } catch {
      setErrorMsg('שגיאת תקשורת מול השרת. נסו שוב בעוד רגע.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      id="auth-gate-screen"
      data-testid="auth-gate-screen"
      className="min-h-screen flex items-center justify-center px-4 py-10 bg-slate-950"
    >
      <div className="w-full max-w-md glass-panel rounded-3xl border border-slate-800/90 p-6 sm:p-8 shadow-2xl space-y-6 text-right">
        <div className="flex flex-col items-center text-center gap-3">
          <div className="flex items-center justify-center gap-3 py-1">
            {previewHoliks.map((h) => (
              <div
                key={h.id}
                className="w-12 h-12 rounded-2xl bg-slate-900/90 border border-slate-800 flex items-center justify-center"
              >
                <HolikAvatar holik={h} size={38} />
              </div>
            ))}
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-white">מעבדת החוליקים</h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              היכנסו עם שם משתמש וסיסמה כדי לשמור קלונקים, לפתוח 50 חוליקי פתיחה ולשחק בכל המשחקים
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-900/90 border border-slate-800 text-xs font-bold">
          <button
            id="auth-tab-login"
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
            }}
            className={`py-2 rounded-lg transition cursor-pointer ${
              mode === 'login'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            כניסה לחשבון
          </button>
          <button
            id="auth-tab-register"
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg(null);
            }}
            className={`py-2 rounded-lg transition cursor-pointer ${
              mode === 'register'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            הרשמה חדשה
          </button>
        </div>

        {sessionNotice && !errorMsg && (
          <div
            role="status"
            data-testid="auth-session-notice"
            className="rounded-xl border border-amber-500/45 bg-amber-950/60 px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed"
          >
            {sessionNotice}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            data-testid="auth-error-banner"
            className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed"
          >
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="auth-username" className="block text-xs font-semibold text-slate-300">
              שם משתמש
            </label>
            <input
              id="auth-username"
              type="text"
              required
              minLength={2}
              maxLength={24}
              autoFocus
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="לדוגמה: חוקר_חוליק"
              className="w-full rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-300">
              סיסמה
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={4}
              maxLength={72}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="לפחות 4 תווים"
              className="w-full rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <button
            id="auth-submit-btn"
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3 rounded-xl bg-gradient-to-l from-amber-400 to-orange-500 hover:brightness-105 text-slate-950 font-extrabold text-sm transition cursor-pointer disabled:opacity-60"
          >
            {isSubmitting
              ? 'מתחבר למעבדה...'
              : mode === 'register'
                ? 'צור חשבון וקבל 50 חוליקים חינם'
                : 'כניסה למעבדת החוליקים'}
          </button>
        </form>
      </div>
    </div>
  );
};
