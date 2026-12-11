import React, { useEffect, useRef, useState } from 'react';
import { HISTORY_ERAS } from '../data/history';
import type { HistoryBattleEra } from '../types/holik';
import {
  type BattleAspectRatio,
  type BattleChoreography,
  normalizeBattleChoreography,
} from '../utils/battleDirector';
import { createBattleEmbers, drawBattleFrame, synthesizeBattleVideo } from '../utils/battleRenderer';

interface VideoGenerationState {
  loading: boolean;
  progressText: string | null;
  videoUrl: string | null;
  choreography: BattleChoreography | null;
  error: string | null;
}

export const HistoryPanel: React.FC = () => {
  const [selectedEraId, setSelectedEraId] = useState<string>(HISTORY_ERAS[0].id);
  const [aspectRatio, setAspectRatio] = useState<BattleAspectRatio>('16:9');
  const [customPrompt, setCustomPrompt] = useState<string>(HISTORY_ERAS[0].videoPrompt);
  const [videoMap, setVideoMap] = useState<Record<string, VideoGenerationState>>({});
  const battleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const createdUrlsRef = useRef<Set<string>>(new Set());
  const eraReqSeqRef = useRef<Record<string, number>>({});
  const isMountedRef = useRef(true);

  const era: HistoryBattleEra =
    HISTORY_ERAS.find((e) => e.id === selectedEraId) || HISTORY_ERAS[0];

  const currentVideoState: VideoGenerationState = videoMap[era.id] || {
    loading: false,
    progressText: null,
    videoUrl: null,
    choreography: null,
    error: null,
  };

  const revokeUrlSafely = (url: string | null | undefined) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    createdUrlsRef.current.delete(url);
  };

  useEffect(() => {
    isMountedRef.current = true;
    const urls = createdUrlsRef.current;
    return () => {
      isMountedRef.current = false;
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

  const handleSelectEra = (nextEra: HistoryBattleEra) => {
    setSelectedEraId(nextEra.id);
    setCustomPrompt(nextEra.videoPrompt);
  };

  // Interactive Dark-Fantasy Battle Theater Canvas (plays either default lore scene or live AI choreography)
  useEffect(() => {
    if (currentVideoState.videoUrl || currentVideoState.loading) return;
    const canvas = battleCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const embers = createBattleEmbers(30);
    const activeChoreography: BattleChoreography = currentVideoState.choreography || {
      title: era.battleTitle,
      entityType: 'leviathan',
      holikColor: era.battleColors.holik,
      enemyColor: era.battleColors.enemy,
      accentColor: era.battleColors.accent,
      acts: [
        {
          caption: era.turningPoint,
          intensity: 0.78,
          formation: 'swarm',
          enemyAction: era.horrorThreat,
        },
      ],
    };
    const isAiLive = Boolean(currentVideoState.choreography);
    const totalSec = Math.max(4.5, activeChoreography.acts.length * 2.2);
    const startMs = performance.now();
    let lastDrawMs = -40;

    const draw = (now: number) => {
      if (now - lastDrawMs >= 32) {
        lastDrawMs = now;
        const parent = canvas.parentElement;
        if (parent) {
          const rect = parent.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const w = Math.floor(rect.width);
            const h = Math.floor(rect.height);
            if (canvas.width !== w || canvas.height !== h) {
              canvas.width = w;
              canvas.height = h;
            }
            const tSec = (Math.max(0, now - startMs) / 1000) % totalSec;
            drawBattleFrame(ctx, w, h, tSec, totalSec, activeChoreography, embers, isAiLive);
          }
        }
      }
      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animId);
  }, [currentVideoState.choreography, currentVideoState.loading, currentVideoState.videoUrl, era]);

  const handleGenerateAiVideo = async () => {
    const targetEraId = era.id;
    const trimmedPrompt = customPrompt.trim();
    if (!trimmedPrompt) {
      setVideoMap((prev) => ({
        ...prev,
        [targetEraId]: {
          loading: false,
          progressText: null,
          videoUrl: prev[targetEraId]?.videoUrl || null,
          choreography: prev[targetEraId]?.choreography || null,
          error: 'נא להזין תיאור סצנה לפני יצירת הסרטון.',
        },
      }));
      return;
    }

    const reqSeq = (eraReqSeqRef.current[targetEraId] || 0) + 1;
    eraReqSeqRef.current[targetEraId] = reqSeq;
    const isStale = () => !isMountedRef.current || eraReqSeqRef.current[targetEraId] !== reqSeq;

    const oldUrl = videoMap[targetEraId]?.videoUrl;
    revokeUrlSafely(oldUrl);

    setVideoMap((prev) => ({
      ...prev,
      [targetEraId]: {
        loading: true,
        progressText: 'מבקש מבמאי ה-AI החינמי לתסרט את הקרב...',
        videoUrl: null,
        choreography: prev[targetEraId]?.choreography || null,
        error: null,
      },
    }));

    try {
      const res = await fetch('/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'battle-director',
          eraTitle: era.eraTitle,
          battleTitle: era.battleTitle,
          horrorThreat: era.horrorThreat,
          prompt: trimmedPrompt,
          aspectRatio,
        }),
      });
      const data = await res.json().catch(() => null);
      if (isStale()) return;

      if (!res.ok) {
        setVideoMap((prev) => ({
          ...prev,
          [targetEraId]: {
            loading: false,
            progressText: null,
            videoUrl: null,
            choreography: prev[targetEraId]?.choreography || null,
            error: data?.message || 'תכנון סרטון הקרב נכשל.',
          },
        }));
        return;
      }

      const choreography = normalizeBattleChoreography(data?.choreography);
      if (!choreography) {
        setVideoMap((prev) => ({
          ...prev,
          [targetEraId]: {
            loading: false,
            progressText: null,
            videoUrl: null,
            choreography: null,
            error: 'תסריט הקרב שחזר מהשרת לא היה שלם. נסו שוב.',
          },
        }));
        return;
      }

      setVideoMap((prev) => ({
        ...prev,
        [targetEraId]: {
          loading: true,
          progressText: 'מרנדר ומקליט סרטון פנטזיה (0%)...',
          videoUrl: null,
          choreography,
          error: null,
        },
      }));

      const blob = await synthesizeBattleVideo(choreography, aspectRatio, (pct) => {
        if (isStale()) return;
        setVideoMap((prev) => {
          const cur = prev[targetEraId];
          if (!cur || !cur.loading) return prev;
          return {
            ...prev,
            [targetEraId]: {
              ...cur,
              progressText: `מרנדר ומקליט סרטון פנטזיה (${pct}%)...`,
            },
          };
        });
      });

      if (isStale()) return;

      let nextVideoUrl: string | null = null;
      if (blob) {
        nextVideoUrl = URL.createObjectURL(blob);
        createdUrlsRef.current.add(nextVideoUrl);
      }

      setVideoMap((prev) => ({
        ...prev,
        [targetEraId]: {
          loading: false,
          progressText: null,
          videoUrl: nextVideoUrl,
          choreography,
          error: blob ? null : 'הדפדפן אינו תומך בהקלטת וידאו ישירה; הוצגה כוריאוגרפיית הקרב החיה.',
        },
      }));
    } catch {
      if (isStale()) return;
      setVideoMap((prev) => ({
        ...prev,
        [targetEraId]: {
          loading: false,
          progressText: null,
          videoUrl: prev[targetEraId]?.videoUrl || null,
          choreography: prev[targetEraId]?.choreography || null,
          error: 'שגיאת רשת בעת הפנייה לשרת במאי הקרב.',
        },
      }));
    }
  };

  return (
    <div id="panel-history" className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col gap-5">
      <div className="border-b border-slate-800/80 pb-4">
        <h2 className="text-xl sm:text-2xl font-extrabold text-white">
          ⚔️ תולדות החוליקים — השושלת העתיקה וקרבות האימה האפיים
        </h2>
        <p className="text-xs sm:text-sm text-slate-400 mt-1">
          כרוניקת הדורות של ממלכת החוליקים, מלחמותיהם במפלצות האופל הדיגיטליות ויצירת סרטוני קרב פנטזיה מבוימים ב-AI (חינם לחלוטין)
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Dynasty Timeline Selector */}
        <div className="lg:col-span-4 space-y-2.5">
          <div className="text-xs font-semibold text-slate-400 px-1">
            בחרו תקופה בשושלת ({HISTORY_ERAS.length} עידנים):
          </div>
          {HISTORY_ERAS.map((item) => {
            const active = item.id === era.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectEra(item)}
                className={`w-full text-right p-3.5 rounded-xl border transition cursor-pointer ${
                  active
                    ? 'bg-rose-950/45 border-rose-500/60 shadow-lg'
                    : 'bg-slate-900/75 border-slate-800 hover:border-slate-700 hover:bg-slate-900'
                }`}
              >
                <div className="text-[11px] text-rose-300/90 font-medium mb-1">
                  {item.eraOrder}
                </div>
                <div className="text-sm font-bold text-white leading-snug">
                  {item.eraTitle}
                </div>
                <div className="text-xs text-slate-400 mt-1">{item.battleTitle}</div>
              </button>
            );
          })}
        </div>

        {/* Chronicle + Battle Theater + AI Fantasy Video Generator */}
        <div className="lg:col-span-8 space-y-4">
          {/* Lore Chronicle Card */}
          <article className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3">
            <div className="space-y-1">
              <div className="text-xs text-rose-400 font-semibold">
                {era.dynastyName} · {era.yearsSpan}
              </div>
              <h3 className="font-editorial text-xl font-bold text-amber-100">
                {era.battleTitle}
              </h3>
              <div className="text-xs text-slate-400">
                איום האימה: <strong className="text-rose-300">{era.horrorThreat}</strong>
              </div>
            </div>

            <p className="text-sm text-slate-200 leading-relaxed">{era.chronicle}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-slate-800/80 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
                <div className="font-bold text-rose-300 mb-0.5">אבדות ותוצאות הקרב</div>
                <p className="text-slate-300 leading-relaxed">{era.casualtiesNote}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
                <div className="font-bold text-amber-300 mb-0.5">נקודת המפנה ההיסטורית</div>
                <p className="text-slate-300 leading-relaxed">{era.turningPoint}</p>
              </div>
            </div>
          </article>

          {/* Interactive Battle Theater + Free AI Video Generation */}
          <div className="p-5 rounded-2xl bg-slate-950/85 border border-rose-500/25 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-white">
                  🎬 תיאטרון הקרב — סרטון פנטזיה מבוים ב-AI והמחשה חיה
                </h4>
                <p className="text-xs text-slate-400">
                  צפו בהמחשת הקרב החיה או הפיקו סרטון קרב תלת-מערכות באמצעות Gemini חינמי + מנוע הקולנוע של המעבדה
                </p>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs">
                <button
                  type="button"
                  onClick={() => setAspectRatio('16:9')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                    aspectRatio === '16:9'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  16:9 לרוחב
                </button>
                <button
                  type="button"
                  onClick={() => setAspectRatio('9:16')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                    aspectRatio === '9:16'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  9:16 לאורך
                </button>
              </div>
            </div>

            {/* Video / Live Battle Viewport */}
            <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-[#070912]">
              {currentVideoState.videoUrl ? (
                <video
                  data-testid="generated-battle-video"
                  src={currentVideoState.videoUrl}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className={`w-full max-h-[380px] object-contain mx-auto bg-black ${
                    aspectRatio === '9:16' ? 'max-w-[260px]' : ''
                  }`}
                />
              ) : (
                <div className="relative h-60 sm:h-72">
                  <canvas
                    ref={battleCanvasRef}
                    data-testid="history-battle-canvas"
                    className="w-full h-full block"
                  />
                  {!currentVideoState.choreography && (
                    <div className="pointer-events-none absolute top-3 right-3 px-2.5 py-1 rounded-md bg-slate-950/85 border border-rose-500/30 text-[11px] text-rose-200">
                      המחשת קרב חיה · {era.eraTitle}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* AI-Directed 3-Act Storyboard Summary */}
            {currentVideoState.choreography && (
              <div
                data-testid="ai-storyboard-cards"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1"
              >
                {currentVideoState.choreography.acts.map((act, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-slate-900/90 border border-amber-500/25 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold text-amber-300">
                      <span>מערכה {idx + 1}</span>
                      <span className="text-rose-300">{act.enemyAction}</span>
                    </div>
                    <p className="text-slate-200 leading-relaxed">{act.caption}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Prompt & Generate Video Button */}
            <div className="space-y-2.5">
              <label
                htmlFor="history-video-prompt"
                className="block text-xs font-semibold text-slate-300"
              >
                תיאור סצנת הפנטזיה לבמאי ה-AI:
              </label>
              <textarea
                id="history-video-prompt"
                rows={2}
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                dir="auto"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    id="btn-generate-battle-video"
                    type="button"
                    disabled={currentVideoState.loading}
                    onClick={handleGenerateAiVideo}
                    className="px-4 py-2 rounded-xl bg-gradient-to-l from-rose-600 to-amber-500 hover:from-rose-500 hover:to-amber-400 text-white text-xs font-extrabold shadow-lg transition cursor-pointer disabled:opacity-60"
                  >
                    {currentVideoState.loading
                      ? `⏳ ${currentVideoState.progressText || 'מביים סרטון קרב...'}`
                      : '🎬 צור סרטון קרב פנטזיה (AI)'}
                  </button>

                  {currentVideoState.videoUrl && (
                    <a
                      href={currentVideoState.videoUrl}
                      download={`holik-battle-${era.id}.webm`}
                      className="px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-xs font-bold transition"
                    >
                      ⬇️ הורד סרטון (.webm)
                    </a>
                  )}
                </div>

                {(currentVideoState.videoUrl || currentVideoState.choreography) && (
                  <button
                    type="button"
                    onClick={() => {
                      revokeUrlSafely(currentVideoState.videoUrl);
                      setVideoMap((prev) => ({
                        ...prev,
                        [era.id]: {
                          loading: false,
                          progressText: null,
                          videoUrl: null,
                          choreography: null,
                          error: null,
                        },
                      }));
                    }}
                    className="text-xs text-slate-400 hover:text-white transition cursor-pointer"
                  >
                    חזור להמחשת הקרב החיה
                  </button>
                )}
              </div>

              {currentVideoState.error && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 leading-relaxed"
                >
                  {currentVideoState.error}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
