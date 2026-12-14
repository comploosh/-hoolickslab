import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ACADEMIC_ARTICLES, LECTURE_QUOTES } from '../data/articles';
import type { AcademicArticle, CustomArticleRecord } from '../types/holik';
import {
  appendArticleToGoogleDoc,
  createHolikArticlesDoc,
  fetchHolikArticlesDoc,
  listUserGoogleDocs,
  WorkspaceAuthError,
  type DriveDocSummary,
  type LoadedGoogleDoc,
} from '../utils/googleDocsApi';
import {
  AUTHORIZED_OWNER_EMAIL,
  isAuthorizedOwnerEmail,
  type NewArticleInput,
} from '../utils/googleDocsParser';
import {
  clearCachedAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
  type WorkspaceUser,
} from '../utils/workspaceAuth';
import { GoogleSignInButton } from './GoogleSignInButton';

const SAVED_DOC_ID_KEY = 'holik_articles_gdoc_id';

const EMPTY_ARTICLE_FORM: NewArticleInput = {
  title: '',
  author: '',
  institution: 'המכון הממלכתי לחוליקולוגיה יישומית',
  year: String(new Date().getFullYear()),
  abstract: '',
  methodology: '',
  findings: '',
  conclusions: '',
};

const SAMPLE_NEW_ARTICLE: NewArticleInput = {
  title: 'השפעת קצב הפריימים על תחושת החשיבות העצמית של חוליקי סייבר בזמן מערבולת',
  author: 'פרופ׳ עידו ניצוץ-זוהר',
  institution: 'המעבדה להפרעות קשב חלקיקיות, באר שבע',
  year: String(new Date().getFullYear()),
  abstract:
    'בחינה אמפירית של התנהגות נחילים בעת סיבוב מערבולת ממושך מעלה כי חוליקים בצבע ציאן מפתחים אשליית מסלול כוכבי ומסרבים לנחות במשך 6.4 שניות לאחר שחרור הסמן.',
  methodology:
    'נמדדו 75 חוליקים בפלטת סייבר תחת סחיפת מערבולת רציפה למשך 20 שניות, תוך תיעוד הילות האנרגיה שנוצרו ביניהם.',
  findings:
    '83% מהחוליקים האיצו את מהירותם ב-14% בכל פעם שהמשתמש העביר את לשונית המסך למיקרוסקופ מיד לאחר הסחרור.',
  conclusions:
    'יש לאפשר לחוליקים מנוחת כבידה קצרה לאחר מערבולת כדי למנוע סנוור מדעי מופרז.',
};

export type ArticlesSubtab = 'articles' | 'lectures' | 'docs';

interface ArticlesPanelProps {
  isDocsUnlocked?: boolean;
  subtab?: ArticlesSubtab;
  onChangeSubtab?: (tab: ArticlesSubtab) => void;
  customArticles?: CustomArticleRecord[];
}

export const ArticlesPanel: React.FC<ArticlesPanelProps> = ({
  isDocsUnlocked = false,
  subtab: controlledSubtab,
  onChangeSubtab,
  customArticles = [],
}) => {
  const [internalSubtab, setInternalSubtab] = useState<ArticlesSubtab>('articles');
  const rawSubtab = controlledSubtab ?? internalSubtab;
  const subtab: ArticlesSubtab = !isDocsUnlocked && rawSubtab === 'docs' ? 'articles' : rawSubtab;
  const setSubtab = (next: ArticlesSubtab) => {
    if (!isDocsUnlocked && next === 'docs') return;
    if (onChangeSubtab) {
      onChangeSubtab(next);
    } else {
      setInternalSubtab(next);
    }
  };
  const [selectedArticleId, setSelectedArticleId] = useState<string>(ACADEMIC_ARTICLES[0].id);

  // Google Workspace Auth & Docs state (access token is kept strictly in memory via workspaceAuth)
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [user, setUser] = useState<WorkspaceUser | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);

  const [driveDocs, setDriveDocs] = useState<DriveDocSummary[]>([]);
  const [loadedDoc, setLoadedDoc] = useState<LoadedGoogleDoc | null>(null);
  const [newDocTitle, setNewDocTitle] = useState<string>('ארכיון מאמרי חוליקים — מעבדת קליקוד');
  const [seedStarterArticles, setSeedStarterArticles] = useState<boolean>(true);
  const [showDocPicker, setShowDocPicker] = useState<boolean>(false);

  const [formState, setFormState] = useState<NewArticleInput>(EMPTY_ARTICLE_FORM);
  const [pendingConfirmArticle, setPendingConfirmArticle] = useState<NewArticleInput | null>(null);

  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const authSessionSeqRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      authSessionSeqRef.current += 1;
    };
  }, []);

  const isOwner = Boolean(user && isAuthorizedOwnerEmail(user.email));

  useEffect(() => {
    if (!pendingConfirmArticle) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setPendingConfirmArticle(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingConfirmArticle]);

  const handleAuthFailure = useCallback((msg?: string) => {
    clearCachedAccessToken();
    setNeedsAuth(true);
    setUser(null);
    if (msg) {
      setErrorMessage(msg);
    }
  }, []);

  const loadWorkspaceData = useCallback(
    async (accessToken: string, preferredDocId?: string | null) => {
      const seq = authSessionSeqRef.current;
      setIsBusy(true);
      setErrorMessage(null);
      try {
        const docs = await listUserGoogleDocs(accessToken);
        if (seq !== authSessionSeqRef.current) return;
        setDriveDocs(docs);

        const targetId =
          preferredDocId ||
          (typeof window !== 'undefined' ? window.localStorage.getItem(SAVED_DOC_ID_KEY) : null);

        if (targetId) {
          try {
            const loaded = await fetchHolikArticlesDoc(accessToken, targetId);
            if (seq !== authSessionSeqRef.current) return;
            setLoadedDoc(loaded);
            setShowDocPicker(false);
          } catch (err) {
            if (seq !== authSessionSeqRef.current) return;
            if (err instanceof WorkspaceAuthError) {
              throw err;
            }
            // Stored doc might have been deleted in Drive; clear saved pointer gracefully
            if (typeof window !== 'undefined') {
              window.localStorage.removeItem(SAVED_DOC_ID_KEY);
            }
            setLoadedDoc(null);
            setShowDocPicker(true);
          }
        } else {
          setShowDocPicker(true);
        }
      } catch (err) {
        if (seq !== authSessionSeqRef.current) return;
        if (err instanceof WorkspaceAuthError) {
          handleAuthFailure(err.message);
        } else {
          setErrorMessage(
            err instanceof Error ? err.message : 'אירעה שגיאה בטעינת מסמכי Google Docs.'
          );
        }
      } finally {
        if (seq === authSessionSeqRef.current) {
          setIsBusy(false);
        }
      }
    },
    [handleAuthFailure]
  );

  useEffect(() => {
    if (!isDocsUnlocked) return;
    const unsubscribe = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setNeedsAuth(false);
        if (isAuthorizedOwnerEmail(authedUser.email)) {
          void loadWorkspaceData(token);
        } else {
          clearCachedAccessToken();
          setLoadedDoc(null);
          setDriveDocs([]);
        }
      },
      () => {
        authSessionSeqRef.current += 1;
        setNeedsAuth(true);
        setUser(null);
      }
    );
    return () => {
      authSessionSeqRef.current += 1;
      unsubscribe();
    };
  }, [isDocsUnlocked, loadWorkspaceData]);

  const handleGoogleLogin = async () => {
    const seq = ++authSessionSeqRef.current;
    setIsLoggingIn(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const result = await googleSignIn();
      if (seq !== authSessionSeqRef.current) return;
      if (result) {
        setUser(result.user);
        setNeedsAuth(false);
        if (!isAuthorizedOwnerEmail(result.user.email)) {
          clearCachedAccessToken();
          setLoadedDoc(null);
          setDriveDocs([]);
          setErrorMessage(
            `אין הרשאה להוספת מאמרים: רק חשבון הבעלים (${AUTHORIZED_OWNER_EMAIL}) מורשה ליצור מסמכים או להוסיף מאמרים.`
          );
          return;
        }
        await loadWorkspaceData(result.accessToken);
      }
    } catch (err) {
      if (seq !== authSessionSeqRef.current) return;
      setErrorMessage(
        err instanceof Error
          ? `ההתחברות ל-Google בוטלה או נכשלה: ${err.message}`
          : 'ההתחברות ל-Google נכשלה.'
      );
    } finally {
      if (isMountedRef.current) {
        setIsLoggingIn(false);
      }
    }
  };

  const handleLogout = async () => {
    authSessionSeqRef.current += 1;
    await logout();
    setPendingConfirmArticle(null);
    setNeedsAuth(true);
    setUser(null);
    setLoadedDoc(null);
    setDriveDocs([]);
    setIsBusy(false);
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const handleCreateDoc = async () => {
    if (!isAuthorizedOwnerEmail(user?.email)) {
      setErrorMessage(`רק חשבון הבעלים (${AUTHORIZED_OWNER_EMAIL}) מורשה ליצור מסמכי מאמרים.`);
      return;
    }
    const seq = authSessionSeqRef.current;
    const token = await getAccessToken();
    if (!isMountedRef.current || seq !== authSessionSeqRef.current) return;
    if (!token) {
      handleAuthFailure('נדרשת התחברות ל-Google כדי ליצור מסמך.');
      return;
    }

    setIsBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const starters: NewArticleInput[] = seedStarterArticles
        ? ACADEMIC_ARTICLES.slice(0, 2).map((a) => ({
            title: a.title,
            author: a.author,
            institution: a.institution,
            year: a.year,
            abstract: a.abstract,
            methodology: a.methodology,
            findings: a.findings,
            conclusions: a.conclusions,
          }))
        : [];

      const created = await createHolikArticlesDoc(token, newDocTitle, starters, user?.email);
      if (!isMountedRef.current || seq !== authSessionSeqRef.current) return;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(SAVED_DOC_ID_KEY, created.documentId);
      }
      setLoadedDoc(created);
      setShowDocPicker(false);
      setStatusMessage(`המסמך "${created.title}" נוצר בהצלחה ב-Google Docs!`);
      const docs = await listUserGoogleDocs(token);
      if (!isMountedRef.current || seq !== authSessionSeqRef.current) return;
      setDriveDocs(docs);
    } catch (err) {
      if (!isMountedRef.current || seq !== authSessionSeqRef.current) return;
      if (err instanceof WorkspaceAuthError) {
        handleAuthFailure(err.message);
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'יצירת המסמך נכשלה.');
      }
    } finally {
      if (isMountedRef.current && seq === authSessionSeqRef.current) {
        setIsBusy(false);
      }
    }
  };

  const handleSelectExistingDoc = async (docId: string) => {
    const seq = authSessionSeqRef.current;
    const token = await getAccessToken();
    if (!isMountedRef.current || seq !== authSessionSeqRef.current) return;
    if (!token) {
      handleAuthFailure('נדרשת התחברות ל-Google כדי לפתוח מסמך.');
      return;
    }

    setIsBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const loaded = await fetchHolikArticlesDoc(token, docId);
      if (!isMountedRef.current || seq !== authSessionSeqRef.current) return;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(SAVED_DOC_ID_KEY, loaded.documentId);
      }
      setLoadedDoc(loaded);
      setShowDocPicker(false);
      setStatusMessage(`חוברת אל המסמך "${loaded.title}" (${loaded.articles.length} מאמרים).`);
    } catch (err) {
      if (!isMountedRef.current || seq !== authSessionSeqRef.current) return;
      if (err instanceof WorkspaceAuthError) {
        handleAuthFailure(err.message);
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'טעינת המסמך נכשלה.');
      }
    } finally {
      if (isMountedRef.current && seq === authSessionSeqRef.current) {
        setIsBusy(false);
      }
    }
  };

  const handleRefreshDoc = async () => {
    if (!loadedDoc) return;
    await handleSelectExistingDoc(loadedDoc.documentId);
  };

  const handleRequestAppendArticle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthorizedOwnerEmail(user?.email)) {
      setErrorMessage(`רק חשבון הבעלים (${AUTHORIZED_OWNER_EMAIL}) מורשה להוסיף מאמרים.`);
      return;
    }
    if (!loadedDoc) {
      setErrorMessage('יש ליצור או לבחור תחילה קובץ Google Docs.');
      return;
    }
    if (!formState.title.trim() || !formState.abstract.trim()) {
      setErrorMessage('נא למלא לפחות כותרת מאמר ותקציר.');
      return;
    }
    setErrorMessage(null);
    setPendingConfirmArticle({ ...formState });
  };

  const handleConfirmAppendArticle = async () => {
    if (!pendingConfirmArticle || !loadedDoc) return;
    if (!isAuthorizedOwnerEmail(user?.email)) {
      setPendingConfirmArticle(null);
      setErrorMessage(`רק חשבון הבעלים (${AUTHORIZED_OWNER_EMAIL}) מורשה להוסיף מאמרים.`);
      return;
    }
    const seq = authSessionSeqRef.current;
    const token = await getAccessToken();
    if (!isMountedRef.current || seq !== authSessionSeqRef.current) return;
    if (!token) {
      setPendingConfirmArticle(null);
      handleAuthFailure('פג תוקף ההתחברות ל-Google. יש להתחבר מחדש.');
      return;
    }

    setIsBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    const articleToAdd = pendingConfirmArticle;
    setPendingConfirmArticle(null);

    try {
      const updatedDoc = await appendArticleToGoogleDoc(
        token,
        loadedDoc.documentId,
        articleToAdd,
        user?.email
      );
      if (!isMountedRef.current || seq !== authSessionSeqRef.current) return;
      setLoadedDoc(updatedDoc);
      setFormState({ ...EMPTY_ARTICLE_FORM, year: String(new Date().getFullYear()) });
      setStatusMessage(`המאמר "${articleToAdd.title}" נוסף בהצלחה לקובץ ה-Google Docs שלך!`);
      if (updatedDoc.articles.length > 0) {
        setSelectedArticleId(updatedDoc.articles[updatedDoc.articles.length - 1].id);
      }
    } catch (err) {
      if (!isMountedRef.current || seq !== authSessionSeqRef.current) return;
      if (err instanceof WorkspaceAuthError) {
        handleAuthFailure(err.message);
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'הוספת המאמר ל-Google Docs נכשלה.');
      }
    } finally {
      if (isMountedRef.current && seq === authSessionSeqRef.current) {
        setIsBusy(false);
      }
    }
  };

  const combinedArticles: AcademicArticle[] = useMemo(() => {
    const docArticles = loadedDoc?.articles ?? [];
    return [...customArticles, ...docArticles, ...ACADEMIC_ARTICLES];
  }, [customArticles, loadedDoc]);

  const activeArticle =
    combinedArticles.find((a) => a.id === selectedArticleId) || combinedArticles[0];

  return (
    <div id="panel-articles" className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white">
            {isDocsUnlocked
              ? '📚 מאמרים והרצאות — הארכיון האקדמי ו-Google Docs'
              : '📚 מאמרים והרצאות — הארכיון האקדמי'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            {isDocsUnlocked
              ? 'מחקרים עמיתים, ציטוטים מסימפוזיונים וניהול קובץ מאמרים אישי ב-Google Docs'
              : 'מחקרים עמיתים, תצפיות מעבדה וציטוטים מסימפוזיונים'}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 bg-slate-950/70 p-1 rounded-xl border border-slate-800 text-xs font-bold">
          <button
            id="subtab-articles"
            type="button"
            onClick={() => setSubtab('articles')}
            className={`px-3.5 py-2 rounded-lg transition cursor-pointer ${
              subtab === 'articles'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            📄 מחקרים מלאים ({combinedArticles.length})
          </button>
          <button
            id="subtab-lectures"
            type="button"
            onClick={() => setSubtab('lectures')}
            className={`px-3.5 py-2 rounded-lg transition cursor-pointer ${
              subtab === 'lectures'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            🎙️ ציטוטים מהרצאות
          </button>
          {isDocsUnlocked && (
            <button
              id="subtab-google-docs"
              type="button"
              onClick={() => setSubtab('docs')}
              className={`px-3.5 py-2 rounded-lg transition cursor-pointer ${
                subtab === 'docs'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-sky-200 hover:bg-slate-800'
              }`}
            >
              📝 קובץ Google Docs
            </button>
          )}
        </div>
      </div>

      {subtab === 'articles' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Paper Index */}
            <div className="lg:col-span-4 space-y-2.5">
              <div className="text-xs font-semibold text-slate-400 px-1">
                בחרו מאמר לקריאה מלאה ({combinedArticles.length} מחקרים):
              </div>
              {combinedArticles.map((art, index) => {
                const isSelected = art.id === activeArticle.id;
                const isFromDocs = art.id.startsWith('gdoc-');
                const isFromAdmin = art.id.startsWith('custom-');
                return (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => setSelectedArticleId(art.id)}
                    className={`w-full text-right p-3.5 rounded-xl border transition cursor-pointer ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-400/60 shadow-lg'
                        : 'bg-slate-900/75 border-slate-800 hover:border-slate-700 hover:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 mb-1">
                      <span>
                        מאמר {String(index + 1).padStart(2, '0')} · {art.year} · {art.author}
                      </span>
                      {isFromAdmin && (
                        <span className="text-emerald-300 font-semibold">פרסום מנהל</span>
                      )}
                      {isFromDocs && (
                        <span className="text-sky-300 font-semibold">Google Docs</span>
                      )}
                    </div>
                    <div
                      className={`text-sm font-bold leading-snug ${
                        isSelected ? 'text-amber-200' : 'text-slate-100'
                      }`}
                    >
                      {art.title}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Full Academic Reader */}
            <article className="lg:col-span-8 p-5 sm:p-7 rounded-2xl bg-slate-950/75 border border-slate-800/90 space-y-5">
              <header className="border-b border-slate-800 pb-4 space-y-2">
                <div className="text-xs text-amber-300/90 font-medium">
                  {activeArticle.journal} · שנת פרסום {activeArticle.year} · DOI:{' '}
                  <span className="font-mono-tech">{activeArticle.doi}</span>
                </div>
                <h3 className="font-editorial text-xl sm:text-2xl font-bold text-white leading-snug">
                  {activeArticle.title}
                </h3>
                <div className="text-xs text-slate-400">
                  מאת <strong className="text-slate-200">{activeArticle.author}</strong> ·{' '}
                  {activeArticle.institution}
                </div>
              </header>

              <div className="space-y-4 text-sm text-slate-200 leading-relaxed">
                <section>
                  <h4 className="text-xs font-bold text-amber-300 mb-1.5">תקציר (Abstract)</h4>
                  <p className="text-slate-300">{activeArticle.abstract}</p>
                </section>

                <section className="pt-3 border-t border-slate-800/70">
                  <h4 className="text-xs font-bold text-cyan-300 mb-1.5">
                    מתודולוגיה ומערך הניסוי (Methodology)
                  </h4>
                  <p className="text-slate-300">{activeArticle.methodology}</p>
                </section>

                <section className="pt-3 border-t border-slate-800/70">
                  <h4 className="text-xs font-bold text-indigo-300 mb-1.5">
                    ממצאים עיקריים (Findings)
                  </h4>
                  <p className="text-slate-300">{activeArticle.findings}</p>
                </section>

                <section className="pt-3 border-t border-slate-800/70">
                  <h4 className="text-xs font-bold text-emerald-300 mb-1.5">
                    מסקנות והמלצות (Conclusions)
                  </h4>
                  <p className="text-slate-300">{activeArticle.conclusions}</p>
                </section>
              </div>
            </article>
          </div>
        </div>
      )}

      {subtab === 'lectures' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {LECTURE_QUOTES.map((q) => (
            <blockquote
              key={q.id}
              className="p-5 rounded-2xl bg-slate-900/85 border border-slate-800 flex flex-col justify-between gap-4"
            >
              <p className="font-editorial text-base sm:text-lg text-indigo-100 leading-relaxed">
                {q.quote}
              </p>
              <footer className="pt-3 border-t border-slate-800/80 text-xs text-slate-400 space-y-1">
                <div>
                  <strong className="text-amber-300">{q.speaker}</strong> · {q.role}
                </div>
                <div>
                  {q.place} · {q.year}
                </div>
              </footer>
            </blockquote>
          ))}
        </div>
      )}

      {isDocsUnlocked && subtab === 'docs' && (
        <div id="panel-google-docs" className="space-y-5">
          {errorMessage && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 leading-relaxed"
            >
              {errorMessage}
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200 leading-relaxed"
            >
              {statusMessage}
            </div>
          )}

          {needsAuth ? (
            <div className="p-6 rounded-2xl bg-slate-950/80 border border-sky-500/30 flex flex-col items-center text-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center text-2xl">
                🔒
              </div>
              <div className="max-w-lg space-y-1.5">
                <h3 className="text-lg font-bold text-white">
                  גישת בעלים ל-Google Docs (יצירה והוספת מאמרים)
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  התחברו באמצעות חשבון הבעלים{' '}
                  <strong dir="ltr" className="text-sky-300 font-mono-tech">
                    {AUTHORIZED_OWNER_EMAIL}
                  </strong>{' '}
                  כדי ליצור את קובץ המאמרים ב-Google Docs ולהוסיף אליו מאמרים חדשים. חשבונות אחרים
                  יכולים לקרוא את הארכיון בלבד.
                </p>
              </div>
              <GoogleSignInButton
                onClick={handleGoogleLogin}
                disabled={isLoggingIn}
                label={isLoggingIn ? 'Signing in...' : 'Sign in with Google'}
              />
            </div>
          ) : !isOwner ? (
            <div
              id="owner-access-denied"
              className="p-6 rounded-2xl bg-rose-950/35 border border-rose-500/40 flex flex-col items-center text-center gap-4"
            >
              <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-400/40 flex items-center justify-center text-2xl">
                ⛔
              </div>
              <div className="max-w-lg space-y-1.5">
                <h3 className="text-lg font-bold text-white">
                  אין הרשאת הוספת מאמרים לחשבון זה
                </h3>
                <p className="text-xs sm:text-sm text-rose-200/90 leading-relaxed">
                  רק חשבון הבעלים{' '}
                  <strong dir="ltr" className="text-white font-mono-tech">
                    {AUTHORIZED_OWNER_EMAIL}
                  </strong>{' '}
                  מורשה ליצור מסמכי Google Docs או להוסיף מאמרים. החשבון המחובר כעת (
                  <span dir="ltr" className="font-mono-tech text-rose-100">
                    {user?.email || 'לא ידוע'}
                  </span>
                  ) מוגבל לקריאת מאמרים בלבד.
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition cursor-pointer"
              >
                התנתק והחלף לחשבון הבעלים
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Connected Owner Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-900/90 border border-emerald-500/30 text-xs">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  <span className="text-slate-300">
                    מאומת כבעלים:{' '}
                    <strong className="text-white">{user?.displayName || user?.email}</strong>
                    {user?.email ? (
                      <span dir="ltr" className="text-emerald-300 font-mono-tech mr-1">
                        ({user.email})
                      </span>
                    ) : null}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-600/30 text-slate-300 hover:text-rose-200 transition cursor-pointer"
                >
                  התנתק מ-Google
                </button>
              </div>

              {/* Active Doc Banner */}
              {loadedDoc && !showDocPicker && (
                <div className="p-4 rounded-2xl bg-sky-950/30 border border-sky-500/35 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] text-sky-300 font-semibold">
                      קובץ Google Docs מחובר
                    </div>
                    <h3 className="text-base font-bold text-white mt-0.5">{loadedDoc.title}</h3>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {loadedDoc.articles.length} מאמרים נקראו מהקובץ ומוצגים גם בלשונית &quot;מחקרים מלאים&quot;
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <a
                      href={`https://docs.google.com/document/d/${loadedDoc.documentId}/edit`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold transition"
                    >
                      פתח ב-Google Docs ↗
                    </a>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleRefreshDoc}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold transition cursor-pointer disabled:opacity-60"
                    >
                      🔄 רענן מהדוקס
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowDocPicker(true)}
                      className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 transition cursor-pointer"
                    >
                      החלף / צור קובץ
                    </button>
                  </div>
                </div>
              )}

              {/* Create or Pick a Google Doc */}
              {(!loadedDoc || showDocPicker) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="p-5 rounded-2xl bg-slate-950/80 border border-sky-500/30 space-y-3.5">
                    <h3 className="text-sm font-bold text-white">
                      ✨ צור קובץ מאמרים חדש ב-Google Docs
                    </h3>
                    <div className="space-y-1.5">
                      <label htmlFor="gdoc-new-title" className="block text-xs text-slate-400">
                        שם המסמך החדש ב-Google Docs:
                      </label>
                      <input
                        id="gdoc-new-title"
                        type="text"
                        value={newDocTitle}
                        onChange={(e) => setNewDocTitle(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-400"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={seedStarterArticles}
                        onChange={(e) => setSeedStarterArticles(e.target.checked)}
                        className="accent-sky-400"
                      />
                      כלול 2 מאמרי פתיחה לדוגמה מתוך ארכיון המעבדה
                    </label>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        id="btn-create-gdoc"
                        type="button"
                        disabled={isBusy}
                        onClick={handleCreateDoc}
                        className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold transition cursor-pointer disabled:opacity-60"
                      >
                        {isBusy ? 'יוצר מסמך...' : '✨ צור קובץ בדוקס עכשיו'}
                      </button>
                      {loadedDoc && (
                        <button
                          type="button"
                          onClick={() => setShowDocPicker(false)}
                          className="px-3 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs transition cursor-pointer"
                        >
                          חזור למסמך הפעיל
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-white">
                        📂 או בחרו קובץ Google Docs קיים ({driveDocs.length})
                      </h3>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          const t = await getAccessToken();
                          if (t) await loadWorkspaceData(t, loadedDoc?.documentId);
                        }}
                        className="text-[11px] text-sky-300 hover:text-sky-200 cursor-pointer"
                      >
                        רענן רשימה
                      </button>
                    </div>
                    <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                      {driveDocs.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          לא נמצאו מסמכי Google Docs ב-Drive או שהרשימה עדיין נטענת.
                        </p>
                      ) : (
                        driveDocs.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSelectExistingDoc(d.id)}
                            className="w-full text-right px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-200 flex items-center justify-between gap-2 transition cursor-pointer"
                          >
                            <span className="truncate font-medium">📄 {d.name}</span>
                            <span className="text-[10px] text-sky-300 shrink-0">חבר</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Add Article Form (shown when a doc is connected) */}
              {loadedDoc && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <form
                    onSubmit={handleRequestAppendArticle}
                    className="lg:col-span-7 p-5 rounded-2xl bg-slate-950/85 border border-slate-800 space-y-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-amber-300">
                        ➕ הוסף מאמר חדש לקובץ &quot;{loadedDoc.title}&quot;
                      </h3>
                      <button
                        type="button"
                        onClick={() => setFormState(SAMPLE_NEW_ARTICLE)}
                        className="text-[11px] px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-200 transition cursor-pointer"
                      >
                        ✨ מלא מאמר לדוגמה
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="sm:col-span-2">
                        <label htmlFor="art-title" className="block text-slate-400 mb-1">
                          כותרת המאמר *
                        </label>
                        <input
                          id="art-title"
                          type="text"
                          required
                          value={formState.title}
                          onChange={(e) => setFormState((s) => ({ ...s, title: e.target.value }))}
                          placeholder="למשל: אפקט המגנטיות הקולקטיבית בקרב חוליקי זהב"
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>

                      <div>
                        <label htmlFor="art-author" className="block text-slate-400 mb-1">
                          מחבר/ת
                        </label>
                        <input
                          id="art-author"
                          type="text"
                          value={formState.author}
                          onChange={(e) => setFormState((s) => ({ ...s, author: e.target.value }))}
                          placeholder="ד״ר ..."
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>

                      <div>
                        <label htmlFor="art-year" className="block text-slate-400 mb-1">
                          שנת פרסום
                        </label>
                        <input
                          id="art-year"
                          type="text"
                          value={formState.year}
                          onChange={(e) => setFormState((s) => ({ ...s, year: e.target.value }))}
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label htmlFor="art-abstract" className="block text-slate-400 mb-1">
                          תקציר (Abstract) *
                        </label>
                        <textarea
                          id="art-abstract"
                          rows={2}
                          required
                          value={formState.abstract}
                          onChange={(e) =>
                            setFormState((s) => ({ ...s, abstract: e.target.value }))
                          }
                          placeholder="סיכום המחקר..."
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label htmlFor="art-methodology" className="block text-slate-400 mb-1">
                          מתודולוגיה (אופציונלי)
                        </label>
                        <textarea
                          id="art-methodology"
                          rows={2}
                          value={formState.methodology}
                          onChange={(e) =>
                            setFormState((s) => ({ ...s, methodology: e.target.value }))
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>

                      <div>
                        <label htmlFor="art-findings" className="block text-slate-400 mb-1">
                          ממצאים (אופציונלי)
                        </label>
                        <textarea
                          id="art-findings"
                          rows={2}
                          value={formState.findings}
                          onChange={(e) =>
                            setFormState((s) => ({ ...s, findings: e.target.value }))
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>

                      <div>
                        <label htmlFor="art-conclusions" className="block text-slate-400 mb-1">
                          מסקנות (אופציונלי)
                        </label>
                        <textarea
                          id="art-conclusions"
                          rows={2}
                          value={formState.conclusions}
                          onChange={(e) =>
                            setFormState((s) => ({ ...s, conclusions: e.target.value }))
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    </div>

                    <button
                      id="btn-submit-gdoc-article"
                      type="submit"
                      disabled={isBusy}
                      className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition cursor-pointer disabled:opacity-60"
                    >
                      📝 הוסף מאמר ל-Google Docs
                    </button>
                  </form>

                  {/* Live Articles Synced in Doc */}
                  <div className="lg:col-span-5 p-5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3">
                    <h3 className="text-sm font-bold text-white">
                      📚 מאמרים שנמצאים כעת בקובץ ({loadedDoc.articles.length})
                    </h3>
                    <div className="max-h-96 overflow-y-auto space-y-2.5 pr-1">
                      {loadedDoc.articles.length === 0 ? (
                        <p className="text-xs text-slate-400 leading-relaxed">
                          המסמך כרגע ריק ממאמרים. הוסיפו מאמר באמצעות הטופס משמאל או כתבו ישירות בתוך
                          Google Docs ולחצו על &quot;רענן מהדוקס&quot;.
                        </p>
                      ) : (
                        loadedDoc.articles.map((art) => (
                          <div
                            key={art.id}
                            className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1 text-xs"
                          >
                            <div className="font-bold text-amber-200">{art.title}</div>
                            <div className="text-[11px] text-slate-400">
                              {art.author} · {art.year}
                            </div>
                            <p className="text-slate-300 line-clamp-2 leading-relaxed">
                              {art.abstract}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mandatory Explicit User Confirmation Modal before mutating Google Docs */}
      {pendingConfirmArticle && loadedDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gdoc-confirm-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setPendingConfirmArticle(null);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-amber-400/40 p-5 shadow-2xl space-y-4">
            <h3 id="gdoc-confirm-title" className="text-base font-extrabold text-white">
              אישור עדכון קובץ Google Docs
            </h3>
            <div className="text-xs text-slate-300 space-y-2 leading-relaxed">
              <p>
                פעולה זו תוסיף טקסט חדש לסוף הקובץ{' '}
                <strong className="text-sky-300">&quot;{loadedDoc.title}&quot;</strong> ב-Google
                Docs שלך:
              </p>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                <div className="text-amber-300 font-bold">{pendingConfirmArticle.title}</div>
                <div className="text-slate-400 line-clamp-2">{pendingConfirmArticle.abstract}</div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingConfirmArticle(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
              >
                ביטול
              </button>
              <button
                id="btn-confirm-append-gdoc"
                type="button"
                onClick={handleConfirmAppendArticle}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition cursor-pointer"
              >
                אשר והוסף למסמך
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
