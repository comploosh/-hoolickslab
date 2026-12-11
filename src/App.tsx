import { useCallback, useEffect, useRef, useState } from 'react';
import { AiChatPanel } from './components/AiChatPanel';
import { ArticlesPanel, type ArticlesSubtab } from './components/ArticlesPanel';
import { ClickodePanel } from './components/ClickodePanel';
import { GamesPanel } from './components/GamesPanel';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { Header } from './components/Header';
import { HistoryPanel } from './components/HistoryPanel';
import { MicroscopePanel } from './components/MicroscopePanel';
import { type PresetId, PresetsPanel } from './components/PresetsPanel';
import { SandboxPanel } from './components/SandboxPanel';
import { StageCanvas } from './components/StageCanvas';
import { DEFAULT_PROGRAM, PALETTES } from './data/clickodeCatalog';
import type {
  ClickodeBlock,
  HolikParticle,
  PaletteId,
  TabId,
  ToolId,
} from './types/holik';
import { getMuted, initAudio, playTone, setMuted } from './utils/audio';
import { AUTHORIZED_OWNER_EMAIL, isAuthorizedOwnerEmail } from './utils/googleDocsParser';
import {
  decodeBase64Utf8,
  evaluateIfCondition,
  generateHolikIdentity,
  sanitizeClickodeProgram,
} from './utils/holikIdentity';
import { clearCachedAccessToken, googleSignIn } from './utils/workspaceAuth';

const MAX_PARTICLES = 450;
const FULLSCREEN_TABS: TabId[] = ['articles', 'microscope', 'history', 'games', 'ai'];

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

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('sandbox');
  const [tool, setTool] = useState<ToolId>('spawn');
  const [palette, setPalette] = useState<PaletteId>('sand');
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

  const [isDocsUnlocked, setIsDocsUnlocked] = useState(false);
  const [articlesSubtab, setArticlesSubtab] = useState<ArticlesSubtab>('articles');
  const [isAdminAuthOpen, setIsAdminAuthOpen] = useState(false);
  const [isAdminLoggingIn, setIsAdminLoggingIn] = useState(false);
  const [adminAuthError, setAdminAuthError] = useState<string | null>(null);

  const particlesRef = useRef<HolikParticle[]>([]);
  const nextHolikIdRef = useRef(1);
  const stageSizeRef = useRef({ width: 760, height: 520 });
  const energyPulseUntilRef = useRef(0);
  const programTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isRunningRef = useRef(false);

  // Refs for fresh physics access during Click-Code execution
  const stateRef = useRef({
    palette,
    gravity,
    size,
    creaturesMode,
    program,
  });

  useEffect(() => {
    stateRef.current = { palette, gravity, size, creaturesMode, program };
  }, [palette, gravity, size, creaturesMode, program]);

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

  const pickRandomColor = useCallback((pal: PaletteId) => {
    const cols = PALETTES[pal] || PALETTES.sand;
    return cols[Math.floor(Math.random() * cols.length)];
  }, []);

  const createParticle = useCallback(
    (
      x: number,
      y: number,
      vx?: number,
      vy?: number,
      radiusOverride?: number,
      paletteOverride?: PaletteId
    ) => {
      const list = particlesRef.current;
      if (list.length >= MAX_PARTICLES) {
        list.shift();
      }
      const pal = paletteOverride ?? stateRef.current.palette;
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
        color: pickRandomColor(pal),
        paletteType: pal,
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
    [pickRandomColor]
  );

  const spawnBurst = useCallback(
    (
      cx?: number,
      cy?: number,
      count = 45,
      speed = 8,
      palOverride?: PaletteId,
      silent = false
    ) => {
      const { width, height } = stageSizeRef.current;
      const x = cx ?? width / 2;
      const y = cy ?? height / 2;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
        const mag = (0.35 + Math.random() * 0.85) * speed;
        createParticle(
          x,
          y,
          Math.cos(angle) * mag,
          Math.sin(angle) * mag,
          undefined,
          palOverride
        );
      }
      if (!silent) {
        playTone(520 + Math.random() * 180, 0.14, 'triangle', 0.08);
      }
    },
    [createParticle]
  );

  // Initial welcome burst (silent until first user gesture)
  useEffect(() => {
    const { width, height } = stageSizeRef.current;
    spawnBurst(width / 2, height / 2, 65, 7.5, undefined, true);
    syncParticleSnapshot();
  }, [spawnBurst, syncParticleSnapshot]);

  // Keyboard shortcuts 1-4 for tools
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isAdminAuthOpen || activeTab === 'games') return;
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
  }, [isAdminAuthOpen, activeTab]);

  // Escape closes admin authentication dialog
  useEffect(() => {
    if (!isAdminAuthOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isAdminLoggingIn) {
        setIsAdminAuthOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAdminAuthOpen, isAdminLoggingIn]);

  const handleChangePalette = useCallback(
    (nextPalette: PaletteId, silent = false) => {
      setPalette(nextPalette);
      stateRef.current.palette = nextPalette;
      particlesRef.current.forEach((p) => {
        p.paletteType = nextPalette;
        p.color = pickRandomColor(nextPalette);
      });
      if (!silent) {
        playTone(620, 0.06, 'triangle', 0.05);
      }
    },
    [pickRandomColor]
  );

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
        stateRef.current = { ...stateRef.current, gravity: 0, size: 5, creaturesMode: false, palette: 'ocean' };
        handleChangePalette('ocean', true);
        for (let i = 0; i < 140; i++) {
          const angle = i * 0.22;
          const dist = 30 + i * 1.1;
          const x = width / 2 + Math.cos(angle) * dist * 0.8;
          const y = height / 2 + Math.sin(angle) * dist * 0.8;
          createParticle(x, y, -Math.sin(angle) * 2.8, Math.cos(angle) * 2.8, 5, 'ocean');
        }
      } else if (preset === 'sandstorm') {
        setGravity(0.28);
        setSize(4);
        setBounce(0.65);
        setTrailLevel(2);
        setCreaturesMode(false);
        stateRef.current = { ...stateRef.current, gravity: 0.28, size: 4, creaturesMode: false, palette: 'sand' };
        handleChangePalette('sand', true);
        for (let i = 0; i < 180; i++) {
          createParticle(
            Math.random() * width,
            Math.random() * height * 0.5,
            (Math.random() - 0.5) * 10,
            Math.random() * 2,
            4,
            'sand'
          );
        }
      } else if (preset === 'fireworks') {
        setGravity(0.1);
        setSize(5);
        setBounce(0.85);
        setTrailLevel(5);
        setCreaturesMode(false);
        stateRef.current = { ...stateRef.current, gravity: 0.1, size: 5, creaturesMode: false, palette: 'cyber' };
        handleChangePalette('cyber', true);
        spawnBurst(width * 0.35, height * 0.4, 55, 8, 'cyber', true);
        spawnBurst(width * 0.65, height * 0.45, 55, 8, 'cyber', true);
      } else if (preset === 'creatures') {
        setGravity(0.12);
        setSize(10);
        setBounce(0.82);
        setTrailLevel(2);
        setCreaturesMode(true);
        stateRef.current = { ...stateRef.current, gravity: 0.12, size: 10, creaturesMode: true, palette: 'rainbow' };
        handleChangePalette('rainbow', true);
        spawnBurst(width / 2, height / 2, 45, 7, 'rainbow', true);
      }
      syncParticleSnapshot();
      playTone(580, 0.12, 'triangle', 0.07);
    },
    [createParticle, handleChangePalette, spawnBurst, syncParticleSnapshot]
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
      } else if (actionId === 'palette') {
        const keys = Object.keys(PALETTES) as PaletteId[];
        const nextIdx = (keys.indexOf(stateRef.current.palette) + 1) % keys.length;
        handleChangePalette(keys[nextIdx]);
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
    [handleChangePalette, handleChangeSize, handleRain, spawnBurst, syncParticleSnapshot]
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

  const handleAdminGoogleSignIn = async () => {
    setIsAdminLoggingIn(true);
    setAdminAuthError(null);
    try {
      const result = await googleSignIn();
      if (!result) return;
      if (!isAuthorizedOwnerEmail(result.user.email)) {
        clearCachedAccessToken();
        setAdminAuthError(
          `אין הרשאה: רק חשבון הבעלים (${AUTHORIZED_OWNER_EMAIL}) מורשה לגשת לאזור זה.`
        );
        return;
      }
      setIsAdminAuthOpen(false);
      setIsDocsUnlocked(true);
      setArticlesSubtab('docs');
      setActiveTab('articles');
      playTone(640, 0.1, 'triangle', 0.06);
    } catch (err) {
      setAdminAuthError(
        err instanceof Error
          ? `ההתחברות ל-Google בוטלה או נכשלה: ${err.message}`
          : 'ההתחברות ל-Google נכשלה.'
      );
    } finally {
      setIsAdminLoggingIn(false);
    }
  };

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
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <StageCanvas
          particlesRef={particlesRef}
          tool={tool}
          onSelectTool={(t) => {
            setTool(t);
            playTone(540, 0.05, 'sine', 0.04);
          }}
          palette={palette}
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

        {/* Mobile Stats Row */}
        {!isFullscreen && (
          <div className="flex md:hidden items-center justify-between px-4 py-2 rounded-xl glass-panel text-xs font-mono-tech">
            <span className="text-slate-400">
              חוליקים על המסך: <strong className="text-amber-300">{particleCount}</strong>
            </span>
            <span className="text-slate-400">
              קצב: <strong className="text-emerald-400">{fps}</strong> FPS
            </span>
          </div>
        )}

        <aside
          id="side-panel"
          className={`${isFullscreen ? 'lg:col-span-12' : 'lg:col-span-4'} flex flex-col gap-4`}
        >
          {activeTab === 'sandbox' && (
            <SandboxPanel
              palette={palette}
              onChangePalette={handleChangePalette}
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

          {activeTab === 'games' && <GamesPanel />}

          {activeTab === 'ai' && (
            <AiChatPanel
              particleCount={particleCount}
              palette={palette}
              gravity={gravity}
              size={size}
              bounce={bounce}
              creaturesMode={creaturesMode}
              activeTool={tool}
              programLength={program.length}
              onTriggerAdminAuth={() => {
                setAdminAuthError(null);
                setIsAdminAuthOpen(true);
              }}
            />
          )}
        </aside>
      </main>

      <footer className="max-w-7xl w-full mx-auto px-4 pb-6">
        <section
          aria-label="אודות מעבדת החוליקים"
          className="glass-panel rounded-2xl p-5 sm:p-6 border border-slate-800/80 space-y-2.5 text-slate-300"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h1 className="text-lg sm:text-xl font-extrabold text-white">
              מעבדת החוליקים{' '}
              <span className="text-amber-300 font-mono-tech text-xs sm:text-sm font-semibold">
                (hoolickslab)
              </span>{' '}
              — מעבדת קוד, חול וחלקיקים אינטראקטיבית
            </h1>
            <span className="text-xs font-mono-tech text-slate-400">
              hoolickslab.comploo-sh.workers.dev
            </span>
          </div>
          <p className="text-xs sm:text-sm leading-relaxed text-slate-300">
            ברוכים הבאים אל <strong>מעבדת החוליקים (hoolickslab)</strong> — סימולציית פיזיקה
            אינטראקטיבית בדפדפן המשלבת קוד חזותי, חול דיגיטלי ונחילי חלקיקים חיים בזמן אמת. צרו
            גשם חלקיקים, כוונו את כוח הכבידה והקפיציות, ושלטו בתנועה בעזרת כלי משיכה, דחייה
            ומערבולת.
          </p>
          <p className="text-xs sm:text-sm leading-relaxed text-slate-400">
            המעבדה כוללת עורך תכנות בקליקים (<strong>קליקוד</strong>) לבניית אלגוריתמים ושמירת
            תסריטים, מיקרוסקופ מדעי לסריקת שלושת מיני החוליקים עד רמת ה-DNA, ארכיון מחקרים ומאמרי
            פילוסופים יוונים, כרוניקת קרבות אפיים ושיחה חיה עם חוקר החוליקים.
          </p>
        </section>
      </footer>

      {isAdminAuthOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => {
            if (!isAdminLoggingIn) setIsAdminAuthOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-auth-title"
            data-testid="admin-auth-modal"
            className="w-full max-w-md rounded-2xl border border-emerald-500/40 bg-slate-900/95 p-6 shadow-2xl shadow-black/70 space-y-4 text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-lg">
                  🔐
                </span>
                <div>
                  <h2 id="admin-auth-title" className="text-base font-extrabold text-white">
                    אימות גישת מנהל
                  </h2>
                  <p className="text-xs text-slate-400">
                    הזדהות באמצעות חשבון Google המורשה לפתיחת עורך המסמכים
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="סגירת חלון אימות"
                disabled={isAdminLoggingIn}
                onClick={() => setIsAdminAuthOpen(false)}
                className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-50"
              >
                ✕
              </button>
            </div>

            {adminAuthError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed"
              >
                {adminAuthError}
              </div>
            )}

            <div className="flex flex-col items-center gap-3 pt-1">
              <GoogleSignInButton
                onClick={handleAdminGoogleSignIn}
                disabled={isAdminLoggingIn}
                label={isAdminLoggingIn ? 'מאמת מול Google...' : 'Sign in with Google'}
              />
              <button
                type="button"
                disabled={isAdminLoggingIn}
                onClick={() => setIsAdminAuthOpen(false)}
                className="text-xs text-slate-400 hover:text-slate-200 px-3 py-1.5 rounded-lg hover:bg-slate-800/70 transition-colors disabled:opacity-50"
              >
                ביטול
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

