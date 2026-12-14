import React, { useEffect, useRef, useState } from 'react';
import type { AiChatMessage, HolikDef, ToolId } from '../types/holik';

interface AiChatPanelProps {
  particleCount: number;
  activeHolik: HolikDef;
  gravity: number;
  size: number;
  bounce: number;
  creaturesMode: boolean;
  activeTool: ToolId;
  programLength: number;
  onTriggerAdminStep2: (step1Token: string) => void;
}

const TOOL_NAMES_HE: Record<ToolId, string> = {
  spawn: 'הוספה',
  attract: 'משיכה',
  repel: 'דחייה',
  vortex: 'מערבולת',
};

const QUICK_PROMPTS = [
  'מה דעתך על מה שקורה עכשיו על הבמה שלי?',
  'ספר לי סוד מדעי מביך על חוליקים בפינת המסך',
  'איך לבנות תסריט קליקוד מגניב עם אם-אז?',
  'איזה חוליקים כדאי לקנות בחנות בשביל המשחקים?',
];

export const AiChatPanel: React.FC<AiChatPanelProps> = ({
  particleCount,
  activeHolik,
  gravity,
  size,
  bounce,
  creaturesMode,
  activeTool,
  programLength,
  onTriggerAdminStep2,
}) => {
  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: 'שלום ממעבדת החוליקים! אני חוליק AI — חוקר חלקיקים דיגיטליים במשמרת לילה. אני רואה את החוליק שבחרת מהתיבה ואת מה שקורה על הבמה, ואשמח לשוחח על הניסוי, המשחקים, הקליקוד והמיקרוסקופ.',
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const msgSeqRef = useRef(1);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const scrollToBottom = () => {
    requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    });
  };

  const sendQuestion = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || isLoading) return;

    setIsLoading(true);
    try {
      // Server-side Step-1 check against ADMIN_PASSWORD without exposing any secret to client
      const step1Res = await fetch('/api/admin-check-step1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password1: q }),
      });
      if (step1Res.ok) {
        const step1Data = await step1Res.json().catch(() => null);
        if (step1Data?.matched && typeof step1Data.step1Token === 'string') {
          setInput('');
          setIsLoading(false);
          onTriggerAdminStep2(step1Data.step1Token);
          return;
        }
      }
    } catch {
      // Fall through to regular chat on network blip
    }

    const userMsg: AiChatMessage = {
      id: `u_${Date.now()}_${msgSeqRef.current++}`,
      role: 'user',
      text: q,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    scrollToBottom();

    try {
      const apiHistory = nextHistory
        .filter((m) => m.id !== 'welcome' && (m.role === 'user' || m.role === 'model'))
        .slice(0, -1)
        .map((m) => ({ role: m.role as 'user' | 'model', text: m.text }));

      const res = await fetch('/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'chat',
          message: q,
          history: apiHistory,
          stageContext: {
            particleCount,
            activeHolikName: activeHolik.name,
            gravity,
            size,
            bounce,
            creaturesMode,
            activeTool: TOOL_NAMES_HE[activeTool],
            programLength,
          },
        }),
      });

      const data = await res.json().catch(() => null);
      if (!isMountedRef.current) return;

      if (!res.ok || !data?.reply) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err_${Date.now()}_${msgSeqRef.current++}`,
            role: 'error',
            text: data?.message || 'אירעה שגיאה בקבלת תשובה מהמודל.',
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `m_${Date.now()}_${msgSeqRef.current++}`,
            role: 'model',
            text: data.reply,
          },
        ]);
      }
    } catch {
      if (!isMountedRef.current) return;
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}_${msgSeqRef.current++}`,
          role: 'error',
          text: 'שגיאת חיבור לשרת חוליק AI. ודאו שהשרת פועל ונסו שוב.',
        },
      ]);
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
        scrollToBottom();
      }
    }
  };

  return (
    <div id="panel-ai" className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
        <div>
          <h2 className="text-xl font-extrabold text-white">🤖 חוליק AI — מעבדת השיח החיה</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            מחובר בזמן אמת ומודע לחוליק שבחרת ולמצב הבמה שלך
          </p>
        </div>
        <button
          id="btn-ai-clear"
          type="button"
          onClick={() =>
            setMessages([
              {
                id: 'welcome',
                role: 'model',
                text: 'לוח התצפית אופס! מה נחקור עכשיו במעבדת החוליקים?',
              },
            ])
          }
          className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 hover:text-rose-400 transition cursor-pointer"
        >
          נקה שיחה
        </button>
      </div>

      {/* Live Stage Context Strip */}
      <div
        data-testid="ai-stage-context"
        className="px-3.5 py-2 rounded-xl bg-slate-950/75 border border-slate-800 text-xs text-slate-300 flex flex-wrap items-center gap-2"
      >
        <span className="text-amber-300 font-semibold">הקשר במה פעיל:</span>
        <span>{particleCount} חוליקים</span>
        <span aria-hidden="true">·</span>
        <span>חוליק פעיל: {activeHolik.name}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono-tech">כבידה {gravity.toFixed(2)}</span>
        <span aria-hidden="true">·</span>
        <span>{creaturesMode ? 'חוליקים חיים' : 'אבק זוהר'}</span>
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={isLoading}
            onClick={() => sendQuestion(q)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-xs text-amber-200 border border-slate-700 transition cursor-pointer disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Chat Messages */}
      <div
        ref={scrollRef}
        id="ai-messages"
        className="min-h-[280px] max-h-[380px] overflow-y-auto space-y-3 bg-slate-950/70 rounded-xl border border-slate-800 p-4 text-sm"
      >
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`p-3 rounded-xl leading-relaxed whitespace-pre-wrap ${
              msg.role === 'user'
                ? 'bg-amber-500/20 border border-amber-500/30 text-amber-100 mr-8'
                : msg.role === 'error'
                  ? 'bg-rose-950/60 border border-rose-500/40 text-rose-200 ml-6'
                  : 'bg-indigo-950/60 border border-indigo-500/30 text-slate-200 ml-6'
            }`}
          >
            {msg.text}
          </div>
        ))}
        {isLoading && (
          <div className="p-3 rounded-xl bg-indigo-950/40 border border-indigo-500/20 text-slate-300 ml-6 text-xs">
            חוליק AI רושם הערות על הלוח...
          </div>
        )}
      </div>

      {/* Chat Input */}
      <form
        id="ai-form"
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion(input);
        }}
        className="flex items-center gap-2"
      >
        <input
          id="ai-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="שאלו אותי כל דבר על החוליקים, המיקרוסקופ או מה שקורה עכשיו על הבמה..."
          className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
        />
        <button
          id="ai-send"
          type="submit"
          disabled={isLoading || !input.trim()}
          className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-extrabold transition shrink-0 cursor-pointer disabled:opacity-50"
        >
          שלח
        </button>
      </form>
    </div>
  );
};
