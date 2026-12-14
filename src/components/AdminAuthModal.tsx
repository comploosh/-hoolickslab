import React, { useEffect, useState } from 'react';

interface AdminAuthModalProps {
  open: boolean;
  isVerifying: boolean;
  step1Token: string;
  errorMessage: string | null;
  onClose: () => void;
  onSubmitPassword2: (step1Token: string, password2: string) => void;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  open,
  isVerifying,
  step1Token,
  errorMessage,
  onClose,
  onSubmitPassword2,
}) => {
  const [password2, setPassword2] = useState('');
  const [showPassword2, setShowPassword2] = useState(false);

  useEffect(() => {
    if (!open) {
      setPassword2('');
      setShowPassword2(false);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isVerifying || !password2 || !step1Token) return;
    onSubmitPassword2(step1Token, password2);
  };

  const resetAndClose = () => {
    setPassword2('');
    setShowPassword2(false);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      onClick={() => {
        if (!isVerifying) resetAndClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-auth-title"
        data-testid="admin-auth-modal"
        className="w-full max-w-md rounded-2xl border border-emerald-500/45 bg-slate-900/95 p-6 shadow-2xl shadow-black/75 space-y-4 text-right"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300">
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="4" y="11" width="16" height="9" rx="2" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
            </span>
            <div>
              <h2 id="admin-auth-title" className="text-base font-extrabold text-white">
                שלב 2 — אימות סיסמת מנהל שנייה
              </h2>
              <p className="text-xs text-emerald-300/90">
                הסיסמה הראשונה אומתה בהצלחה בחוליק AI. הזינו כעת את הסיסמה השנייה לפתיחת מסך המנהל הרשמי.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="סגירת חלון אימות"
            disabled={isVerifying}
            onClick={resetAndClose}
            className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed"
          >
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          <div className="space-y-1.5">
            <label htmlFor="admin-password-input-2" className="block text-xs font-semibold text-slate-300">
              סיסמה שנייה (ADMIN_PASSWORD_2)
            </label>
            <div className="relative flex items-center">
              <input
                id="admin-password-input-2"
                type={showPassword2 ? 'text' : 'password'}
                required
                autoFocus
                autoComplete="current-password"
                disabled={isVerifying}
                value={password2}
                onChange={(e) => setPassword2(e.target.value)}
                placeholder="הקלד סיסמה שנייה..."
                dir="ltr"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 pl-16 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPassword2((prev) => !prev)}
                disabled={isVerifying}
                aria-label={showPassword2 ? 'הסתר סיסמה שנייה' : 'הצג סיסמה שנייה'}
                className="absolute left-2 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors"
              >
                {showPassword2 ? 'הסתר' : 'הצג'}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={isVerifying}
              onClick={resetAndClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              ביטול
            </button>
            <button
              id="admin-password-submit"
              type="submit"
              disabled={isVerifying || !password2}
              className="px-5 py-2 rounded-xl text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isVerifying ? 'מאמת כניסה...' : 'כניסה למסך מנהל רשמי'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
