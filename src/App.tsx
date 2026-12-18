import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminAuthModal } from './components/AdminAuthModal';
import { AdminDashboardPanel } from './components/AdminDashboardPanel';
import { AiChatPanel } from './components/AiChatPanel';
import { ArticlesPanel, type ArticlesSubtab } from './components/ArticlesPanel';
import { AuthGateScreen } from './components/AuthGateScreen';
import { ClickodePanel } from './components/ClickodePanel';
import { GamesPanel } from './components/GamesPanel';
import { Header } from './components/Header';
import { HistoryPanel } from './components/HistoryPanel';
import { HolikChestModal } from './components/HolikChestModal';
import { HolikShopModal } from './components/HolikShopModal';
import { LaughingPenguinOverlay } from './components/LaughingPenguinOverlay';
import { MicroscopePanel } from './components/MicroscopePanel';
import { type PresetId, PresetsPanel } from './components/PresetsPanel';
import { SandboxPanel } from './components/SandboxPanel';
import { StageCanvas } from './components/StageCanvas';
import { DEFAULT_PROGRAM } from './data/clickodeCatalog';
import { getHolikById, STARTER_HOLIKS } from './data/holikCatalog';
import type {
  ClickodeBlock,
  CustomArticleRecord,
  HolikGameId,
  HolikParticle,
  SiteAnnouncement,
  SiteUser,
  TabId,
  ToolId,
} from './types/holik';
import { getMuted, initAudio, playTone, setMuted } from './utils/audio';
import { aggregateGameBuffs, computeStageKlonkReward } from './utils/holikEconomy';
import {
  decodeBase64Utf8,
  evaluateIfCondition,
  generateHolikIdentity,
  sanitizeClickodeProgram,
} from './utils/holikIdentity';
import { applyOptimisticKlonkReward, reconcileUserFromServer } from './utils/klonksSync';

const MAX_PARTICLES = 450;
const FULLSCREEN_TABS: TabId[] = ['articles', 'microscope', 'history', 'games', 'ai', 'admin'];

const TOOL_SHORTCUTS: Record<string, ToolId> = {
  '1': 'spawn',
  '2': 'attract',
  '3': 'repel',
  '4': 'vortex',
  Digit1: 'spawn',
  Digit2: 'attract',
  Digit3: 'repel',
  Digit4: 'vortex',
  Numpad1: 'spawn',
  Numpad2: 'attract',
  Numpad3: 'repel',
  Numpad4: 'vortex',
};

const AUTH_SESSION_STORAGE_KEY = 'holik_auth_session_v2';

interface StoredAuthSession {
  user: SiteUser;
  userToken: string;
  userSeal: string | null;
}

function loadStoredAuthSession(): StoredAuthSession | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuthSession> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.userToken !== 'string' ||
      !parsed.userToken ||
      !parsed.user ||
      typeof parsed.user.id !== 'string' ||
      typeof parsed.user.username !== 'string'
    ) {
      return null;
    }
    const safeUser: SiteUser = {
      id: parsed.user.id,
      username: parsed.user.username,
      createdAt: typeof parsed.user.createdAt === 'string' ? parsed.user.createdAt : new Date().toISOString(),
      klonks: Math.max(0, Number(parsed.user.klonks) || 0),
      unlockedHolikIds: Array.isArray(parsed.user.unlockedHolikIds) && parsed.user.unlockedHolikIds.length > 0
        ? parsed.user.unlockedHolikIds
        : [STARTER_HOLIKS[0].id],
      activeHolikId:
        typeof parsed.user.activeHolikId === 'string' && parsed.user.activeHolikId
          ? parsed.user.activeHolikId
          : STARTER_HOLIKS[0].id,
      totalLogins: Math.max(1, Number(parsed.user.totalLogins) || 1),
      lastLoginAt: typeof parsed.user.lastLoginAt === 'string' ? parsed.user.lastLoginAt : null,
    };
    return {
      user: safeUser,
      userToken: parsed.userToken,
      userSeal: typeof parsed.userSeal === 'string' && parsed.userSeal ? parsed.userSeal : null,
    };
  } catch {
    return null;
  }
}

function saveStoredAuthSession(session: StoredAuthSession | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!session) {
      window.localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota or private browsing write failures
  }
}

export default function App() {
  const initialSessionRef = useRef<StoredAuthSession | null | undefined>(undefined);
  if (initialSessionRef.current === undefined) {
    initialSessionRef.current = loadStoredAuthSession();
  }
  const [currentUser, setCurrentUser] = useState<SiteUser | null>(
    () => initialSessionRef.current?.user ?? null
  );
  const [userToken, setUserToken] = useState<string | null>(
    () => initialSessionRef.current?.userToken ?? null
  );
  const [userSeal, setUserSeal] = useState<string | null>(
    () => initialSessionRef.current?.userSeal ?? null
  );
  const authEpochRef = useRef(0);
  const userTokenRef = useRef<string | null>(userToken);
  const userSealRef = useRef<string | null>(userSeal);
  const currentUserRef = useRef<SiteUser | null>(currentUser);
  const userMutationSeqRef = useRef(0);
  const userMutationQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [lastAuthUsername, setLastAuthUsername] = useState<string>(
    () => initialSessionRef.current?.user.username ?? ''
  );

  useEffect(() => {
    userTokenRef.current = userToken;
  }, [userToken]);

  useEffect(() => {
    userSealRef.current = userSeal;
  }, [userSeal]);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const [activeTab, setActiveTab] = useState<TabId>('sandbox');
  const [tool, setTool] = useState<ToolId>('spawn');
  const [gravity, setGravity] = useState(0.12);
  const [size, setSize] = useState(6);
  const [bounce, setBounce] = useState(0.78);
  const [trailLevel, setTrailLevel] = useState(3);
  const [creaturesMode, setCreaturesMode] = useState(true);
  const [isMuted, setIsMuted] = useState(getMuted());

  const [particleCount, setParticleCount] = useState(0);
  const [fps, setFps] = useState(60);
  const [particleSnapshot, setParticleSnapshot] = useState<HolikParticle[]>([]);
  const [selectedHolikId, setSelectedHolikId] = useState<number | null>(null);

  const [isChestOpen, setIsChestOpen] = useState(false);
  const [isShopOpen, setIsShopOpen] = useState(false);

  const [program, setProgram] = useState<ClickodeBlock[]>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const shared = params.get('script');
      if (shared) {
        const json = decodeBase64Utf8(shared);
        if (json) {
          const parsed = sanitizeClickodeProgram(JSON.parse(json));
          if (parsed) return parsed;
        }
      }
    } catch {
      // Ignore invalid shared query params
    }
    return DEFAULT_PROGRAM.map((b) => ({ ...b }));
  });
  const [isRunningProgram, setIsRunningProgram] = useState(false);
  const [activeCmdIndex, setActiveCmdIndex] = useState(-1);

  // Public content managed via Official Admin Console
  const [customArticles, setCustomArticles] = useState<CustomArticleRecord[]>([]);
  const [publicAnnouncement, setPublicAnnouncement] = useState<SiteAnnouncement | null>(null);

  // Two-step Admin auth & Official Console state
  const [isDocsUnlocked, setIsDocsUnlocked] = useState(false);
  const [articlesSubtab, setArticlesSubtab] = useState<ArticlesSubtab>('articles');
  const [isAdminAuthOpen, setIsAdminAuthOpen] = useState(false);
  const [pendingStep1Token, setPendingStep1Token] = useState('');
  const [isAdminLoggingIn, setIsAdminLoggingIn] = useState(false);
  const [adminAuthError, setAdminAuthError] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);
  const [showLaughingPenguin, setShowLaughingPenguin] = useState(false);

  const activeHolik = getHolikById(currentUser?.activeHolikId ?? STARTER_HOLIKS[0].id);

  const particlesRef = useRef<HolikParticle[]>([]);
  const nextHolikIdRef = useRef(1);
  const stageSizeRef = useRef({ width: 760, height: 520 });
  const energyPulseUntilRef = useRef(0);
  const programTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const penguinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isRunningRef = useRef(false);

  const stateRef = useRef({
    activeHolik,
    gravity,
    size,
    creaturesMode,
    program,
  });

  useEffect(() => {
    stateRef.current = { activeHolik, gravity, size, creaturesMode, program };
  }, [activeHolik, gravity, size, creaturesMode, program]);

  // Re-skin live sandbox particles whenever equipped Holik changes
  useEffect(() => {
    particlesRef.current.forEach((p) => {
      p.holikDefId = activeHolik.id;
      p.color = activeHolik.baseColor;
    });
  }, [activeHolik]);

  const fetchPublicContent = useCallback(async () => {
    try {
      const res = await fetch('/api/public-content');
      if (!res.ok) return;
      const data = (await res.json()) as {
        customArticles?: CustomArticleRecord[];
        announcement?: SiteAnnouncement | null;
      };
      if (Array.isArray(data.customArticles)) {
        setCustomArticles(data.customArticles);
      }
      setPublicAnnouncement(data.announcement ?? null);
    } catch {
      // Non-critical public content refresh
    }
  }, []);

  useEffect(() => {
    void fetchPublicContent();
  }, [fetchPublicContent]);

  // Persist authenticated session cleanly in localStorage so reloads or tab restores never drop user
  useEffect(() => {
    if (currentUser && userToken) {
      saveStoredAuthSession({ user: currentUser, userToken, userSeal });
    } else {
      saveStoredAuthSession(null);
    }
  }, [currentUser, userToken, userSeal]);

  const invalidateLocalAuthSession = useCallback((notice: string) => {
    const prevName = currentUserRef.current?.username;
    if (prevName) setLastAuthUsername(prevName);
    authEpochRef.current += 1;
    userMutationSeqRef.current += 1;
    saveStoredAuthSession(null);
    currentUserRef.current = null;
    userTokenRef.current = null;
    userSealRef.current = null;
    setCurrentUser(null);
    setUserToken(null);
    setUserSeal(null);
    setIsChestOpen(false);
    setIsShopOpen(false);
    setAuthNotice(notice);
  }, []);

  // Session heartbeat for online presence & duration tracking (never logs user out on transient network/5xx drops)
  useEffect(() => {
    if (!userToken) return;
    const epoch = authEpochRef.current;

    const sendHeartbeat = () => {
      const activeToken = userTokenRef.current || userToken;
      if (!activeToken) return;
      const seqAtStart = userMutationSeqRef.current;
      const sealAtStart = userSealRef.current;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeToken}`,
      };
      if (sealAtStart) {
        headers['X-Holik-User-Seal'] = sealAtStart;
      }
      void fetch('/api/auth/heartbeat', {
        method: 'POST',
        headers,
        body: JSON.stringify(sealAtStart ? { userSeal: sealAtStart } : {}),
      })
        .then(async (res) => {
          if (authEpochRef.current !== epoch) return;
          const data = (await res.json().catch(() => null)) as {
            ok?: boolean;
            reason?: string;
            user?: SiteUser;
            userSeal?: string;
          } | null;
          if (res.status === 401 && (data?.reason === 'USER_DELETED' || data?.reason === 'INVALID_TOKEN')) {
            invalidateLocalAuthSession(
              data.reason === 'USER_DELETED'
                ? 'החשבון הוסר או אופס במעבדה. התחברו מחדש או צרו חשבון חדש.'
                : 'תוקף החיבור פג או שהשרת הופעל מחדש. התחברו מחדש כדי להמשיך.'
            );
            return;
          }
          if (res.ok && data?.ok && data.user) {
            if (userMutationSeqRef.current !== seqAtStart) {
              return;
            }
            const merged = reconcileUserFromServer(currentUserRef.current, data.user, {
              seqAtStart,
              currentSeq: userMutationSeqRef.current,
              allowLowerKlonks: false,
            });
            if (merged) {
              currentUserRef.current = merged;
              setCurrentUser(merged);
            }
            if (
              typeof data.userSeal === 'string' &&
              data.userSeal &&
              (!currentUserRef.current || data.user.klonks >= currentUserRef.current.klonks)
            ) {
              userSealRef.current = data.userSeal;
              setUserSeal(data.userSeal);
            }
          }
        })
        .catch(() => {
          // Ignore transient network drops — keep user logged in
        });
    };

    sendHeartbeat();
    const heartbeat = setInterval(sendHeartbeat, 20000);
    return () => {
      clearInterval(heartbeat);
    };
  }, [invalidateLocalAuthSession, userToken]);

  const handleLogout = useCallback(() => {
    const activeToken = userTokenRef.current || userToken;
    const prevName = currentUserRef.current?.username;
    if (prevName) setLastAuthUsername(prevName);
    authEpochRef.current += 1;
    userMutationSeqRef.current += 1;
    if (activeToken) {
      void fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeToken}` },
      }).catch(() => {});
    }
    saveStoredAuthSession(null);
    currentUserRef.current = null;
    userTokenRef.current = null;
    userSealRef.current = null;
    setAuthNotice(null);
    setCurrentUser(null);
    setUserToken(null);
    setUserSeal(null);
    setIsChestOpen(false);
    setIsShopOpen(false);
    setAdminToken(null);
    setIsAdminUnlocked(false);
    setIsDocsUnlocked(false);
    setActiveTab('sandbox');
  }, [userToken]);

  const handleEarnStageKlonks = useCallback(
    (gameId: HolikGameId, clearedLevel: number) => {
      const activeToken = userTokenRef.current || userToken;
      if (!activeToken || !currentUserRef.current) return;
      const epoch = authEpochRef.current;
      const equipped = getHolikById(currentUserRef.current.activeHolikId);
      const buffs = aggregateGameBuffs(equipped, gameId);
      const expectedEarned = computeStageKlonkReward(clearedLevel, buffs.klonkBonusPct);

      // Apply immediate optimistic Klonks update so UI never lags or stalls
      userMutationSeqRef.current += 1;
      const mySeq = userMutationSeqRef.current;
      const optimisticUser = applyOptimisticKlonkReward(currentUserRef.current, expectedEarned);
      currentUserRef.current = optimisticUser;
      setCurrentUser(optimisticUser);
      saveStoredAuthSession({
        user: optimisticUser,
        userToken: activeToken,
        userSeal: userSealRef.current,
      });

      const task = userMutationQueueRef.current.then(async () => {
        if (authEpochRef.current !== epoch) return;
        try {
          const currentSeal = userSealRef.current;
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeToken}`,
          };
          if (currentSeal) {
            headers['X-Holik-User-Seal'] = currentSeal;
          }
          const res = await fetch('/api/user/reward', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              gameId,
              clearedLevel,
              klonkBonusPct: buffs.klonkBonusPct,
              ...(currentSeal ? { userSeal: currentSeal } : {}),
            }),
          });
          if (authEpochRef.current !== epoch) return;
          if (res.status === 401) {
            const errData = (await res.json().catch(() => null)) as { reason?: string } | null;
            if (errData?.reason === 'INVALID_TOKEN' || errData?.reason === 'USER_DELETED') {
              invalidateLocalAuthSession('תוקף החיבור פג או שהשרת אותחל. התחברו מחדש כדי לשמור קלונקים.');
            }
            return;
          }
          if (!res.ok) return;
          const data = (await res.json()) as { ok?: boolean; user?: SiteUser; userSeal?: string };
          if (data.ok && data.user) {
            if (typeof data.userSeal === 'string' && data.userSeal) {
              userSealRef.current = data.userSeal;
              setUserSeal(data.userSeal);
            }
            if (userMutationSeqRef.current === mySeq) {
              const reconciled = reconcileUserFromServer(currentUserRef.current, data.user, {
                seqAtStart: mySeq,
                currentSeq: userMutationSeqRef.current,
                allowLowerKlonks: false,
              });
              if (reconciled) {
                currentUserRef.current = reconciled;
                setCurrentUser(reconciled);
              }
            }
          }
        } catch {
          // Keep optimistic local balance on transient network drops
        }
      });
      userMutationQueueRef.current = task.catch(() => {});
    },
    [invalidateLocalAuthSession, userToken]
  );

  const handleBuyHolik = useCallback(
    async (holikId: string): Promise<{ ok: boolean; message?: string }> => {
      const activeToken = userTokenRef.current || userToken;
      if (!activeToken) {
        invalidateLocalAuthSession('נדרשת התחברות כדי לבצע רכישה בחנות.');
        return { ok: false, message: 'נדרשת התחברות.' };
      }
      const epoch = authEpochRef.current;
      userMutationSeqRef.current += 1;
      const mySeq = userMutationSeqRef.current;

      const run = userMutationQueueRef.current.then(async (): Promise<{ ok: boolean; message?: string }> => {
        try {
          const currentSeal = userSealRef.current;
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeToken}`,
          };
          if (currentSeal) headers['X-Holik-User-Seal'] = currentSeal;
          const res = await fetch('/api/user/buy-holik', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              holikId,
              ...(currentSeal ? { userSeal: currentSeal } : {}),
            }),
          });
          const data = (await res.json().catch(() => null)) as {
            ok?: boolean;
            reason?: string;
            user?: SiteUser;
            userSeal?: string;
            message?: string;
          } | null;
          if (res.status === 401 && authEpochRef.current === epoch) {
            invalidateLocalAuthSession('תוקף ההתחברות פג או שהשרת הופעל מחדש. התחברו מחדש ונסו לרכוש שוב.');
            return { ok: false, message: data?.message || 'נדרשת התחברות מחדש.' };
          }
          if (res.ok && data?.ok && data.user && authEpochRef.current === epoch) {
            const nextSeal = typeof data.userSeal === 'string' && data.userSeal ? data.userSeal : userSealRef.current;
            if (nextSeal) {
              userSealRef.current = nextSeal;
              setUserSeal(nextSeal);
            }
            const nextUser =
              reconcileUserFromServer(currentUserRef.current, data.user, {
                seqAtStart: mySeq,
                currentSeq: userMutationSeqRef.current,
                allowLowerKlonks: true,
              }) ?? data.user;
            currentUserRef.current = nextUser;
            setCurrentUser(nextUser);
            saveStoredAuthSession({
              user: nextUser,
              userToken: activeToken,
              userSeal: nextSeal ?? null,
            });
            return { ok: true };
          }
          return { ok: false, message: data?.message || 'הרכישה נכשלה.' };
        } catch {
          return { ok: false, message: 'תקלת תקשורת עם השרת.' };
        }
      });
      userMutationQueueRef.current = run.catch(() => {});
      return run;
    },
    [invalidateLocalAuthSession, userToken]
  );

  const handleEquipHolik = useCallback(
    async (holikId: string) => {
      const activeToken = userTokenRef.current || userToken;
      if (!activeToken) return;
      const epoch = authEpochRef.current;
      userMutationSeqRef.current += 1;
      const mySeq = userMutationSeqRef.current;
      if (currentUserRef.current && currentUserRef.current.unlockedHolikIds.includes(holikId)) {
        const nextUser = { ...currentUserRef.current, activeHolikId: holikId };
        currentUserRef.current = nextUser;
        setCurrentUser(nextUser);
      }

      const task = userMutationQueueRef.current.then(async () => {
        try {
          const currentSeal = userSealRef.current;
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeToken}`,
          };
          if (currentSeal) headers['X-Holik-User-Seal'] = currentSeal;
          const res = await fetch('/api/user/equip-holik', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              holikId,
              ...(currentSeal ? { userSeal: currentSeal } : {}),
            }),
          });
          if (res.status === 401 && authEpochRef.current === epoch) {
            const errData = (await res.json().catch(() => null)) as { reason?: string } | null;
            if (errData?.reason === 'INVALID_TOKEN' || errData?.reason === 'USER_DELETED') {
              invalidateLocalAuthSession('תוקף ההתחברות פג. התחברו מחדש כדי לשמור בחירת חוליק.');
            }
            return;
          }
          const data = (await res.json().catch(() => null)) as {
            ok?: boolean;
            user?: SiteUser;
            userSeal?: string;
          } | null;
          if (res.ok && data?.ok && data.user && authEpochRef.current === epoch) {
            if (typeof data.userSeal === 'string' && data.userSeal) {
              userSealRef.current = data.userSeal;
              setUserSeal(data.userSeal);
            }
            if (userMutationSeqRef.current === mySeq) {
              const reconciled = reconcileUserFromServer(currentUserRef.current, data.user, {
                seqAtStart: mySeq,
                currentSeq: userMutationSeqRef.current,
                allowLowerKlonks: false,
              });
              if (reconciled) {
                currentUserRef.current = reconciled;
                setCurrentUser(reconciled);
              }
            }
            playTone(660, 0.08, 'triangle', 0.06);
          }
        } catch {
          // Ignore transient network errors
        }
      });
      userMutationQueueRef.current = task.catch(() => {});
    },
    [invalidateLocalAuthSession, userToken]
  );

  const syncParticleSnapshot = useCallback(() => {
    const list = particlesRef.current;
    setParticleCount(list.length);
    setParticleSnapshot([...list]);
    setSelectedHolikId((prev) => {
      if (list.length === 0) return null;
      if (prev !== null && list.some((p) => p.id === prev)) return prev;
      return list[0].id;
    });
  }, []);

  const createParticle = useCallback(
    (
      x: number,
      y: number,
      vx?: number,
      vy?: number,
      radiusOverride?: number
    ) => {
      const list = particlesRef.current;
      if (list.length >= MAX_PARTICLES) {
        list.shift();
      }
      const def = stateRef.current.activeHolik;
      const baseSize = stateRef.current.size;
      const r = radiusOverride ?? Math.max(2, baseSize + (Math.random() * 3 - 1.5));
      const id = nextHolikIdRef.current++;
      const identity = generateHolikIdentity(id);

      list.push({
        id,
        x,
        y,
        vx: vx !== undefined ? vx : (Math.random() - 0.5) * 6,
        vy: vy !== undefined ? vy : (Math.random() - 0.5) * 6 - 1.5,
        r,
        color: def.baseColor,
        holikDefId: def.id,
        bornAt: Date.now(),
        blinkTimer: Math.random() * 200,
        speciesId: identity.speciesId,
        subspeciesName: identity.subspeciesName,
        subspeciesLatin: identity.subspeciesLatin,
        scientificName: identity.scientificName,
        ageDays: identity.ageDays,
        holikCode: identity.holikCode,
      });
    },
    []
  );

  const spawnBurst = useCallback(
    (
      cx?: number,
      cy?: number,
      count = 45,
      speed = 8,
      silent = false
    ) => {
      const { width, height } = stageSizeRef.current;
      const x = cx ?? width / 2;
      const y = cy ?? height / 2;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
        const mag = (0.35 + Math.random() * 0.85) * speed;
        createParticle(x, y, Math.cos(angle) * mag, Math.sin(angle) * mag);
      }
      if (!silent) {
        playTone(520 + Math.random() * 180, 0.14, 'triangle', 0.08);
      }
    },
    [createParticle]
  );

  // Seed stage when logged-in lab mounts
  useEffect(() => {
    if (!currentUser) return;
    if (particlesRef.current.length === 0) {
      const { width, height } = stageSizeRef.current;
      spawnBurst(width / 2, height / 2, 65, 7.5, true);
      syncParticleSnapshot();
    }
  }, [currentUser, spawnBurst, syncParticleSnapshot]);

  // Keyboard shortcuts 1-4 for tools
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!currentUser || isAdminAuthOpen || isChestOpen || isShopOpen || activeTab === 'games') {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement ? document.activeElement.tagName : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const nextTool = TOOL_SHORTCUTS[e.key] || TOOL_SHORTCUTS[e.code];
      if (nextTool) {
        e.preventDefault();
        setTool(nextTool);
        playTone(540, 0.05, 'sine', 0.04);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentUser, isAdminAuthOpen, isChestOpen, isShopOpen, activeTab]);

  // Escape closes admin authentication dialog
  useEffect(() => {
    if (!isAdminAuthOpen || showLaughingPenguin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isAdminLoggingIn) {
        setIsAdminAuthOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAdminAuthOpen, isAdminLoggingIn, showLaughingPenguin]);

  const handleChangeSize = useCallback((nextSize: number) => {
    setSize(nextSize);
    stateRef.current.size = nextSize;
    particlesRef.current.forEach((p) => {
      p.r = Math.max(2, nextSize + (Math.random() * 2 - 1));
    });
  }, []);

  const handleRain = useCallback(
    (count = 45) => {
      const { width } = stageSizeRef.current;
      for (let i = 0; i < count; i++) {
        createParticle(
          Math.random() * width,
          15 + Math.random() * 25,
          (Math.random() - 0.5) * 2,
          Math.random() * 3
        );
      }
      playTone(680, 0.1, 'sine', 0.06);
      syncParticleSnapshot();
    },
    [createParticle, syncParticleSnapshot]
  );

  const handleClear = useCallback(() => {
    particlesRef.current = [];
    syncParticleSnapshot();
    playTone(240, 0.1, 'sawtooth', 0.04);
  }, [syncParticleSnapshot]);

  const handleApplyPreset = useCallback(
    (preset: PresetId) => {
      particlesRef.current = [];
      const { width, height } = stageSizeRef.current;
      if (preset === 'galaxy') {
        setGravity(0);
        setSize(5);
        setBounce(0.92);
        setTrailLevel(4);
        setCreaturesMode(false);
        stateRef.current = { ...stateRef.current, gravity: 0, size: 5, creaturesMode: false };
        for (let i = 0; i < 140; i++) {
          const angle = i * 0.22;
          const dist = 30 + i * 1.1;
          const x = width / 2 + Math.cos(angle) * dist * 0.8;
          const y = height / 2 + Math.sin(angle) * dist * 0.8;
          createParticle(x, y, -Math.sin(angle) * 2.8, Math.cos(angle) * 2.8, 5);
        }
      } else if (preset === 'sandstorm') {
        setGravity(0.28);
        setSize(4);
        setBounce(0.65);
        setTrailLevel(2);
        setCreaturesMode(false);
        stateRef.current = { ...stateRef.current, gravity: 0.28, size: 4, creaturesMode: false };
        for (let i = 0; i < 180; i++) {
          createParticle(
            Math.random() * width,
            Math.random() * height * 0.5,
            (Math.random() - 0.5) * 10,
            Math.random() * 2,
            4
          );
        }
      } else if (preset === 'fireworks') {
        setGravity(0.1);
        setSize(5);
        setBounce(0.85);
        setTrailLevel(5);
        setCreaturesMode(false);
        stateRef.current = { ...stateRef.current, gravity: 0.1, size: 5, creaturesMode: false };
        spawnBurst(width * 0.35, height * 0.4, 55, 8, true);
        spawnBurst(width * 0.65, height * 0.45, 55, 8, true);
      } else if (preset === 'creatures') {
        setGravity(0.12);
        setSize(10);
        setBounce(0.82);
        setTrailLevel(2);
        setCreaturesMode(true);
        stateRef.current = { ...stateRef.current, gravity: 0.12, size: 10, creaturesMode: true };
        spawnBurst(width / 2, height / 2, 45, 7, true);
      }
      syncParticleSnapshot();
      playTone(580, 0.12, 'triangle', 0.07);
    },
    [createParticle, spawnBurst, syncParticleSnapshot]
  );

  // Click-Code Runner
  const finishProgramRun = useCallback(() => {
    if (programTimerRef.current) {
      clearTimeout(programTimerRef.current);
      programTimerRef.current = null;
    }
    isRunningRef.current = false;
    setIsRunningProgram(false);
    setActiveCmdIndex(-1);
  }, []);

  useEffect(() => {
    return () => {
      if (programTimerRef.current) {
        clearTimeout(programTimerRef.current);
        programTimerRef.current = null;
      }
      if (penguinTimerRef.current) {
        clearTimeout(penguinTimerRef.current);
        penguinTimerRef.current = null;
      }
    };
  }, []);

  const runSimpleAction = useCallback(
    (actionId: string, numVal?: number) => {
      const { width, height } = stageSizeRef.current;
      const list = particlesRef.current;

      if (actionId === 'spawnN' || actionId === 'spawn30') {
        const count = Math.min(200, Math.max(1, Math.round(numVal || 30)));
        spawnBurst(width / 2, height / 2, count, 6.5);
      } else if (actionId === 'deleteN' || actionId === 'delete20') {
        const count = Math.min(list.length, Math.max(1, Math.round(numVal || 20)));
        list.splice(0, count);
        playTone(260, 0.1, 'sawtooth', 0.04);
      } else if (actionId === 'rainN') {
        const count = Math.min(200, Math.max(1, Math.round(numVal || 40)));
        handleRain(count);
      } else if (actionId === 'setSize') {
        handleChangeSize(Math.max(2, Math.min(18, Math.round(numVal || 6))));
        playTone(500, 0.08, 'sine', 0.05);
      } else if (actionId === 'clearAll') {
        particlesRef.current = [];
        playTone(220, 0.1, 'sawtooth', 0.04);
      } else if (actionId === 'burst') {
        const power = Number(numVal || 10);
        list.forEach((p) => {
          const angle = Math.atan2(p.y - height / 2, p.x - width / 2);
          p.vx += Math.cos(angle) * power;
          p.vy += Math.sin(angle) * power;
        });
        playTone(720, 0.14, 'triangle', 0.08);
      } else if (actionId === 'swirl') {
        const power = Number(numVal || 5) * 0.01;
        list.forEach((p) => {
          const dx = p.x - width / 2;
          const dy = p.y - height / 2;
          p.vx += -dy * power;
          p.vy += dx * power;
        });
        energyPulseUntilRef.current = performance.now() + 2400;
        playTone(540, 0.14, 'sine', 0.06);
      } else if (actionId === 'gather') {
        const power = Number(numVal || 7) * 0.01;
        list.forEach((p) => {
          p.vx += (width / 2 - p.x) * power;
          p.vy += (height / 2 - p.y) * power;
        });
        energyPulseUntilRef.current = performance.now() + 2400;
        playTone(490, 0.12, 'sine', 0.06);
      } else if (actionId === 'jumpUp') {
        const power = Number(numVal || 10);
        list.forEach((p) => {
          p.vy -= power * (0.7 + Math.random() * 0.6);
        });
        playTone(620, 0.12, 'triangle', 0.06);
      } else if (actionId === 'setG' || actionId === 'setG0') {
        const nextG = actionId === 'setG0' ? 0 : Number(numVal ?? 0);
        setGravity(nextG);
        stateRef.current.gravity = nextG;
        playTone(430, 0.1, 'triangle', 0.06);
      } else if (actionId === 'flipG') {
        const nextG =
          Math.abs(stateRef.current.gravity) < 0.001
            ? -0.14
            : Number((-stateRef.current.gravity).toFixed(2));
        setGravity(nextG);
        stateRef.current.gravity = nextG;
        playTone(400, 0.12, 'triangle', 0.06);
      } else if (actionId === 'toggleEyes') {
        const next = !stateRef.current.creaturesMode;
        setCreaturesMode(next);
        stateRef.current.creaturesMode = next;
        playTone(510, 0.07, 'sine', 0.05);
      } else if (actionId === 'setTrail') {
        setTrailLevel(Math.max(1, Math.min(5, Math.round(numVal || 3))));
        playTone(590, 0.07, 'sine', 0.05);
      } else if (actionId === 'playNote') {
        const freq = Math.max(150, Math.min(1500, Number(numVal || 523)));
        playTone(freq, 0.22, 'sine', 0.09);
      }

      syncParticleSnapshot();
    },
    [handleChangeSize, handleRain, spawnBurst, syncParticleSnapshot]
  );

  const executeBlock = useCallback(
    (block: ClickodeBlock, idx: number, prog: ClickodeBlock[]): number => {
      if (block.cmd === 'wait') {
        return Math.max(100, Number(block.num || 1) * 1000);
      }
      if (block.cmd === 'ifThen') {
        const ok = evaluateIfCondition(block.cond, block.num, {
          particleCount: particlesRef.current.length,
          gravity: stateRef.current.gravity,
          creaturesMode: stateRef.current.creaturesMode,
        });
        if (ok && block.thenCmd) {
          const defVal =
            block.thenCmd === 'delete20' ? 20 : block.thenCmd === 'spawn30' ? 30 : 10;
          runSimpleAction(block.thenCmd, defVal);
        }
        return 450;
      }
      if (block.cmd === 'repeatPrev') {
        const prev = prog[idx - 1];
        if (prev && prev.cmd !== 'repeatPrev' && prev.cmd !== 'wait') {
          const times = Math.max(1, Math.min(10, Math.round(block.num || 2)));
          for (let t = 0; t < times; t++) {
            executeBlock(prev, idx - 1, prog);
          }
        }
        return 450;
      }
      runSimpleAction(block.cmd, block.num);
      return 450;
    },
    [runSimpleAction]
  );

  const handleRunProgram = useCallback(() => {
    if (isRunningRef.current || program.length === 0) return;
    initAudio();
    isRunningRef.current = true;
    setIsRunningProgram(true);

    let step = 0;
    const nextStep = () => {
      const prog = stateRef.current.program;
      if (!isRunningRef.current || step >= prog.length) {
        finishProgramRun();
        return;
      }
      setActiveCmdIndex(step);
      const delay = executeBlock(prog[step], step, prog);
      step++;
      programTimerRef.current = setTimeout(nextStep, delay);
    };
    nextStep();
  }, [executeBlock, finishProgramRun, program.length]);

  const handleSelectTab = (tab: TabId) => {
    setActiveTab(tab);
    if (tab === 'microscope') {
      syncParticleSnapshot();
    }
    playTone(460, 0.05, 'sine', 0.04);
  };

  const triggerWrongPasswordPenguin = useCallback(() => {
    if (penguinTimerRef.current) {
      clearTimeout(penguinTimerRef.current);
    }
    setShowLaughingPenguin(true);
    playTone(460, 0.08, 'triangle', 0.06);
    penguinTimerRef.current = setTimeout(() => {
      penguinTimerRef.current = null;
      setShowLaughingPenguin(false);
      setIsAdminAuthOpen(false);
      setPendingStep1Token('');
      setAdminAuthError(null);
    }, 2500);
  }, []);

  const handleAdminStep2Submit = async (step1Token: string, password2: string) => {
    setIsAdminLoggingIn(true);
    setAdminAuthError(null);
    try {
      const res = await fetch('/api/admin-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step1Token, password2 }),
      });

      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; adminToken?: string };

      if (res.ok && data.ok && data.adminToken) {
        setIsAdminAuthOpen(false);
        setPendingStep1Token('');
        setAdminToken(data.adminToken);
        setIsAdminUnlocked(true);
        setIsDocsUnlocked(true);
        setActiveTab('admin');
        playTone(680, 0.12, 'triangle', 0.07);
        return;
      }

      triggerWrongPasswordPenguin();
    } catch {
      triggerWrongPasswordPenguin();
    } finally {
      setIsAdminLoggingIn(false);
    }
  };

  // Gate entire site behind Username + Password login screen (No Google auth)
  if (!currentUser || !userToken) {
    return (
      <AuthGateScreen
        initialUsername={lastAuthUsername}
        sessionNotice={authNotice}
        onAuthenticated={(user, token, seal) => {
          authEpochRef.current += 1;
          userMutationSeqRef.current += 1;
          const nextSeal = seal ?? null;
          currentUserRef.current = user;
          userTokenRef.current = token;
          userSealRef.current = nextSeal;
          setAuthNotice(null);
          setLastAuthUsername(user.username);
          saveStoredAuthSession({ user, userToken: token, userSeal: nextSeal });
          setCurrentUser(user);
          setUserToken(token);
          setUserSeal(nextSeal);
          playTone(620, 0.1, 'triangle', 0.07);
        }}
      />
    );
  }

  const isFullscreen = FULLSCREEN_TABS.includes(activeTab);

  return (
    <div className="min-h-screen flex flex-col">
      <Header
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        particleCount={particleCount}
        fps={fps}
        isMuted={isMuted}
        onToggleMute={() => {
          const next = !isMuted;
          setIsMuted(next);
          setMuted(next);
          if (!next) playTone(600, 0.07, 'sine', 0.05);
        }}
        currentUser={currentUser}
        isAdminUnlocked={isAdminUnlocked}
        onLogout={handleLogout}
      />

      {publicAnnouncement && publicAnnouncement.message && (
        <div
          role="status"
          data-testid="site-announcement-banner"
          className="bg-gradient-to-l from-emerald-950/90 via-slate-900/95 to-amber-950/90 border-b border-emerald-500/35 px-4 py-2 text-center text-xs sm:text-sm font-bold text-emerald-200"
        >
          📢 {publicAnnouncement.message}
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <StageCanvas
          particlesRef={particlesRef}
          tool={tool}
          onSelectTool={(t) => {
            setTool(t);
            playTone(540, 0.05, 'sine', 0.04);
          }}
          activeHolik={activeHolik}
          gravity={gravity}
          size={size}
          bounce={bounce}
          trailLevel={trailLevel}
          creaturesMode={creaturesMode}
          energyPulseUntilRef={energyPulseUntilRef}
          selectedHolikId={selectedHolikId}
          isMicroscopeVisible={activeTab === 'microscope'}
          onSelectHolik={(id) => {
            setSelectedHolikId(id);
            syncParticleSnapshot();
          }}
          onSpawnParticle={(x, y, vx, vy) => createParticle(x, y, vx, vy)}
          onBurst={(cx, cy, count, spd) => {
            spawnBurst(cx, cy, count, spd);
            syncParticleSnapshot();
          }}
          onClear={handleClear}
          onStatsTick={(count, nextFps) => {
            setParticleCount(count);
            setFps(nextFps);
          }}
          stageSizeRef={stageSizeRef}
          visible={!isFullscreen}
        />

        {/* Mobile Count Row (without FPS developer telemetry) */}
        {!isFullscreen && (
          <div className="flex md:hidden items-center justify-between px-4 py-2 rounded-xl glass-panel text-xs font-mono-tech">
            <span className="text-slate-400">
              חוליקים על הבמה: <strong className="text-amber-300">{particleCount}</strong>
            </span>
            <span className="text-amber-300/90 font-semibold truncate max-w-[55%]">
              {activeHolik.name}
            </span>
          </div>
        )}

        <aside
          id="side-panel"
          className={`${isFullscreen ? 'lg:col-span-12' : 'lg:col-span-4'} flex flex-col gap-4`}
        >
          {activeTab === 'sandbox' && (
            <SandboxPanel
              activeHolik={activeHolik}
              unlockedCount={currentUser.unlockedHolikIds.length}
              klonks={currentUser.klonks}
              onOpenChest={() => setIsChestOpen(true)}
              onOpenShop={() => setIsShopOpen(true)}
              gravity={gravity}
              onChangeGravity={(nextG) => {
                setGravity(nextG);
                stateRef.current.gravity = nextG;
              }}
              size={size}
              onChangeSize={handleChangeSize}
              bounce={bounce}
              onChangeBounce={setBounce}
              trailLevel={trailLevel}
              onChangeTrailLevel={setTrailLevel}
              creaturesMode={creaturesMode}
              onToggleCreatures={() => {
                setCreaturesMode((prev) => {
                  const next = !prev;
                  stateRef.current.creaturesMode = next;
                  return next;
                });
                playTone(500, 0.06, 'sine', 0.05);
              }}
              onRain={() => handleRain(45)}
              onToggleZeroG={() => {
                const nextG = Math.abs(gravity) < 0.001 ? 0.12 : 0;
                setGravity(nextG);
                stateRef.current.gravity = nextG;
                playTone(nextG === 0 ? 740 : 380, 0.1, 'triangle', 0.06);
              }}
            />
          )}

          {activeTab === 'clickode' && (
            <ClickodePanel
              program={program}
              onChangeProgram={setProgram}
              isRunning={isRunningProgram}
              activeCmdIndex={activeCmdIndex}
              onRun={handleRunProgram}
              onStop={() => {
                finishProgramRun();
                playTone(280, 0.08, 'sine', 0.05);
              }}
            />
          )}

          {activeTab === 'presets' && <PresetsPanel onApplyPreset={handleApplyPreset} />}

          {activeTab === 'articles' && (
            <ArticlesPanel
              isDocsUnlocked={isDocsUnlocked}
              subtab={articlesSubtab}
              onChangeSubtab={setArticlesSubtab}
              customArticles={customArticles}
            />
          )}

          {activeTab === 'microscope' && (
            <MicroscopePanel
              particlesRef={particlesRef}
              particleSnapshot={particleSnapshot}
              selectedHolikId={selectedHolikId}
              onSelectHolik={(id) => {
                setSelectedHolikId(id);
                playTone(620, 0.05, 'sine', 0.04);
              }}
              creaturesMode={creaturesMode}
              onSpawnMicroHolik={() => {
                const { width, height } = stageSizeRef.current;
                createParticle(
                  width / 2,
                  height / 2,
                  (Math.random() - 0.5) * 6,
                  (Math.random() - 0.5) * 6
                );
                const newest = particlesRef.current[particlesRef.current.length - 1];
                if (newest) {
                  setSelectedHolikId(newest.id);
                }
                syncParticleSnapshot();
                playTone(640, 0.08, 'sine', 0.06);
              }}
              onPickRandomHolik={() => {
                const list = particlesRef.current;
                if (list.length === 0) return;
                const rand = list[Math.floor(Math.random() * list.length)];
                setSelectedHolikId(rand.id);
                syncParticleSnapshot();
                playTone(680, 0.07, 'triangle', 0.05);
              }}
            />
          )}

          {activeTab === 'history' && <HistoryPanel />}

          {activeTab === 'games' && (
            <GamesPanel
              activeHolik={activeHolik}
              klonks={currentUser.klonks}
              onEarnStageKlonks={handleEarnStageKlonks}
            />
          )}

          {activeTab === 'ai' && (
            <AiChatPanel
              particleCount={particleCount}
              activeHolik={activeHolik}
              gravity={gravity}
              size={size}
              bounce={bounce}
              creaturesMode={creaturesMode}
              activeTool={tool}
              programLength={program.length}
              onTriggerAdminStep2={(step1Token) => {
                if (penguinTimerRef.current) {
                  clearTimeout(penguinTimerRef.current);
                  penguinTimerRef.current = null;
                }
                setShowLaughingPenguin(false);
                setAdminAuthError(null);
                setPendingStep1Token(step1Token);
                setIsAdminAuthOpen(true);
              }}
            />
          )}

          {activeTab === 'admin' && isAdminUnlocked && adminToken && (
            <AdminDashboardPanel
              adminToken={adminToken}
              currentAnnouncement={publicAnnouncement}
              customArticles={customArticles}
              onRefreshPublicContent={fetchPublicContent}
              onOpenGoogleDocsArticles={() => {
                setIsDocsUnlocked(true);
                setArticlesSubtab('docs');
                setActiveTab('articles');
              }}
              onLockAdmin={() => {
                setAdminToken(null);
                setIsAdminUnlocked(false);
                setActiveTab('sandbox');
              }}
            />
          )}
        </aside>
      </main>

      <footer className="max-w-7xl w-full mx-auto px-4 pb-4 pt-1 flex items-center justify-between text-[11px] text-slate-500">
        <span>מעבדת החוליקים (hoolickslab)</span>
        <span className="font-mono-tech">hoolickslab.comploo-sh.workers.dev</span>
      </footer>

      <HolikChestModal
        open={isChestOpen}
        unlockedIds={currentUser.unlockedHolikIds}
        activeHolikId={currentUser.activeHolikId}
        onEquipHolik={handleEquipHolik}
        onOpenShop={() => {
          setIsChestOpen(false);
          setIsShopOpen(true);
        }}
        onClose={() => setIsChestOpen(false)}
      />

      <HolikShopModal
        open={isShopOpen}
        klonks={currentUser.klonks}
        unlockedIds={currentUser.unlockedHolikIds}
        activeHolikId={currentUser.activeHolikId}
        onBuyHolik={handleBuyHolik}
        onEquipHolik={handleEquipHolik}
        onClose={() => setIsShopOpen(false)}
      />

      <AdminAuthModal
        open={isAdminAuthOpen && !showLaughingPenguin}
        isVerifying={isAdminLoggingIn}
        step1Token={pendingStep1Token}
        errorMessage={adminAuthError}
        onClose={() => {
          setIsAdminAuthOpen(false);
          setPendingStep1Token('');
        }}
        onSubmitPassword2={handleAdminStep2Submit}
      />

      <LaughingPenguinOverlay visible={showLaughingPenguin} />
    </div>
  );
}
