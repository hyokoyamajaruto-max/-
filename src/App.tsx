import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Film,
  Gamepad2,
  HardDrive,
  Pause,
  Play,
  RotateCcw,
  Search,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AiProxyModal } from './components/AiProxyModal';
import { GoogleDriveModal } from './components/GoogleDriveModal';
import { IntroTrailerModal } from './components/IntroTrailerModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { TouchControlsOverlay } from './components/TouchControlsOverlay';
import { gameAudio } from './game/audio';
import { renderWorld, screenToWorldPoint } from './game/renderer';
import { createInitialWorldState, stepWorldSimulation } from './game/rules';
import type {
  DeviceControlMode,
  GameHudSnapshot,
  GamePhase,
  WorldState,
} from './game/types';
import { auth } from './lib/firebase';
import type { WeaponId } from './lib/gameCatalog';
import type { StardustSaveData } from './lib/googleDrive';

const WEAPON_OPTIONS: { id: WeaponId; keyHint: string; name: string; role: string }[] = [
  { id: 'plasma', keyHint: '1', name: '連装プラズマ', role: '高速連射・精密' },
  { id: 'scatter', keyHint: '2', name: '拡散レーザー', role: '5方向・範囲掃討' },
  { id: 'homing', keyHint: '3', name: '追尾ミサイル', role: '自動誘導・回避向け' },
];

const LOCAL_BEST_KEY = 'aether_ark_best_score_v1';

function loadBestScore(): number {
  try {
    const raw = localStorage.getItem(LOCAL_BEST_KEY);
    return raw ? Math.max(0, Number(raw) || 0) : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number): void {
  try {
    localStorage.setItem(LOCAL_BEST_KEY, String(Math.round(score)));
  } catch {
    // ignore storage quota
  }
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<WorldState>(createInitialWorldState('plasma'));

  // Unified input hub refs (never trigger React re-renders at 60Hz)
  const keysPressedRef = useRef<Set<string>>(new Set());
  const mouseDownRef = useRef(false);
  const pointerWorldRef = useRef<{ x: number; y: number } | null>(null);
  const touchMoveRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const touchFiringRef = useRef(false);
  const dashBufferTimerRef = useRef(0);
  const usedTouchRef = useRef(false);
  const usedPcRef = useRef(false);
  const bestScoreRef = useRef<number>(loadBestScore());

  const [hud, setHud] = useState<GameHudSnapshot>({
    phase: 'title',
    score: 0,
    bestScore: bestScoreRef.current,
    wave: 1,
    waveProgress: 0,
    hp: 5,
    maxHp: 5,
    combo: 1,
    kills: 0,
    dashReadyRatio: 1,
    weaponId: 'plasma',
    waveBanner: null,
    bossHpRatio: null,
    clearTimeSec: 0,
  });

  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>('plasma');
  const [muted, setMuted] = useState(false);
  const touchPadManualOverrideRef = useRef(false);
  const [touchPadEnabled, setTouchPadEnabled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(pointer: coarse)').matches ||
      'ontouchstart' in window ||
      window.innerWidth < 860
    );
  });

  // Modals
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [aiLabOpen, setAiLabOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [driveOpen, setDriveOpen] = useState(false);
  const [pendingDriveVideoBlob, setPendingDriveVideoBlob] = useState<Blob | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [runSnapshot, setRunSnapshot] = useState<{
    score: number;
    wave: number;
    kills: number;
    weaponId: WeaponId;
    deviceMode: DeviceControlMode;
  } | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setUser(u));
    return () => unsub();
  }, []);

  const syncDocumentState = useCallback((phase: GamePhase) => {
    document.body.dataset.state = phase;
  }, []);

  const modalOpenRef = useRef(false);
  useEffect(() => {
    modalOpenRef.current = trailerOpen || aiLabOpen || leaderboardOpen || driveOpen;
  }, [trailerOpen, aiLabOpen, leaderboardOpen, driveOpen]);

  const startNewGame = useCallback(
    (weaponOverride?: WeaponId, unlockAudio = true) => {
      if (unlockAudio) {
        gameAudio.unlock();
      }
      const weapon = weaponOverride ?? selectedWeapon;
      const fresh = createInitialWorldState(weapon);
      fresh.phase = 'playing';
      worldRef.current = fresh;
      keysPressedRef.current.clear();
      mouseDownRef.current = false;
      touchFiringRef.current = false;
      dashBufferTimerRef.current = 0;
      syncDocumentState('playing');
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setTrailerOpen(false);
      setAiLabOpen(false);
      setLeaderboardOpen(false);
      setDriveOpen(false);
      setHud((prev) => ({
        ...prev,
        phase: 'playing',
        score: 0,
        wave: 1,
        waveProgress: 0,
        hp: fresh.player.hp,
        maxHp: fresh.player.maxHp,
        combo: 1,
        kills: 0,
        dashReadyRatio: 1,
        weaponId: weapon,
        waveBanner: 'WAVE 01 開始',
        bossHpRatio: null,
        clearTimeSec: 0,
      }));
    },
    [selectedWeapon, syncDocumentState],
  );

  const togglePause = useCallback(() => {
    const w = worldRef.current;
    if (w.phase === 'playing') {
      w.phase = 'paused';
      keysPressedRef.current.clear();
      mouseDownRef.current = false;
      touchFiringRef.current = false;
      syncDocumentState('paused');
      setHud((prev) => ({ ...prev, phase: 'paused' }));
    } else if (w.phase === 'paused') {
      w.phase = 'playing';
      syncDocumentState('playing');
      setHud((prev) => ({ ...prev, phase: 'playing' }));
    }
  }, [syncDocumentState]);

  const returnToTitle = useCallback(() => {
    const fresh = createInitialWorldState(selectedWeapon);
    fresh.phase = 'title';
    worldRef.current = fresh;
    keysPressedRef.current.clear();
    mouseDownRef.current = false;
    touchFiringRef.current = false;
    syncDocumentState('title');
    setHud((prev) => ({
      ...prev,
      phase: 'title',
      score: 0,
      wave: 1,
      hp: 5,
      maxHp: 5,
      combo: 1,
      kills: 0,
      waveBanner: null,
      bossHpRatio: null,
    }));
  }, [selectedWeapon, syncDocumentState]);

  const equipWeapon = useCallback((weaponId: WeaponId) => {
    setSelectedWeapon(weaponId);
    worldRef.current.player.weaponId = weaponId;
    setHud((prev) => ({ ...prev, weaponId }));
  }, []);

  const cycleWeapon = useCallback(() => {
    const order: WeaponId[] = ['plasma', 'scatter', 'homing'];
    const idx = order.indexOf(worldRef.current.player.weaponId);
    const next = order[(idx + 1) % order.length];
    equipWeapon(next);
  }, [equipWeapon]);

  const handleRestoreFromDrive = useCallback(
    (save: StardustSaveData) => {
      const nextBest = Math.max(bestScoreRef.current, save.bestScore);
      bestScoreRef.current = nextBest;
      saveBestScore(nextBest);
      equipWeapon(save.selectedWeapon);
      setHud((prev) => ({
        ...prev,
        bestScore: nextBest,
        weaponId: save.selectedWeapon,
      }));
    },
    [equipWeapon],
  );

  // Boot ?autostart=1 and initial state
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      startNewGame('plasma', false);
    } else {
      syncDocumentState('title');
    }
  }, [startNewGame, syncDocumentState]);

  // Global keyboard & focus-loss hygiene
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (trailerOpen || aiLabOpen || leaderboardOpen || driveOpen) {
        if (e.key === 'Escape') {
          setTrailerOpen(false);
          setAiLabOpen(false);
          setLeaderboardOpen(false);
          setDriveOpen(false);
        }
        return;
      }

      const w = worldRef.current;
      const code = e.code;

      if (w.phase === 'title') {
        if (code === 'Enter' || code === 'Space') {
          e.preventDefault();
          startNewGame();
        }
        return;
      }

      if (code === 'Escape' || code === 'KeyP') {
        if (w.phase === 'playing' || w.phase === 'paused') {
          e.preventDefault();
          togglePause();
        }
        return;
      }

      if (code === 'KeyM') {
        setMuted((prev) => {
          const next = !prev;
          gameAudio.setMuted(next);
          return next;
        });
        return;
      }

      if (code === 'KeyT') {
        setTouchPadEnabled((prev) => !prev);
        return;
      }

      if (w.phase === 'playing') {
        usedPcRef.current = true;
        if (code === 'Digit1') equipWeapon('plasma');
        if (code === 'Digit2') equipWeapon('scatter');
        if (code === 'Digit3') equipWeapon('homing');

        if (!e.repeat && (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight')) {
          e.preventDefault();
          dashBufferTimerRef.current = 0.12;
        }
        keysPressedRef.current.add(code);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.code);
    };

    const clearInputs = () => {
      keysPressedRef.current.clear();
      mouseDownRef.current = false;
      touchFiringRef.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', clearInputs);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', clearInputs);
    };
  }, [
    aiLabOpen,
    driveOpen,
    equipWeapon,
    leaderboardOpen,
    startNewGame,
    togglePause,
    trailerOpen,
  ]);

  // Isolated 60fps Canvas Loop + ResizeObserver
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = mountRef.current;
    if (!canvas || !container) return;

    const resizeCanvas = () => {
      const rect = container.getBoundingClientRect();
      if (!touchPadManualOverrideRef.current && rect.width > 0) {
        setTouchPadEnabled(
          rect.width < 860 ||
            window.matchMedia('(pointer: coarse)').matches ||
            'ontouchstart' in window,
        );
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    resizeCanvas();
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let hudSyncAccum = 0;

    const frame = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;

      if (modalOpenRef.current) {
        rafId = requestAnimationFrame(frame);
        return;
      }

      const world = worldRef.current;
      const keys = keysPressedRef.current;

      let moveX = touchMoveRef.current.x;
      let moveY = touchMoveRef.current.y;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) moveY -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) moveY += 1;

      const dashJustPressed = dashBufferTimerRef.current > 0;
      if (dashJustPressed) {
        dashBufferTimerRef.current = 0;
      }

      const pointerWorld = pointerWorldRef.current;
      const hasExplicitAim = Boolean(pointerWorld && !touchFiringRef.current);
      const aimAngle = pointerWorld
        ? Math.atan2(pointerWorld.y - world.player.y, pointerWorld.x - world.player.x)
        : world.player.aimAngle;

      const prevPhase = world.phase;
      const sounds = stepWorldSimulation(
        world,
        {
          moveX,
          moveY,
          aimAngle,
          hasExplicitAim,
          firing: mouseDownRef.current || touchFiringRef.current,
          dashJustPressed,
        },
        rawDt,
      );

      gameAudio.playEvents(sounds);

      // Handle GameOver snapshot freeze
      if (prevPhase === 'playing' && world.phase === 'gameover') {
        if (world.score > bestScoreRef.current) {
          bestScoreRef.current = world.score;
          saveBestScore(world.score);
        }
        const deviceMode: DeviceControlMode =
          usedTouchRef.current && usedPcRef.current
            ? 'hybrid'
            : usedTouchRef.current
              ? 'touch'
              : 'pc';
        setRunSnapshot({
          score: world.score,
          wave: world.wave,
          kills: world.kills,
          weaponId: world.player.weaponId,
          deviceMode,
        });
        syncDocumentState('gameover');
        setHud({
          phase: 'gameover',
          score: Math.round(world.score),
          bestScore: Math.round(bestScoreRef.current),
          wave: world.wave,
          waveProgress: 1,
          hp: 0,
          maxHp: world.player.maxHp,
          combo: world.combo,
          kills: world.kills,
          dashReadyRatio: 1,
          weaponId: world.player.weaponId,
          waveBanner: null,
          bossHpRatio: null,
          clearTimeSec: Math.round(world.time),
        });
      }

      // Render Frame
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const rect = container.getBoundingClientRect();
        renderWorld(ctx, world, rect.width, rect.height, pointerWorldRef.current);
      }

      // Throttled HUD React sync (~15Hz or on discrete change)
      hudSyncAccum += rawDt;
      if (world.phase === 'playing' && hudSyncAccum >= 0.065) {
        hudSyncAccum = 0;
        const boss = world.enemies.find((e) => e.type === 'boss' && e.state !== 'dying');
        const total = Math.max(1, world.waveTotalToSpawn);
        const done = total - world.waveKillsRemaining;
        setHud({
          phase: world.phase,
          score: Math.round(world.score),
          bestScore: Math.max(Math.round(bestScoreRef.current), Math.round(world.score)),
          wave: world.wave,
          waveProgress: Math.min(1, Math.max(0, done / total)),
          hp: world.player.hp,
          maxHp: world.player.maxHp,
          combo: world.combo,
          kills: world.kills,
          dashReadyRatio:
            1 - world.player.dashCooldown / Math.max(0.1, world.player.dashMaxCooldown),
          weaponId: world.player.weaponId,
          waveBanner:
            world.waveBannerTimer > 0
              ? `WAVE ${String(world.wave).padStart(2, '0')} 接近中`
              : null,
          bossHpRatio: boss ? Math.max(0, boss.hp / boss.maxHp) : null,
          clearTimeSec: Math.round(world.time),
        });
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [syncDocumentState]);

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (e.pointerType === 'touch') {
      usedTouchRef.current = true;
    } else {
      usedPcRef.current = true;
    }
    const rect = canvas.getBoundingClientRect();
    pointerWorldRef.current = screenToWorldPoint(e.clientX, e.clientY, rect);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    gameAudio.unlock();
    if (worldRef.current.phase !== 'playing') return;
    if (e.pointerType === 'touch') {
      usedTouchRef.current = true;
      setTouchPadEnabled(true);
    } else {
      usedPcRef.current = true;
    }
    if (e.button === 2) {
      dashBufferTimerRef.current = 0.12;
      return;
    }
    const canvas = canvasRef.current;
    if (canvas) {
      pointerWorldRef.current = screenToWorldPoint(
        e.clientX,
        e.clientY,
        canvas.getBoundingClientRect(),
      );
    }
    mouseDownRef.current = true;
  };

  const handleCanvasPointerUp = () => {
    mouseDownRef.current = false;
  };

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#090D16] text-slate-100 select-none">
      {/* Isolated Full-Viewport Game Canvas */}
      <div ref={mountRef} className="absolute inset-0">
        <canvas
          ref={canvasRef}
          data-testid="game-canvas"
          onPointerMove={handleCanvasPointerMove}
          onPointerDown={handleCanvasPointerDown}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          onContextMenu={(e) => e.preventDefault()}
          className="block h-full w-full touch-none-surface cursor-crosshair"
        />
      </div>

      {/* TITLE SCREEN OVERLAY */}
      {hud.phase === 'title' && (
        <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between overflow-y-auto p-5 sm:p-10 lg:p-14">
          {/* Top-right compact utility bar */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pointer-events-auto">
            <button
              type="button"
              onClick={() => setDriveOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#121927]/90 px-3.5 py-2 text-xs font-bold text-slate-200 hover:border-cyan-400/60 hover:text-white transition-colors whitespace-nowrap"
            >
              <HardDrive className="h-4 w-4 text-cyan-400" />
              <span>Googleドライブ</span>
            </button>
            <button
              type="button"
              onClick={() => setLeaderboardOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#121927]/90 px-3.5 py-2 text-xs font-bold text-slate-200 hover:border-cyan-400/60 hover:text-white transition-colors whitespace-nowrap"
            >
              <Trophy className="h-4 w-4 text-amber-400" />
              <span>{user ? user.displayName || '記録' : 'ランキング・ログイン'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMuted((m) => {
                  const next = !m;
                  gameAudio.setMuted(next);
                  return next;
                });
              }}
              aria-label="音声のミュートを切り替え"
              className="rounded-lg border border-slate-700/80 bg-[#121927]/90 p-2 text-slate-300 hover:text-white transition-colors"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>

          {/* Left-third Title Lockup over calm negative space */}
          <div className="max-w-xl space-y-5 pointer-events-auto my-auto py-4">
            <div className="space-y-3">
              {/* Custom SVG Orbital Crest + Title */}
              <div className="flex items-center gap-3.5">
                <svg
                  viewBox="0 0 48 48"
                  className="h-11 w-11 shrink-0"
                  aria-hidden="true"
                >
                  <circle
                    cx="24"
                    cy="24"
                    r="21"
                    fill="#121927"
                    stroke="#22D3EE"
                    strokeWidth="2"
                  />
                  <path
                    d="M24 8 L35 34 L24 28 L13 34 Z"
                    fill="#F8FAFC"
                    stroke="#090D16"
                    strokeWidth="1.5"
                  />
                  <path d="M24 14 L28 24 L24 22 L20 24 Z" fill="#F59E0B" />
                </svg>
                <div className="text-xs font-medium text-slate-400 tracking-wide">
                  PC・タッチパネル両対応 軌道防衛アクション
                </div>
              </div>

              <h1 className="font-display text-3xl sm:text-5xl font-black tracking-tight text-white leading-[1.15]">
                <span className="block">星屑のアーク</span>
                <span className="block text-cyan-300">軌道防衛戦</span>
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-md">
                四方から迫る防衛ドローンと狙撃衛星を、軽快なフェーズダッシュと3種の兵器モジュールで迎撃する60fps軌道シューティング。
              </p>
            </div>

            {/* Weapon Selection */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-400">出撃兵器を選択</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {WEAPON_OPTIONS.map((w) => {
                  const active = selectedWeapon === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => equipWeapon(w.id)}
                      className={`rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-cyan-400 bg-cyan-500/15 text-white'
                          : 'border-slate-700/80 bg-[#121927]/85 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="text-xs font-bold whitespace-nowrap">{w.name}</div>
                      <div className="mt-0.5 text-[11px] text-slate-400 truncate">
                        {w.role}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Primary & Secondary CTAs (<= 3 menu actions) */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={() => startNewGame()}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-6 py-3.5 text-base font-black text-slate-950 hover:bg-amber-400 active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>ゲーム開始</span>
              </button>

              <button
                type="button"
                onClick={() => setTrailerOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-600 bg-[#161F30]/95 px-4 py-3.5 text-sm font-bold text-slate-100 hover:border-cyan-400 transition-colors whitespace-nowrap"
              >
                <Film className="h-4 w-4 text-cyan-400" />
                <span>紹介ムービー</span>
              </button>

              <button
                type="button"
                onClick={() => setAiLabOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-600 bg-[#161F30]/95 px-4 py-3.5 text-sm font-bold text-slate-100 hover:border-amber-400 transition-colors whitespace-nowrap"
              >
                <Search className="h-4 w-4 text-amber-400" />
                <span>AI戦術ラボ</span>
              </button>
            </div>
          </div>

          {/* Single flat control-hint line */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              PC: WASD移動 · マウス照準/射撃 · Spaceダッシュ · P一時停止 ｜ タッチ:
              左スティック移動 · 右ボタン射撃/回避
            </span>
            {hud.bestScore > 0 && (
              <span className="font-mono-tabular text-slate-300">
                BEST {hud.bestScore.toLocaleString()}
              </span>
            )}
          </div>
        </div>
      )}

      {/* GAMEPLAY HUD OVERLAY (pointer-events: none wrapper, >= 85% unobstructed playfield) */}
      {hud.phase !== 'title' && (
        <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 w-full">
            {/* Top-Left: Vitality Pips + Weapon Slots */}
            <div className="space-y-1.5 sm:space-y-2.5 min-w-0">
              <div className="flex items-center gap-1 sm:gap-1.5" aria-label={`耐久力 ${hud.hp} / ${hud.maxHp}`}>
                {Array.from({ length: hud.maxHp }).map((_, idx) => {
                  const filled = idx < hud.hp;
                  const low = hud.hp <= 2 && filled;
                  return (
                    <svg key={idx} viewBox="0 0 24 24" className="h-5 w-5 sm:h-6 sm:w-6">
                      <polygon
                        points="12,2 21,8 18,21 6,21 3,8"
                        fill={filled ? (low ? '#EF4444' : '#22D3EE') : '#0F1624'}
                        stroke={filled ? '#E2E8F0' : '#475569'}
                        strokeWidth="2"
                      />
                    </svg>
                  );
                })}
                <span className="ml-1 font-mono-tabular text-[11px] sm:text-xs font-bold text-slate-300 hud-stroke-text whitespace-nowrap">
                  {hud.hp}/{hud.maxHp}
                </span>
              </div>

              <div className="pointer-events-auto hidden sm:flex items-center gap-1.5">
                {WEAPON_OPTIONS.map((w) => {
                  const active = hud.weaponId === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        equipWeapon(w.id);
                      }}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-bold transition-colors whitespace-nowrap ${
                        active
                          ? 'border-cyan-400 bg-cyan-500/25 text-white'
                          : 'border-slate-700/80 bg-[#121927]/85 text-slate-400 hover:text-white'
                      }`}
                    >
                      [{w.keyHint}] {w.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Top-Center: Wave & Boss Bar */}
            <div className="order-3 sm:order-2 w-full sm:w-auto flex flex-col items-center gap-1">
              <div className="text-[11px] sm:text-xs font-bold tracking-wider text-amber-400 hud-stroke-text font-mono-tabular whitespace-nowrap">
                WAVE {String(hud.wave).padStart(2, '0')} · 撃破 {hud.kills}
              </div>
              {hud.bossHpRatio !== null && (
                <div className="w-48 sm:w-56 space-y-1">
                  <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden border border-slate-700">
                    <div
                      className="h-full bg-orange-500 transition-transform duration-100 origin-left"
                      style={{ transform: `scaleX(${hud.bossHpRatio})` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Top-Right: Score + Utility Buttons */}
            <div className="order-2 sm:order-3 flex items-center gap-2 sm:gap-3 ml-auto sm:ml-0">
              <div className="text-right">
                <div
                  data-testid="hud-score"
                  className="font-mono-tabular text-xl sm:text-3xl font-bold text-white leading-none hud-stroke-text"
                >
                  {hud.score.toLocaleString()}
                </div>
                <div className="mt-0.5 font-mono-tabular text-[10px] sm:text-xs font-bold text-cyan-300 hud-stroke-text">
                  x{hud.combo.toFixed(2)}
                </div>
              </div>

              <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5">
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="タッチ操作パネルの表示切替"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    touchPadManualOverrideRef.current = true;
                    setTouchPadEnabled((v) => !v);
                  }}
                  className={`rounded-lg border p-2 transition-colors ${
                    touchPadEnabled
                      ? 'border-cyan-400 bg-cyan-500/25 text-cyan-200'
                      : 'border-slate-700/80 bg-[#121927]/90 text-slate-300 hover:text-white'
                  }`}
                >
                  <Gamepad2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="ミュート切替"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setMuted((m) => {
                      const next = !m;
                      gameAudio.setMuted(next);
                      return next;
                    });
                  }}
                  className="rounded-lg border border-slate-700/80 bg-[#121927]/90 p-2 text-slate-300 hover:text-white transition-colors"
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="一時停止"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    togglePause();
                  }}
                  className="rounded-lg border border-slate-700/80 bg-[#121927]/90 p-2 text-slate-300 hover:text-white transition-colors"
                >
                  <Pause className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Transient Wave Banner */}
          {hud.waveBanner && hud.phase === 'playing' && (
            <div className="mx-auto my-auto text-center">
              <div className="font-display text-2xl sm:text-4xl font-black tracking-wider text-amber-400 hud-stroke-text">
                {hud.waveBanner}
              </div>
            </div>
          )}

          {/* Bottom-center subtle dash bar on desktop */}
          {!touchPadEnabled && hud.phase === 'playing' && (
            <div className="mx-auto flex items-center gap-2 text-xs text-slate-300 hud-stroke-text">
              <span className="font-bold text-amber-300">DASH [Space]</span>
              <div className="h-1.5 w-24 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-400 origin-left"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.dashReadyRatio))})` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* TOUCH CONTROLS OVERLAY */}
      {hud.phase === 'playing' && (
        <TouchControlsOverlay
          visible={touchPadEnabled}
          weaponId={hud.weaponId}
          dashReadyRatio={hud.dashReadyRatio}
          onMoveVector={(x, y) => {
            usedTouchRef.current = true;
            touchMoveRef.current = { x, y };
          }}
          onFireChange={(firing) => {
            usedTouchRef.current = true;
            gameAudio.unlock();
            touchFiringRef.current = firing;
          }}
          onDashPress={() => {
            usedTouchRef.current = true;
            gameAudio.unlock();
            dashBufferTimerRef.current = 0.12;
          }}
          onCycleWeapon={() => {
            usedTouchRef.current = true;
            cycleWeapon();
          }}
        />
      )}

      {/* PAUSE MODAL */}
      {hud.phase === 'paused' && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="一時停止メニュー"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-700 bg-[#121927] p-6 space-y-5 shadow-2xl">
            <h2 className="font-display text-2xl font-black text-white">一時停止</h2>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="rounded-lg bg-[#0F1624] border border-slate-800 p-3">
                <div className="text-[11px] text-slate-400">現在スコア</div>
                <div className="font-mono-tabular text-lg font-bold text-cyan-300">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div className="rounded-lg bg-[#0F1624] border border-slate-800 p-3">
                <div className="text-[11px] text-slate-400">到達ウェーブ</div>
                <div className="font-mono-tabular text-lg font-bold text-amber-400">
                  WAVE {hud.wave}
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={togglePause}
                className="w-full rounded-lg bg-amber-500 py-2.5 text-sm font-black text-slate-950 hover:bg-amber-400"
              >
                ゲームを再開
              </button>
              <button
                type="button"
                onClick={() => startNewGame()}
                className="w-full rounded-lg border border-slate-600 bg-slate-800 py-2.5 text-sm font-bold text-slate-100 hover:bg-slate-700"
              >
                最初からやり直す
              </button>
              <button
                type="button"
                onClick={() => setAiLabOpen(true)}
                className="w-full rounded-lg border border-slate-700 bg-[#161F30] py-2.5 text-sm font-bold text-cyan-300 hover:border-cyan-400"
              >
                AI戦術ラボを開く
              </button>
              <button
                type="button"
                onClick={() => setDriveOpen(true)}
                className="w-full rounded-lg border border-slate-700 bg-[#161F30] py-2.5 text-sm font-bold text-emerald-300 hover:border-emerald-400"
              >
                Googleドライブに保存・管理
              </button>
              <button
                type="button"
                onClick={returnToTitle}
                className="w-full rounded-lg py-2 text-xs font-bold text-slate-400 hover:text-white"
              >
                タイトル画面へ戻る
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER MODAL */}
      {hud.phase === 'gameover' && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="作戦終了リザルト"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-[#121927] p-6 space-y-5 shadow-2xl">
            <div className="space-y-1">
              <div className="text-xs font-bold text-rose-400">MISSION ENDED</div>
              <h2 className="font-display text-2xl font-black text-white">防衛戦リザルト</h2>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-lg bg-[#0F1624] border border-slate-800 p-3">
                <div className="text-[11px] text-slate-400">スコア</div>
                <div className="font-mono-tabular text-lg font-bold text-cyan-300">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div className="rounded-lg bg-[#0F1624] border border-slate-800 p-3">
                <div className="text-[11px] text-slate-400">到達Wave</div>
                <div className="font-mono-tabular text-lg font-bold text-amber-400">
                  {hud.wave}
                </div>
              </div>
              <div className="rounded-lg bg-[#0F1624] border border-slate-800 p-3">
                <div className="text-[11px] text-slate-400">撃破数</div>
                <div className="font-mono-tabular text-lg font-bold text-slate-100">
                  {hud.kills}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={() => startNewGame()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 py-3 text-sm font-black text-slate-950 hover:bg-amber-400"
              >
                <RotateCcw className="h-4 w-4" />
                <span>もう一度出撃</span>
              </button>
              <button
                type="button"
                onClick={() => setLeaderboardOpen(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/15 py-2.5 text-sm font-bold text-cyan-200 hover:bg-cyan-500/25"
              >
                <Trophy className="h-4 w-4" />
                <span>クラウド記録・ランキングに登録</span>
              </button>
              <button
                type="button"
                onClick={() => setDriveOpen(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 py-2.5 text-sm font-bold text-emerald-200 hover:bg-emerald-500/25"
              >
                <HardDrive className="h-4 w-4" />
                <span>Googleドライブにセーブ保存</span>
              </button>
              <button
                type="button"
                onClick={returnToTitle}
                className="w-full rounded-lg py-2 text-xs font-bold text-slate-400 hover:text-white"
              >
                タイトル画面へ戻る
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALS */}
      <IntroTrailerModal
        open={trailerOpen}
        onClose={() => setTrailerOpen(false)}
        onStartGame={() => startNewGame()}
        onSaveVideoToDrive={(blob) => {
          setPendingDriveVideoBlob(blob);
          setTrailerOpen(false);
          setDriveOpen(true);
        }}
      />

      <AiProxyModal
        open={aiLabOpen}
        onClose={() => setAiLabOpen(false)}
        currentWeapon={selectedWeapon}
        onEquipWeapon={equipWeapon}
        stats={{ score: hud.score, wave: hud.wave, kills: hud.kills }}
      />

      <LeaderboardModal
        open={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        user={user}
        latestRun={runSnapshot}
      />

      <GoogleDriveModal
        open={driveOpen}
        onClose={() => setDriveOpen(false)}
        user={user}
        gameSnapshot={{
          bestScore: hud.bestScore,
          selectedWeapon,
          lastScore: runSnapshot?.score ?? hud.score,
          lastWave: runSnapshot?.wave ?? hud.wave,
          lastKills: runSnapshot?.kills ?? hud.kills,
        }}
        pendingVideoBlob={pendingDriveVideoBlob}
        onClearPendingVideo={() => setPendingDriveVideoBlob(null)}
        onRestoreSave={handleRestoreFromDrive}
      />
    </div>
  );
}
