import React, { useEffect, useRef, useState } from 'react';
import theDemonRaw from './data/the_demon.json';
import { AudioManager } from './engine/audioManager';
import { INTERNAL_H, INTERNAL_W } from './engine/config';
import { PostFX } from './engine/postfx';
import { SaveManager } from './engine/saveManager';
import { SettingsManager } from './engine/settingsManager';
import { StoryDirector, type StorySnapshot } from './engine/storyDirector';
import type { StoryData } from './engine/storyRuntime';
import { TransitionManager } from './engine/transitionManager';
import { CreditsMenuScene, MainMenuScene, SettingsMenuScene } from './ui/menus';
import { StoryOverlay } from './ui/StoryOverlay';

type ScreenMode = 'main' | 'settings' | 'credits' | 'story' | 'exited';

const STORY_DATA = theDemonRaw as unknown as StoryData;

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<ScreenMode>('main');
  const modeRef = useRef<ScreenMode>('main');
  const [storySnapshot, setStorySnapshot] = useState<StorySnapshot | null>(null);
  const [audioMuted, setAudioMuted] = useState(false);

  const directorRef = useRef<StoryDirector | null>(null);
  const audioRef = useRef<AudioManager | null>(null);
  const reenterRef = useRef<(() => void) | null>(null);

  const mouseRef = useRef({ x: INTERNAL_W / 2, y: INTERNAL_H / 2 });

  const handleToggleMute = () => {
    const audio = audioRef.current;
    if (!audio) return;
    void audio.unlock();
    const muted = audio.toggleMute();
    setAudioMuted(muted);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const settings = new SettingsManager();
    const saves = new SaveManager();
    const audio = new AudioManager(settings.data);
    audioRef.current = audio;

    const postfx = new PostFX();
    const transitions = new TransitionManager();

    postfx.reducedMotion = Boolean(settings.data.reduced_motion);
    postfx.onGlitch = () => audio.play('static', 0.28);

    void audio.preload();

    const switchMode = (next: ScreenMode) => {
      modeRef.current = next;
      setMode(next);
    };

    const startStory = (loadSave: boolean) => {
      if (transitions.blocking) return;
      audio.fadeOutAll(700);
      transitions.start(
        () => {
          const director = new StoryDirector(
            STORY_DATA,
            loadSave,
            audio,
            postfx,
            transitions,
            saves,
            () => {
              directorRef.current = null;
              setStorySnapshot(null);
              mainMenu.onEnter();
              switchMode('main');
            },
            () => {
              setStorySnapshot(director.snapshot());
            },
            () => {
              startStory(false);
            },
          );
          directorRef.current = director;
          director.onEnter();
          setStorySnapshot(director.snapshot());
          switchMode('story');
        },
        { out: 0.65, inn: 0.85, style: 'iris_collapse' },
      );
    };

    const callbacks = {
      onNewGame: () => startStory(false),
      onContinue: () => startStory(true),
      onSettings: () => {
        if (transitions.blocking) return;
        transitions.start(
          () => {
            settingsMenu.onEnter();
            switchMode('settings');
          },
          { out: 0.35, inn: 0.45, style: 'fade' },
        );
      },
      onCredits: () => {
        if (transitions.blocking) return;
        transitions.start(
          () => {
            creditsMenu.onEnter();
            switchMode('credits');
          },
          { out: 0.35, inn: 0.45, style: 'fade' },
        );
      },
      onExit: () => {
        if (transitions.blocking) return;
        audio.fadeOutAll(750);
        transitions.start(
          () => {
            directorRef.current = null;
            setStorySnapshot(null);
            switchMode('exited');
          },
          { out: 0.55, inn: 0.55, style: 'phosphor_burn' },
        );
      },
      onBack: () => {
        if (transitions.blocking) return;
        postfx.reducedMotion = Boolean(settings.data.reduced_motion);
        transitions.start(
          () => {
            mainMenu.onEnter();
            switchMode('main');
          },
          { out: 0.35, inn: 0.45, style: 'fade' },
        );
      },
    };

    const mainMenu = new MainMenuScene(audio, saves, callbacks);
    const settingsMenu = new SettingsMenuScene(audio, settings, callbacks);
    const creditsMenu = new CreditsMenuScene(audio, callbacks);

    reenterRef.current = () => {
      if (transitions.blocking) return;
      void audio.unlock();
      transitions.start(
        () => {
          mainMenu.onEnter();
          switchMode('main');
        },
        { out: 0.35, inn: 0.65, style: 'fade' },
      );
    };

    mainMenu.onEnter();
    transitions.fadeInFromBlack(1.4, 'fade');

    const toCanvasCoords = (clientX: number, clientY: number): [number, number] => {
      const rect = canvas.getBoundingClientRect();
      const x = ((clientX - rect.left) / Math.max(1, rect.width)) * INTERNAL_W;
      const y = ((clientY - rect.top) / Math.max(1, rect.height)) * INTERNAL_H;
      return [x, y];
    };

    const unlockAudio = () => {
      void audio.unlock();
    };

    const activeMenu = () => {
      if (modeRef.current === 'settings') return settingsMenu;
      if (modeRef.current === 'credits') return creditsMenu;
      return mainMenu;
    };

    const onPointerMove = (e: PointerEvent) => {
      const [x, y] = toCanvasCoords(e.clientX, e.clientY);
      mouseRef.current = { x, y };
      if (modeRef.current !== 'story' && modeRef.current !== 'exited') {
        activeMenu().handlePointerMove(x, y);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      unlockAudio();
      const [x, y] = toCanvasCoords(e.clientX, e.clientY);
      mouseRef.current = { x, y };
      if (modeRef.current !== 'story' && modeRef.current !== 'exited' && !transitions.blocking) {
        activeMenu().handleClick(x, y);
      }
    };

    const onPointerUp = () => {
      if (modeRef.current !== 'story' && modeRef.current !== 'exited') {
        activeMenu().handlePointerUp();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      unlockAudio();
      if (transitions.blocking) return;
      if (e.key === 'm' || e.key === 'M') {
        const muted = audio.toggleMute();
        setAudioMuted(muted);
        return;
      }
      if (e.key === 'F5' || e.key === ' ') {
        e.preventDefault();
      }
      if (modeRef.current === 'exited') {
        if (e.key === 'Enter' || e.key === ' ') {
          reenterRef.current?.();
        }
        return;
      }
      if (modeRef.current === 'story') {
        directorRef.current?.handleKey(e.key);
      } else {
        activeMenu().handleKey(e.key);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const mx = mouseRef.current.x;
      const my = mouseRef.current.y;

      postfx.reducedMotion = Boolean(settings.data.reduced_motion);
      audio.update(dt);
      transitions.update(dt);
      postfx.update(dt);

      ctx.clearRect(0, 0, INTERNAL_W, INTERNAL_H);

      if (modeRef.current === 'exited') {
        ctx.fillStyle = '#030304';
        ctx.fillRect(0, 0, INTERNAL_W, INTERNAL_H);
      } else if (modeRef.current === 'story' && directorRef.current) {
        directorRef.current.update(dt, mx, my);
        directorRef.current.draw(ctx);
      } else {
        const menu = activeMenu();
        menu.update(dt, mx, my);
        menu.draw(ctx);
      }

      postfx.apply(ctx);
      transitions.draw(ctx);

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      audio.fadeOutAll(150);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <main className="flex h-screen w-screen items-center justify-center bg-black overflow-hidden">
      <div
        className={`relative w-full max-h-screen max-w-[177.78vh] aspect-video bg-[#040406] shadow-[0_0_80px_rgba(0,0,0,0.95)] ${
          mode === 'story' ? 'cursor-crosshair' : ''
        }`}
      >
        <canvas
          ref={canvasRef}
          width={INTERNAL_W}
          height={INTERNAL_H}
          className="block h-full w-full"
        />

        {mode === 'story' && directorRef.current && storySnapshot && (
          <StoryOverlay
            director={directorRef.current}
            snapshot={storySnapshot}
            audioMuted={audioMuted}
            onToggleMute={handleToggleMute}
          />
        )}

        {mode === 'exited' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75 px-8 text-center">
            <h1 className="font-['Cinzel',Georgia,serif] text-3xl tracking-[0.28em] text-[#dfd6c7] uppercase">
              HOLLOW WARD SEALED
            </h1>
            <p className="mt-3 max-w-md font-['EB_Garamond',Georgia,serif] text-lg italic text-[#9c9487]">
              Your case remains saved on this terminal. You may close this window or return inside.
            </p>
            <button
              type="button"
              onClick={() => reenterRef.current?.()}
              className="mt-7 border border-[#96221e]/70 bg-[#5e1212]/25 px-7 py-2.5 font-['Cinzel',Georgia,serif] text-sm tracking-[0.22em] text-[#ece3d5] transition-colors hover:border-[#cc3932] hover:bg-[#821919]/40"
            >
              RETURN TO MAIN MENU
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
