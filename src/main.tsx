import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface BoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6 text-center" dir="rtl">
          <div className="max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-6 space-y-4">
            <h1 className="text-lg font-extrabold text-amber-300">משהו השתבש בתצוגה</h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              ההתחברות והקלונקים שלך שמורים. לחץ על הכפתור כדי לטעון מחדש את המסך בצורה תקינה.
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false });
              }}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-extrabold cursor-pointer transition"
            >
              חזור למעבדה
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
