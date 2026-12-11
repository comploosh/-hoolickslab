import React, { useEffect, useRef, useState } from 'react';
import {
  CLICKODE_TEMPLATES,
  COMMAND_CATALOG,
  DEFAULT_PROGRAM,
  IF_ACTIONS,
  IF_CONDITIONS,
  makeBlock,
} from '../data/clickodeCatalog';
import type {
  ClickodeBlock,
  ClickodeCommandId,
  IfActionId,
  IfConditionId,
  SavedClickodeScript,
} from '../types/holik';
import { playTone } from '../utils/audio';
import {
  encodeBase64Utf8,
  sanitizeClickodeProgram,
  sanitizeSavedScripts,
} from '../utils/holikIdentity';

interface ClickodePanelProps {
  program: ClickodeBlock[];
  onChangeProgram: (next: ClickodeBlock[]) => void;
  isRunning: boolean;
  activeCmdIndex: number;
  onRun: () => void;
  onStop: () => void;
}

const STORAGE_KEY = 'holikim_clickode_saved_scripts_v1';

const CATEGORIES: { id: 'all' | 'holikim' | 'physics' | 'logic' | 'style'; label: string }[] = [
  { id: 'all', label: 'הכל' },
  { id: 'holikim', label: 'חוליקים' },
  { id: 'physics', label: 'פיזיקה' },
  { id: 'logic', label: 'לוגיקה ותנאים' },
  { id: 'style', label: 'מראה וצליל' },
];

export const ClickodePanel: React.FC<ClickodePanelProps> = ({
  program,
  onChangeProgram,
  isRunning,
  activeCmdIndex,
  onRun,
  onStop,
}) => {
  const [cat, setCat] = useState<'all' | 'holikim' | 'physics' | 'logic' | 'style'>('all');
  const [savedScripts, setSavedScripts] = useState<SavedClickodeScript[]>([]);
  const [scriptName, setScriptName] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [showTemplates, setShowTemplates] = useState(false);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        setSavedScripts(sanitizeSavedScripts(parsed));
      }
    } catch {
      // Ignore storage read errors
    }
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const persistScripts = (next: SavedClickodeScript[]) => {
    setSavedScripts(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage write errors
    }
  };

  const showTempMessage = (msg: string) => {
    setFeedbackMsg(msg);
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => {
      setFeedbackMsg(null);
      feedbackTimerRef.current = null;
    }, 2600);
  };

  const handleAddBlock = (cmd: ClickodeCommandId) => {
    if (isRunning || program.length >= 25) return;
    onChangeProgram([...program, makeBlock(cmd)]);
    playTone(580, 0.05, 'sine', 0.05);
  };

  const handleSaveScript = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = scriptName.trim();
    if (!trimmed) {
      showTempMessage('נא להזין שם לתסריט לפני השמירה.');
      return;
    }
    if (program.length === 0) {
      showTempMessage('אי אפשר לשמור תסריט ריק.');
      return;
    }
    const newEntry: SavedClickodeScript = {
      id: `scr_${Date.now()}`,
      name: trimmed,
      createdAt: Date.now(),
      program: program.map((b) => ({ ...b })),
    };
    const updated = [newEntry, ...savedScripts.filter((s) => s.name !== trimmed)].slice(0, 15);
    persistScripts(updated);
    setScriptName('');
    playTone(660, 0.08, 'triangle', 0.06);
    showTempMessage(`התסריט "${trimmed}" נשמר בהצלחה!`);
  };

  const handleLoadScript = (script: SavedClickodeScript) => {
    if (isRunning) return;
    const valid = sanitizeClickodeProgram(script.program);
    if (!valid) return;
    onChangeProgram(valid.map((b) => ({ ...b })));
    playTone(540, 0.08, 'sine', 0.05);
    showTempMessage(`נטען התסריט "${script.name}"`);
  };

  const handleDeleteSaved = (id: string) => {
    persistScripts(savedScripts.filter((s) => s.id !== id));
    playTone(300, 0.06, 'sine', 0.04);
  };

  const handleShareScript = async () => {
    if (program.length === 0) {
      showTempMessage('התסריט ריק — הוסיפו פקודות לפני השיתוף.');
      return;
    }
    const payload = JSON.stringify(program);
    try {
      const encoded = encodeBase64Utf8(payload);
      const shareUrl = `${window.location.origin}${window.location.pathname}?script=${encodeURIComponent(encoded)}`;
      let copied = false;
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(shareUrl);
          copied = true;
        }
      } catch {
        copied = false;
      }

      if (!copied && typeof document !== 'undefined') {
        try {
          const ta = document.createElement('textarea');
          ta.value = shareUrl;
          ta.setAttribute('readonly', 'true');
          ta.className = 'fixed -top-[9999px] left-0 opacity-0 pointer-events-none';
          document.body.appendChild(ta);
          ta.select();
          copied = document.execCommand('copy');
          document.body.removeChild(ta);
        } catch {
          copied = false;
        }
      }

      if (copied) {
        showTempMessage('קישור השיתוף הועתק ללוח!');
      } else {
        showTempMessage('לא ניתן היה להעתיק אוטומטית בדפדפן זה.');
      }
      playTone(720, 0.08, 'sine', 0.05);
    } catch {
      showTempMessage('שגיאה ביצירת קישור השיתוף.');
    }
  };

  const commandEntries = Object.entries(COMMAND_CATALOG) as [
    ClickodeCommandId,
    (typeof COMMAND_CATALOG)[ClickodeCommandId]
  ][];

  return (
    <div id="panel-clickode" className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white">קליקוד — תכנות בקליקים</h2>
          <p className="text-xs text-slate-400">הרכיבו תסריט, שמרו תחת שם מותאם אישית, והריצו על הבמה</p>
        </div>
        <div className="flex items-center gap-1.5">
          {!isRunning ? (
            <button
              id="btn-run-code"
              type="button"
              onClick={onRun}
              className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shadow-lg shadow-emerald-500/20 transition cursor-pointer"
            >
              ▶ הרץ
            </button>
          ) : (
            <button
              id="btn-stop-code"
              type="button"
              onClick={onStop}
              className="px-3.5 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-extrabold shadow-lg transition cursor-pointer"
            >
              ⏹ עצור
            </button>
          )}
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap gap-1 bg-slate-950/60 p-1 rounded-xl border border-slate-800/80 text-[11px] font-bold">
        {CATEGORIES.map((c) => {
          const active = cat === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setCat(c.id)}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                active ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {c.label}
            </button>
          );
        })}
      </div>

      {/* Command Palette */}
      <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-0.5">
        {commandEntries
          .filter(([, meta]) => cat === 'all' || meta.category === cat)
          .map(([cmd, meta]) => (
            <button
              key={cmd}
              type="button"
              disabled={isRunning}
              onClick={() => handleAddBlock(cmd)}
              className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${meta.btnColor}`}
            >
              {meta.shortLabel}
            </button>
          ))}
      </div>

      {/* Program Sequence */}
      <div className="bg-slate-950/70 rounded-xl border border-slate-800 p-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-bold text-slate-300">
            רצף הפקודות שלך (<span id="program-count">{program.length}</span>):
          </span>
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => setShowTemplates((v) => !v)}
              className="text-indigo-300 hover:text-indigo-200 font-semibold transition cursor-pointer"
            >
              {showTemplates ? 'הסתר תבניות' : '✨ תבניות מוכנות'}
            </button>
            <span className="text-slate-700">|</span>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => {
                onChangeProgram([]);
                playTone(280, 0.06, 'sine', 0.04);
              }}
              className="text-slate-400 hover:text-rose-400 transition cursor-pointer"
            >
              נקה
            </button>
            <span className="text-slate-700">|</span>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => {
                onChangeProgram(DEFAULT_PROGRAM.map((b) => ({ ...b })));
                playTone(420, 0.06, 'sine', 0.04);
              }}
              className="text-slate-400 hover:text-amber-300 transition cursor-pointer"
            >
              ברירת מחדל
            </button>
          </div>
        </div>

        {/* Templates Drawer */}
        {showTemplates && (
          <div className="mb-3 p-2.5 rounded-xl bg-slate-900/95 border border-indigo-500/30 space-y-2">
            <div className="text-[11px] font-bold text-indigo-300">תבניות קוד מוכנות להשראה:</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {CLICKODE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={isRunning}
                  onClick={() => {
                    onChangeProgram(tpl.program.map((b) => ({ ...b })));
                    setShowTemplates(false);
                    playTone(620, 0.07, 'triangle', 0.05);
                    showTempMessage(`נטענה תבנית "${tpl.name}"`);
                  }}
                  className="text-right p-2 rounded-lg bg-slate-950/70 hover:bg-indigo-950/50 border border-slate-800 hover:border-indigo-400/50 transition cursor-pointer"
                >
                  <div className="text-xs font-bold text-white">{tpl.name}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{tpl.description}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Blocks List */}
        <div id="program-list" className="space-y-2 max-h-56 overflow-y-auto pl-1">
          {program.length === 0 ? (
            <div className="text-xs text-slate-500 text-center py-5">
              לחצו על הפקודות למעלה כדי להוסיף צעדים לתסריט
            </div>
          ) : (
            program.map((block, idx) => {
              const meta = COMMAND_CATALOG[block.cmd];
              if (!meta) return null;
              const condMeta = IF_CONDITIONS.find((c) => c.id === block.cond) || IF_CONDITIONS[0];
              return (
                <div
                  key={`${block.cmd}-${idx}`}
                  className={`flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold transition ${
                    meta.color
                  } ${activeCmdIndex === idx ? 'code-block-active' : ''}`}
                >
                  <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
                    <span className="opacity-60 font-mono text-[11px]">{idx + 1}.</span>
                    <span>{meta.icon}</span>
                    {meta.isIf ? (
                      <>
                        <span>אם</span>
                        <select
                          aria-label={`תנאי פקודה ${idx + 1}`}
                          value={block.cond || 'count_gt'}
                          disabled={isRunning}
                          onChange={(e) => {
                            const next = program.map((b, i) =>
                              i === idx ? { ...b, cond: e.target.value as IfConditionId } : b
                            );
                            onChangeProgram(next);
                          }}
                          className="bg-slate-900/90 border border-slate-700 rounded-lg px-1.5 py-0.5 text-[11px] text-white focus:outline-none"
                        >
                          {IF_CONDITIONS.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        {condMeta.hasNum && (
                          <input
                            type="number"
                            aria-label={`ערך תנאי ${idx + 1}`}
                            min={meta.min}
                            max={meta.max}
                            step={meta.step}
                            value={block.num ?? meta.defaultNum}
                            disabled={isRunning}
                            onChange={(e) => {
                              const parsed = parseFloat(e.target.value);
                              const val = Number.isNaN(parsed)
                                ? meta.defaultNum ?? 0
                                : Math.max(meta.min ?? 0, Math.min(meta.max ?? 450, parsed));
                              onChangeProgram(
                                program.map((b, i) => (i === idx ? { ...b, num: val } : b))
                              );
                            }}
                            className="w-14 bg-slate-900/90 border border-slate-700 rounded-lg px-1.5 py-0.5 text-[11px] text-amber-300 text-center font-mono focus:outline-none"
                          />
                        )}
                        <span>אז</span>
                        <select
                          aria-label={`פעולת תנאי ${idx + 1}`}
                          value={block.thenCmd || 'burst'}
                          disabled={isRunning}
                          onChange={(e) => {
                            const next = program.map((b, i) =>
                              i === idx ? { ...b, thenCmd: e.target.value as IfActionId } : b
                            );
                            onChangeProgram(next);
                          }}
                          className="bg-slate-900/90 border border-slate-700 rounded-lg px-1.5 py-0.5 text-[11px] text-white focus:outline-none"
                        >
                          {IF_ACTIONS.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.label}
                            </option>
                          ))}
                        </select>
                      </>
                    ) : meta.defaultNum !== undefined ? (
                      <>
                        <span>{meta.prefix}</span>
                        <input
                          type="number"
                          aria-label={`ערך פקודה ${idx + 1}`}
                          min={meta.min}
                          max={meta.max}
                          step={meta.step}
                          value={block.num ?? meta.defaultNum}
                          disabled={isRunning}
                          onChange={(e) => {
                            const parsed = parseFloat(e.target.value);
                            const val = Number.isNaN(parsed)
                              ? meta.defaultNum ?? 0
                              : Math.max(meta.min ?? 0, Math.min(meta.max ?? 1500, parsed));
                            onChangeProgram(
                              program.map((b, i) => (i === idx ? { ...b, num: val } : b))
                            );
                          }}
                          className="w-14 bg-slate-900/90 border border-slate-700 rounded-lg px-1.5 py-0.5 text-[11px] text-amber-300 text-center font-mono focus:outline-none"
                        />
                        {meta.suffix && <span>{meta.suffix}</span>}
                      </>
                    ) : (
                      <span>{meta.label}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={isRunning || idx === 0}
                      onClick={() => {
                        const next = [...program];
                        [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                        onChangeProgram(next);
                        playTone(420, 0.04, 'sine', 0.03);
                      }}
                      className="text-slate-400 hover:text-white px-1 py-0.5 rounded text-[10px] cursor-pointer disabled:opacity-30"
                      aria-label={`הזז פקודה ${idx + 1} למעלה`}
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      disabled={isRunning || idx === program.length - 1}
                      onClick={() => {
                        const next = [...program];
                        [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                        onChangeProgram(next);
                        playTone(420, 0.04, 'sine', 0.03);
                      }}
                      className="text-slate-400 hover:text-white px-1 py-0.5 rounded text-[10px] cursor-pointer disabled:opacity-30"
                      aria-label={`הזז פקודה ${idx + 1} למטה`}
                    >
                      ▼
                    </button>
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => {
                        onChangeProgram(program.filter((_, i) => i !== idx));
                        playTone(300, 0.05, 'sine', 0.04);
                      }}
                      className="text-slate-400 hover:text-rose-400 px-1 py-0.5 rounded transition cursor-pointer"
                      aria-label={`הסר פקודה ${idx + 1}`}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Save, Load & Share Scripts (localStorage) */}
      <div className="bg-slate-950/70 rounded-xl border border-slate-800 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-200">שמירה ושיתוף תסריטים</span>
          <button
            type="button"
            onClick={handleShareScript}
            className="px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/30 text-indigo-200 text-[11px] font-semibold transition cursor-pointer"
          >
            🔗 שתף קישור לתסריט
          </button>
        </div>

        <form onSubmit={handleSaveScript} className="flex items-center gap-1.5">
          <input
            id="clickode-save-name"
            type="text"
            value={scriptName}
            onChange={(e) => setScriptName(e.target.value)}
            placeholder="שם התסריט לשמירה..."
            className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
          />
          <button
            id="btn-save-script"
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition cursor-pointer shrink-0"
          >
            💾 שמור
          </button>
        </form>

        {feedbackMsg && (
          <div className="text-[11px] text-emerald-300 font-medium">{feedbackMsg}</div>
        )}

        {savedScripts.length > 0 ? (
          <div className="space-y-1 max-h-28 overflow-y-auto">
            {savedScripts.map((scr) => (
              <div
                key={scr.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800 text-xs"
              >
                <button
                  type="button"
                  onClick={() => handleLoadScript(scr)}
                  className="flex-1 text-right text-slate-200 hover:text-amber-300 font-medium truncate cursor-pointer"
                >
                  {scr.name} ({scr.program.length} פקודות)
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSaved(scr.id)}
                  aria-label={`מחק תסריט ${scr.name}`}
                  className="text-slate-500 hover:text-rose-400 px-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-[11px] text-slate-500">
            עדיין אין תסריטים שמורים — שמרו את התסריט הנוכחי או טענו תבנית מוכנה.
          </div>
        )}
      </div>
    </div>
  );
};
