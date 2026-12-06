import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AirSupportType,
  CityMap,
  DifficultyId,
  GameScreenState,
  GameSnapshot,
  TechUpgradeId,
  UNIT_SPECS,
  Unit,
  UnitType,
} from './game/types';
import { PRESET_CITIES, fetchOsmCitySector } from './game/cities';
import {
  SimulationState,
  createInitialSimulation,
  getSnapshot,
  issueMoveOrder,
  placeUnit,
  sellUnit,
  startCombatWave,
  stepSimulation,
  triggerAirSupport,
  unlockTechUpgrade,
  upgradeUnit,
} from './game/simulation';
import {
  CameraState,
  HoverState,
  buildStaticCityCanvas,
  renderSimulation,
  screenToWorld,
} from './game/renderer';
import { clamp, dist } from './game/geometry';
import { audioEngine } from './game/audio';
import { TitleScreen } from './components/TitleScreen';
import { GameHud } from './components/GameHud';
import { StatusModal } from './components/StatusModal';
import { ArmoryModal } from './components/ArmoryModal';

const BEST_SCORE_KEY = 'outbreak_protocol_best_score';

function loadBestScore(): number {
  try {
    const raw = localStorage.getItem(BEST_SCORE_KEY);
    return raw ? Math.max(0, parseInt(raw, 10) || 0) : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number): void {
  try {
    localStorage.setItem(BEST_SCORE_KEY, String(Math.round(score)));
  } catch {
    // Ignore storage quota errors
  }
}

export default function App() {
  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [selectedCity, setSelectedCity] = useState<CityMap>(PRESET_CITIES[0]);
  const [difficulty, setDifficulty] = useState<DifficultyId>('standard');
  const [isSearchingCity, setIsSearchingCity] = useState(false);
  const [citySearchNote, setCitySearchNote] = useState<string | null>(null);

  const [screenState, setScreenState] = useState<GameScreenState>(
    autostart ? 'playing' : 'title'
  );
  const [activeTool, setActiveTool] = useState<UnitType | null>(null);
  const [activeAirSupport, setActiveAirSupport] = useState<AirSupportType | null>(null);
  const [simSpeed, setSimSpeed] = useState<1 | 2>(1);
  const [muted, setMuted] = useState(false);
  const [showArmory, setShowArmory] = useState(false);
  const [placementError, setPlacementError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<SimulationState>(
    createInitialSimulation(PRESET_CITIES[0], 'standard', loadBestScore())
  );
  const staticCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef<CameraState>({ x: 1200, y: 750, zoom: 0.7 });
  const keysHeldRef = useRef<Set<string>>(new Set());
  const hoverWorldRef = useRef<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    camStartX: number;
    camStartY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, camStartX: 0, camStartY: 0 });

  const [snapshot, setSnapshot] = useState<GameSnapshot>(() => getSnapshot(simRef.current));
  const [selectedUnit, setSelectedUnit] = useState<Unit | null>(null);

  // Synced refs for 60 FPS loop
  const screenStateRef = useRef(screenState);
  screenStateRef.current = screenState;
  const activeToolRef = useRef(activeTool);
  activeToolRef.current = activeTool;
  const activeAirSupportRef = useRef(activeAirSupport);
  activeAirSupportRef.current = activeAirSupport;
  const simSpeedRef = useRef(simSpeed);
  simSpeedRef.current = simSpeed;

  // Keep body data-state in sync immediately
  useEffect(() => {
    document.body.dataset.state = screenState;
  }, [screenState]);

  const syncUiFromSim = useCallback(() => {
    const sim = simRef.current;
    const snap = getSnapshot(sim);
    setSnapshot(snap);
    if (snap.bestScore > loadBestScore()) {
      saveBestScore(snap.bestScore);
    }
    const sel = sim.selectedUnitId
      ? sim.units.find((u) => u.id === sim.selectedUnitId && u.hp > 0) ?? null
      : null;
    setSelectedUnit(sel ? { ...sel } : null);
  }, []);

  const showToastError = useCallback((msg: string) => {
    setPlacementError(msg);
    setTimeout(() => {
      setPlacementError((cur) => (cur === msg ? null : cur));
    }, 2200);
  }, []);

  const resetSimulationForCity = useCallback(
    (city: CityMap, diff: DifficultyId, targetScreen: GameScreenState) => {
      const best = Math.max(loadBestScore(), simRef.current.bestScore);
      simRef.current = createInitialSimulation(city, diff, best);
      staticCanvasRef.current = buildStaticCityCanvas(city);
      cameraRef.current = {
        x: city.worldWidth * 0.5,
        y: city.worldHeight * 0.5,
        zoom: 0.72,
      };
      setActiveTool(null);
      setActiveAirSupport(null);
      setShowArmory(false);
      setPlacementError(null);
      keysHeldRef.current.clear();
      document.body.dataset.state = targetScreen;
      setScreenState(targetScreen);
      syncUiFromSim();
      if (targetScreen === 'playing') {
        canvasRef.current?.focus();
      }
    },
    [syncUiFromSim]
  );

  const handleSelectCity = useCallback(
    (city: CityMap) => {
      setSelectedCity(city);
      setCitySearchNote(null);
      resetSimulationForCity(city, difficulty, 'title');
    },
    [difficulty, resetSimulationForCity]
  );

  const handleSearchCustomCity = useCallback(
    async (query: string) => {
      setIsSearchingCity(true);
      setCitySearchNote(null);
      const { city, source } = await fetchOsmCitySector(query);
      setSelectedCity(city);
      setCitySearchNote(
        source === 'osm'
          ? `Đã tải dữ liệu bản đồ thực tế cho "${city.name}"`
          : `Đã khởi tạo bản đồ chiến thuật cho "${city.name}"`
      );
      resetSimulationForCity(city, difficulty, 'title');
      setIsSearchingCity(false);
    },
    [difficulty, resetSimulationForCity]
  );

  const handleStartGame = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    resetSimulationForCity(selectedCity, difficulty, 'playing');
    audioEngine.playSingle('place', 0.35);
  }, [difficulty, resetSimulationForCity, selectedCity]);

  const handleRestart = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    resetSimulationForCity(selectedCity, difficulty, 'playing');
  }, [difficulty, resetSimulationForCity, selectedCity]);

  const handleStartWave = useCallback(() => {
    const ok = startCombatWave(simRef.current);
    if (ok) {
      setShowArmory(false);
      setActiveTool(null);
      audioEngine.playSingle('wave_start', 0.45);
      syncUiFromSim();
    }
  }, [syncUiFromSim]);

  // Initialize static canvas once on mount
  useEffect(() => {
    staticCanvasRef.current = buildStaticCityCanvas(simRef.current.city);
  }, []);

  // Main 60 FPS Canvas Simulation & Render Loop (mounted once)
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let viewW = container.clientWidth || 1280;
    let viewH = container.clientHeight || 720;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      viewW = container.clientWidth || window.innerWidth;
      viewH = container.clientHeight || window.innerHeight;
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let lastTime = performance.now();
    let hudTimer = 0;
    let prevPhase = simRef.current.phase;
    let prevOutcome = simRef.current.outcome;
    let frozenDrawn = false;
    let rafId = 0;
    let pauseTimerId = 0;

    const tick = (now: number) => {
      const rawDt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const sim = simRef.current;
      const cam = cameraRef.current;
      const state = screenStateRef.current;

      if (state === 'paused' || state === 'gameover') {
        if (!frozenDrawn) {
          frozenDrawn = true;
          const ctx = canvas.getContext('2d');
          const staticCanvas = staticCanvasRef.current;
          if (ctx && staticCanvas) {
            ctx.save();
            ctx.scale(dpr, dpr);
            renderSimulation(ctx, viewW, viewH, staticCanvas, sim, cam, null, now / 1000);
            ctx.restore();
          }
        }
        pauseTimerId = window.setTimeout(() => {
          rafId = requestAnimationFrame(tick);
        }, 180);
        return;
      }
      frozenDrawn = false;

      if (state === 'title') {
        // Live world scenic tour pan over selected city
        const t = now / 1000;
        cam.x = sim.city.worldWidth * 0.5 + Math.sin(t * 0.14) * 320;
        cam.y = sim.city.worldHeight * 0.5 + Math.cos(t * 0.11) * 180;
        cam.zoom = 0.78;
        stepSimulation(sim, rawDt * 0.45);
      } else if (state === 'playing') {
        // Keyboard WASD / Arrow camera pan
        const keys = keysHeldRef.current;
        const panSpeed = (560 / cam.zoom) * rawDt;
        if (keys.has('KeyW') || keys.has('ArrowUp')) cam.y -= panSpeed;
        if (keys.has('KeyS') || keys.has('ArrowDown')) cam.y += panSpeed;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) cam.x -= panSpeed;
        if (keys.has('KeyD') || keys.has('ArrowRight')) cam.x += panSpeed;
        cam.x = clamp(cam.x, 150, sim.city.worldWidth - 150);
        cam.y = clamp(cam.y, 120, sim.city.worldHeight - 120);

        if (sim.phase === 'combat') {
          const steps = simSpeedRef.current;
          for (let s = 0; s < steps; s++) {
            const sounds = stepSimulation(sim, rawDt);
            audioEngine.playEvents(sounds);
          }
        }

        // Check transitions (armory phase or victory/defeat)
        if (sim.phase === 'armory' && prevPhase !== 'armory') {
          setShowArmory(true);
        }
        prevPhase = sim.phase;

        if (sim.outcome !== 'none' && prevOutcome === 'none') {
          prevOutcome = sim.outcome;
          document.body.dataset.state = 'gameover';
          setScreenState('gameover');
          syncUiFromSim();
        } else {
          prevOutcome = sim.outcome;
        }

        hudTimer += rawDt;
        if (hudTimer >= 0.12) {
          hudTimer = 0;
          syncUiFromSim();
        }
      }

      const ctx = canvas.getContext('2d');
      const staticCanvas = staticCanvasRef.current;
      if (ctx && staticCanvas) {
        ctx.save();
        ctx.scale(dpr, dpr);
        const hover: HoverState | null =
          state === 'playing' && hoverWorldRef.current
            ? {
                worldX: hoverWorldRef.current.x,
                worldY: hoverWorldRef.current.y,
                activeTool: activeToolRef.current,
                activeAirSupport: activeAirSupportRef.current,
              }
            : null;
        renderSimulation(ctx, viewW, viewH, staticCanvas, sim, cam, hover, now / 1000);
        ctx.restore();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(pauseTimerId);
      ro.disconnect();
    };
  }, [syncUiFromSim]);

  // Global Keyboard Shortcuts & Window Blur Safety
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      if (inInput) return;

      const state = screenStateRef.current;

      if (state === 'title') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleStartGame();
        }
        return;
      }

      if (e.code === 'KeyP' || e.code === 'Escape') {
        e.preventDefault();
        if (e.code === 'Escape' && (activeToolRef.current || activeAirSupportRef.current)) {
          setActiveTool(null);
          setActiveAirSupport(null);
          return;
        }
        if (state === 'playing') {
          document.body.dataset.state = 'paused';
          setScreenState('paused');
        } else if (state === 'paused') {
          document.body.dataset.state = 'playing';
          setScreenState('playing');
        }
        return;
      }

      if (state !== 'playing') return;

      keysHeldRef.current.add(e.code);

      const toolKeys: Record<string, UnitType> = {
        Digit1: 'rifle',
        Digit2: 'sniper',
        Digit3: 'mg_bunker',
        Digit4: 'mortar',
        Digit5: 'barricade',
        Digit6: 'evac_station',
      };
      if (toolKeys[e.code]) {
        const nextTool = toolKeys[e.code];
        setActiveAirSupport(null);
        setActiveTool((cur) => (cur === nextTool ? null : nextTool));
        return;
      }

      if (e.code === 'KeyQ') {
        setActiveTool(null);
        setActiveAirSupport((cur) => (cur === 'gunship' ? null : 'gunship'));
      } else if (e.code === 'KeyE') {
        setActiveTool(null);
        setActiveAirSupport((cur) => (cur === 'airstrike' ? null : 'airstrike'));
      } else if (e.code === 'KeyM') {
        const nextMuted = !audioEngine.isMuted();
        audioEngine.setMuted(nextMuted);
        setMuted(nextMuted);
      } else if (e.code === 'KeyR') {
        handleRestart();
      } else if (e.code === 'Space' && simRef.current.phase !== 'combat') {
        e.preventDefault();
        handleStartWave();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const clearHeld = () => {
      keysHeldRef.current.clear();
      dragRef.current.active = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeld);
    document.addEventListener('visibilitychange', clearHeld);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeld);
      document.removeEventListener('visibilitychange', clearHeld);
    };
  }, [handleRestart, handleStartGame, handleStartWave]);

  // Canvas Pointer Handlers
  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const world = screenToWorld(e.clientX, e.clientY, rect, cameraRef.current);
    hoverWorldRef.current = world;

    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > 6) dragRef.current.moved = true;
      const cam = cameraRef.current;
      cam.x = clamp(
        dragRef.current.camStartX - dx / cam.zoom,
        150,
        simRef.current.city.worldWidth - 150
      );
      cam.y = clamp(
        dragRef.current.camStartY - dy / cam.zoom,
        120,
        simRef.current.city.worldHeight - 120
      );
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (screenState !== 'playing') return;
    if (e.button === 0 || e.button === 1) {
      dragRef.current = {
        active: true,
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        camStartX: cameraRef.current.x,
        camStartY: cameraRef.current.y,
      };
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (screenState !== 'playing') return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (wasMoved || e.button !== 0) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const world = screenToWorld(e.clientX, e.clientY, rect, cameraRef.current);
    const sim = simRef.current;

    if (activeAirSupport) {
      const res = triggerAirSupport(sim, activeAirSupport, world.x, world.y);
      if (!res.ok && res.reason) {
        showToastError(res.reason);
      } else {
        audioEngine.playSingle(activeAirSupport, 0.45);
        setActiveAirSupport(null);
        syncUiFromSim();
      }
      return;
    }

    if (activeTool) {
      const res = placeUnit(sim, activeTool, world.x, world.y);
      if (!res.ok && res.reason) {
        showToastError(res.reason);
      } else {
        audioEngine.playSingle('place', 0.35);
        syncUiFromSim();
      }
      return;
    }

    // Select an existing unit near click
    let clickedUnit: Unit | null = null;
    let bestD = 26;
    for (const u of sim.units) {
      if (u.hp <= 0) continue;
      const d = dist(u.x, u.y, world.x, world.y);
      if (d < bestD) {
        bestD = d;
        clickedUnit = u;
      }
    }
    sim.selectedUnitId = clickedUnit ? clickedUnit.id : null;
    syncUiFromSim();
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (screenState !== 'playing') return;

    if (activeTool || activeAirSupport) {
      setActiveTool(null);
      setActiveAirSupport(null);
      return;
    }

    const sim = simRef.current;
    if (!sim.selectedUnitId) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const world = screenToWorld(e.clientX, e.clientY, rect, cameraRef.current);
    const ok = issueMoveOrder(sim, sim.selectedUnitId, world.x, world.y);
    if (ok) {
      audioEngine.playSingle('place', 0.25);
      syncUiFromSim();
    } else {
      const u = sim.units.find((x) => x.id === sim.selectedUnitId);
      if (u && !UNIT_SPECS[u.type].isMobile) {
        showToastError('Công trình cố định không thể di chuyển');
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (screenState !== 'playing') return;
    const cam = cameraRef.current;
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    cam.zoom = clamp(cam.zoom * factor, 0.45, 1.85);
  };

  const handleZoomDelta = (delta: number) => {
    cameraRef.current.zoom = clamp(cameraRef.current.zoom + delta, 0.45, 1.85);
  };

  const handleUpgradeSelected = () => {
    const sim = simRef.current;
    if (!sim.selectedUnitId) return;
    if (upgradeUnit(sim, sim.selectedUnitId)) {
      audioEngine.playSingle('upgrade', 0.4);
      syncUiFromSim();
    }
  };

  const handleSellSelected = () => {
    const sim = simRef.current;
    if (!sim.selectedUnitId) return;
    if (sellUnit(sim, sim.selectedUnitId)) {
      audioEngine.playSingle('place', 0.3);
      syncUiFromSim();
    }
  };

  const handleUnlockTech = (techId: TechUpgradeId) => {
    if (unlockTechUpgrade(simRef.current, techId)) {
      audioEngine.playSingle('upgrade', 0.4);
      syncUiFromSim();
    }
  };

  return (
    <main ref={containerRef} className="relative w-screen h-screen overflow-hidden bg-[#0d1015]">
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        tabIndex={0}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => {
          hoverWorldRef.current = null;
          dragRef.current.active = false;
        }}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onContextMenu={handleContextMenu}
        onWheel={handleWheel}
        className="block w-full h-full outline-none cursor-crosshair"
      />

      {screenState === 'title' && (
        <TitleScreen
          selectedCity={selectedCity}
          onSelectCity={handleSelectCity}
          onSearchCustomCity={handleSearchCustomCity}
          isSearchingCity={isSearchingCity}
          citySearchNote={citySearchNote}
          difficulty={difficulty}
          onSelectDifficulty={setDifficulty}
          bestScore={snapshot.bestScore}
          onStart={handleStartGame}
        />
      )}

      {screenState === 'playing' && (
        <GameHud
          snapshot={snapshot}
          selectedUnit={selectedUnit}
          activeTool={activeTool}
          activeAirSupport={activeAirSupport}
          simSpeed={simSpeed}
          muted={muted}
          placementError={placementError}
          onSelectTool={(t) => {
            setActiveAirSupport(null);
            setActiveTool(t);
          }}
          onSelectAirSupport={(k) => {
            setActiveTool(null);
            setActiveAirSupport(k);
          }}
          onStartWave={handleStartWave}
          onOpenArmory={() => setShowArmory(true)}
          onUpgradeSelected={handleUpgradeSelected}
          onSellSelected={handleSellSelected}
          onToggleSpeed={() => setSimSpeed((s) => (s === 1 ? 2 : 1))}
          onToggleMute={() => {
            const next = !muted;
            audioEngine.setMuted(next);
            setMuted(next);
          }}
          onPause={() => {
            document.body.dataset.state = 'paused';
            setScreenState('paused');
          }}
          onRestart={handleRestart}
          onZoomDelta={handleZoomDelta}
        />
      )}

      {screenState === 'playing' && showArmory && snapshot.phase === 'armory' && (
        <ArmoryModal
          snapshot={snapshot}
          onUnlockTech={handleUnlockTech}
          onCloseToPlanning={() => setShowArmory(false)}
          onStartNextWave={handleStartWave}
        />
      )}

      {(screenState === 'paused' || screenState === 'gameover') && (
        <StatusModal
          mode={screenState}
          snapshot={snapshot}
          onResume={() => {
            document.body.dataset.state = 'playing';
            setScreenState('playing');
          }}
          onRestart={handleRestart}
          onReturnTitle={() => resetSimulationForCity(selectedCity, difficulty, 'title')}
        />
      )}
    </main>
  );
}
