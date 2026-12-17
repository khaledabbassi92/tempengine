import { useEffect, useRef, useState } from 'react';
import storyJson from './data/the_demon.json';
import { AudioManager } from './engine/audioManager';
import { INTERNAL_H as H, INTERNAL_W as W } from './engine/config';
import { PostFX } from './engine/postfx';
import { SaveManager } from './engine/saveManager';
import { SettingsManager } from './engine/settingsManager';
import { StoryDirector, type StorySnapshot } from './engine/storyDirector';
import type { StoryData } from './engine/storyRuntime';
import { TransitionManager } from './engine/transitionManager';
import { AtmosphereBackdrop } from './ui/menuBackground';
import {
  type CanvasMenuScene,
  CreditsMenuScene,
  MainMenuScene,
  type SceneCallbacks,
  SettingsMenuScene,
} from './ui/menus';
import { StoryOverlay } from './ui/StoryOverlay';

type AppMode = 'boot' | 'menu' | 'story' | 'quit';

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [mode, setMode] = useState<AppMode>('boot');
  const [bootText, setBootText] = useState('waking something up');
  const [bootProgress, setBootProgress] = useState(0);
  const [storySnap, setStorySnap] = useState<StorySnapshot | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  const runtimeRef = useRef<{
    settings: SettingsManager;
    saves: SaveManager;
    audio: AudioManager;
    postfx: PostFX;
    transitions: TransitionManager;
    backdrop: AtmosphereBackdrop;
    menuScene: CanvasMenuScene | null;
    storyDirector: StoryDirector | null;
    mode: AppMode;
    mouseX: number;
    mouseY: number;
  } | null>(null);

  useEffect(() => {
    const settings = new SettingsManager();
    const saves = new SaveManager();
    const audio = new AudioManager(settings.data);
    const postfx = new PostFX();
    const transitions = new TransitionManager();
    const backdrop = new AtmosphereBackdrop(audio);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const initialReduced = Boolean(settings.data.reduced_motion || prefersReduced);
    postfx.reducedMotion = initialReduced;
    setReducedMotion(initialReduced);

    postfx.onGlitch = () => {
      audio.play('static', 0.24, -0.3 + Math.random() * 0.6);
    };

    const state = {
      settings,
      saves,
      audio,
      postfx,
      transitions,
      backdrop,
      menuScene: null as CanvasMenuScene | null,
      storyDirector: null as StoryDirector | null,
      mode: 'boot' as AppMode,
      mouseX: W * 0.6,
      mouseY: H * 0.5,
    };
    runtimeRef.current = state;

    const applyFullscreen = (fs: boolean) => {
      const el = containerRef.current ?? document.documentElement;
      if (fs) {
        el.requestFullscreen?.().catch(() => {});
      } else if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    };

    const callbacks: SceneCallbacks = {
      onNewGame: () => startStory(false),
      onContinue: () => startStory(true),
      onSettings: () => changeMenu(() => new SettingsMenuScene(audio, settings, callbacks)),
      onCredits: () => changeMenu(() => new CreditsMenuScene(audio, callbacks)),
      onMainMenu: () => changeMenu(() => new MainMenuScene(audio, saves, callbacks), 0.45, 0.65),
      onQuit: () => {
        audio.fadeOutAll(900);
        transitions.start(
          () => {
            state.mode = 'quit';
            state.menuScene = null;
            setMode('quit');
          },
          { out: 0.9, inn: 0.4, style: 'phosphor_burn' },
        );
      },
      onApplyFullscreen: applyFullscreen,
    };

    function changeMenu(factory: () => CanvasMenuScene, out = 0.35, inn = 0.55) {
      transitions.start(
        () => {
          postfx.reducedMotion = Boolean(settings.data.reduced_motion || prefersReduced);
          setReducedMotion(postfx.reducedMotion);
          const next = factory();
          state.menuScene = next;
          state.storyDirector = null;
          state.mode = 'menu';
          setStorySnap(null);
          setMode('menu');
          next.onEnter();
        },
        { out, inn, style: 'fade' },
      );
    }

    function startStory(loaded: boolean) {
      audio.fadeOutAll(900);
      if (!loaded) postfx.triggerGlitch(0.28, 0.9);
      transitions.start(
        () => {
          const director = new StoryDirector(
            storyJson as unknown as StoryData,
            loaded,
            audio,
            postfx,
            transitions,
            saves,
            () => {
              state.storyDirector = null;
              const menu = new MainMenuScene(audio, saves, callbacks);
              state.menuScene = menu;
              state.mode = 'menu';
              setStorySnap(null);
              setMode('menu');
              menu.onEnter();
            },
            () => {
              if (state.storyDirector) {
                setStorySnap(state.storyDirector.snapshot());
              }
            },
          );
          state.storyDirector = director;
          state.menuScene = null;
          state.mode = 'story';
          setMode('story');
          director.onEnter();
          setStorySnap(director.snapshot());
        },
        { out: 0.9, inn: 1.1, style: loaded ? 'fade' : 'vhs_tear' },
      );
    }

    // Preload procedural WAV assets, then enter Main Menu
    let cancelled = false;
    (async () => {
      await audio.preload((_name, idx, total) => {
        if (cancelled) return;
        const frac = total > 0 ? idx / total : 1;
        setBootProgress(frac);
        if (frac > 0.7) setBootText('listening in the hall');
      });
      if (cancelled) return;
      setBootProgress(1);

      const main = new MainMenuScene(audio, saves, callbacks);
      state.menuScene = main;
      state.mode = 'menu';
      setMode('menu');
      main.onEnter();
      transitions.fadeInFromBlack(2.0, 'fade');
    })();

    // Main animation loop
    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        audio.update(dt);
        transitions.update(dt);

        if (state.mode === 'menu' && state.menuScene) {
          state.menuScene.update(dt);
          if (state.menuScene.usesBackdrop) {
            backdrop.update(dt, state.mouseX, state.mouseY);
            postfx.light = backdrop.lightLevel;
            backdrop.draw(ctx);
          } else {
            postfx.light = 1.0;
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, W, H);
          }
          state.menuScene.draw(ctx);
        } else if (state.mode === 'story' && state.storyDirector) {
          postfx.light = 1.0;
          state.storyDirector.update(dt, state.mouseX, state.mouseY);
          state.storyDirector.draw(ctx);
        } else {
          ctx.fillStyle = '#020203';
          ctx.fillRect(0, 0, W, H);
        }

        postfx.update(dt);
        postfx.apply(ctx);
        transitions.draw(ctx);
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    // Global keyboard handler
    const onKeyDown = (e: KeyboardEvent) => {
      audio.unlock();
      if (e.key === 'F11') {
        e.preventDefault();
        settings.data.fullscreen = !settings.data.fullscreen;
        settings.save();
        applyFullscreen(settings.data.fullscreen);
        return;
      }
      if (e.key === 'F5') e.preventDefault();

      if (state.mode === 'quit') {
        const menu = new MainMenuScene(audio, saves, callbacks);
        state.menuScene = menu;
        state.mode = 'menu';
        setMode('menu');
        menu.onEnter();
        transitions.fadeInFromBlack(1.4, 'fade');
        return;
      }

      if (transitions.blocking) return;
      if (state.mode === 'menu' && state.menuScene) {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
          e.preventDefault();
        }
        state.menuScene.handleKey(e.key);
      } else if (state.mode === 'story' && state.storyDirector) {
        if (['ArrowUp', 'ArrowDown', ' '].includes(e.key)) {
          e.preventDefault();
        }
        state.storyDirector.handleKey(e.key);
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      audio.fadeOutAll(100);
    };
  }, []);

  const toInternal = (clientX: number, clientY: number): [number, number] => {
    const canvas = canvasRef.current;
    if (!canvas) return [W / 2, H / 2];
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * W;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * H;
    return [x, y];
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rt = runtimeRef.current;
    if (!rt) return;
    const [px, py] = toInternal(e.clientX, e.clientY);
    rt.mouseX = px;
    rt.mouseY = py;
    if (rt.mode === 'menu' && rt.menuScene && !rt.transitions.blocking) {
      rt.menuScene.handleMouseMove(px, py);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rt = runtimeRef.current;
    if (!rt) return;
    rt.audio.unlock();
    const [px, py] = toInternal(e.clientX, e.clientY);
    rt.mouseX = px;
    rt.mouseY = py;

    if (rt.mode === 'quit') {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      return;
    }

    if (rt.mode === 'menu' && rt.menuScene && !rt.transitions.blocking) {
      rt.menuScene.handleMouseDown(px, py);
    }
  };

  const handlePointerUp = () => {
    const rt = runtimeRef.current;
    if (!rt) return;
    if (rt.mode === 'menu' && rt.menuScene) {
      rt.menuScene.handleMouseUp();
    }
  };

  return (
    <div
      ref={containerRef}
      className="w-screen h-screen bg-black flex items-center justify-center overflow-hidden"
    >
      {/* 16:9 Letterboxed Stage */}
      <div
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        className="relative aspect-video w-full max-w-full max-h-full"
        style={{
          width: 'min(100vw, calc(100vh * 16 / 9))',
          height: 'min(100vh, calc(100vw * 9 / 16))',
        }}
      >
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          className="block w-full h-full"
        />

        {mode === 'boot' && (
          <div className="absolute inset-0 bg-black flex flex-col items-center justify-center gap-3 pointer-events-none">
            <span
              className="text-xs tracking-[0.28em] text-[#8d857b] uppercase"
              style={{ fontFamily: '"IBM Plex Mono", monospace' }}
            >
              {bootText}
            </span>
            <div className="w-60 h-[2px] bg-[#1a1816] overflow-hidden">
              <div
                className="h-full bg-[#9a2222] transition-all duration-150"
                style={{ width: `${Math.round(bootProgress * 100)}%` }}
              />
            </div>
          </div>
        )}

        {mode === 'story' && storySnap && (
          <StoryOverlay
            snapshot={storySnap}
            reducedMotion={reducedMotion}
            onSelectChoice={(idx) => runtimeRef.current?.storyDirector?.selectChoice(idx)}
            onChoose={(idx) => runtimeRef.current?.storyDirector?.choose(idx)}
            onSkipReveal={() => runtimeRef.current?.storyDirector?.skipReveal()}
            onSave={() => runtimeRef.current?.storyDirector?.saveNow()}
            onExitMenu={() => runtimeRef.current?.storyDirector?.exitToMenu()}
            onClearHover={() => runtimeRef.current?.storyDirector?.clearHover()}
          />
        )}

        {mode === 'quit' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 cursor-pointer">
            <p
              className="text-sm tracking-[0.24em] text-[#7a7268] uppercase"
              style={{ fontFamily: '"Cinzel", Georgia, serif' }}
            >
              Signal lost
            </p>
            <p
              className="text-xs tracking-[0.18em] text-[#4e4842] uppercase"
              style={{ fontFamily: '"IBM Plex Mono", monospace' }}
            >
              Click or press any key to wake
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
