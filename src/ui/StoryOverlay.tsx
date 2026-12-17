import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, RotateCcw, Save, X } from 'lucide-react';
import type { StorySnapshot } from '../engine/storyDirector';

interface StoryOverlayProps {
  snapshot: StorySnapshot;
  reducedMotion: boolean;
  onSelectChoice: (idx: number) => void;
  onChoose: (idx: number) => void;
  onSkipReveal: () => void;
  onSave: () => void;
  onExitMenu: () => void;
  onClearHover: () => void;
}

const STATIC_GLYPHS = '░▒▓█╳╱╲';

function formatItemName(raw: string): string {
  return raw.replace(/_/g, ' ');
}

export const StoryOverlay: React.FC<StoryOverlayProps> = ({
  snapshot,
  reducedMotion,
  onSelectChoice,
  onChoose,
  onSkipReveal,
  onSave,
  onExitMenu,
  onClearHover,
}) => {
  const [logOpen, setLogOpen] = useState(false);
  const [tick, setTick] = useState(0);

  const { scene, state, choices, threat, reveal, selectedChoice, hoverWhisper, subliminalText, savedFlash } =
    snapshot;

  const textFx = scene.presentation?.textFx;
  const fullText = scene.text ?? '';
  const visibleCount = Math.floor(fullText.length * reveal);

  // Periodic subtle flicker for corruptWords / signal_decode
  useEffect(() => {
    if (reducedMotion) return;
    if (reveal >= 1 && !textFx?.corruptWords?.length) return;
    const id = window.setInterval(() => setTick((t) => (t + 1) % 60), 95);
    return () => window.clearInterval(id);
  }, [reveal, textFx?.corruptWords?.length, reducedMotion]);

  const renderedProse = useMemo(() => {
    const slice = fullText.slice(0, visibleCount);
    const words = slice.split(/(\s+)/);
    const corruptList = textFx?.corruptWords ?? [];
    const pulseList = textFx?.pulseWords ?? [];

    const elements: React.ReactNode[] = words.map((token, idx) => {
      const clean = token.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      const isPulse = clean && pulseList.some((w) => w.toLowerCase() === clean);
      const isCorrupt =
        clean &&
        !reducedMotion &&
        corruptList.some((w) => w.toLowerCase() === clean) &&
        tick % 19 === 0;

      if (isCorrupt) {
        const scrambled = token
          .split('')
          .map((c, ci) => (/[a-zA-Z]/.test(c) ? STATIC_GLYPHS[(tick + ci) % STATIC_GLYPHS.length] : c))
          .join('');
        return (
          <span key={idx} className="text-red-500 tracking-wider">
            {scrambled}
          </span>
        );
      }
      if (isPulse) {
        return (
          <span key={idx} className="text-red-300/95">
            {token}
          </span>
        );
      }
      return <React.Fragment key={idx}>{token}</React.Fragment>;
    });

    if (reveal < 1 && textFx?.mode === 'signal_decode' && !reducedMotion) {
      const tailLen = Math.min(4, fullText.length - visibleCount);
      let tail = '';
      for (let i = 0; i < tailLen; i++) {
        tail += STATIC_GLYPHS[(tick + i * 3) % STATIC_GLYPHS.length];
      }
      if (tail) {
        elements.push(
          <span key="decode-tail" className="text-red-400/60 font-mono text-base">
            {tail}
          </span>,
        );
      }
    }

    return elements;
  }, [fullText, visibleCount, reveal, textFx, tick, reducedMotion]);

  const ending = scene.ending;
  const locationLabel = scene.presentation?.locationLabel;
  const fear = Math.floor(state.variables.fear ?? 0);

  return (
    <div
      className="absolute inset-0 flex flex-col justify-between pointer-events-none"
      style={{ padding: '18px 36px 22px' }}
    >
      {/* Top Clinical HUD Bar */}
      <header className="pointer-events-auto flex items-center justify-between gap-6 border-b border-white/10 bg-black/75 backdrop-blur-[2px] px-5 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="text-sm tracking-[0.22em] text-[#d7cfc2] uppercase whitespace-nowrap shrink-0"
            style={{ fontFamily: '"Cinzel", Georgia, serif' }}
          >
            {snapshot.storyTitle}
          </span>
          {locationLabel && (
            <>
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <span
                className="text-xs tracking-[0.16em] text-[#9e9386] uppercase truncate"
                style={{ fontFamily: '"IBM Plex Mono", monospace' }}
              >
                {locationLabel}
              </span>
            </>
          )}
        </div>

        <div
          className="hidden sm:flex items-center gap-3 text-xs tracking-[0.14em] tabular-nums text-[#a89a8c]"
          style={{ fontFamily: '"IBM Plex Mono", monospace' }}
        >
          <span className={threat >= 4 ? 'text-red-400' : 'text-[#b59c8d]'}>
            THREAT {threat}/5
          </span>
          <span className="text-white/20" aria-hidden="true">
            /
          </span>
          <span>FEAR {fear}</span>
          <span className="text-white/20" aria-hidden="true">
            /
          </span>
          <span>ITEMS {state.inventory.length}</span>
        </div>

        <div
          className="flex items-center gap-4 text-xs tracking-[0.14em]"
          style={{ fontFamily: '"IBM Plex Mono", monospace' }}
        >
          <button
            type="button"
            onClick={() => setLogOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 text-[#b5aa9d] hover:text-[#eee5d8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Case Log"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>LOG ({state.history.length})</span>
          </button>

          <button
            type="button"
            onClick={onSave}
            className="inline-flex items-center gap-1.5 text-[#b5aa9d] hover:text-[#eee5d8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Save Progress (F5)"
          >
            <Save className="w-3.5 h-3.5" />
            <span className={savedFlash ? 'text-red-400' : ''}>
              {savedFlash ? 'SAVED' : 'SAVE'}
            </span>
          </button>

          <button
            type="button"
            onClick={onExitMenu}
            className="inline-flex items-center gap-1.5 text-[#9a8e82] hover:text-red-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Return to Main Menu (Esc)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>MENU</span>
          </button>
        </div>
      </header>

      {/* Center Subliminal Whisper Flash */}
      {subliminalText && (
        <div className="flex-1 flex items-center justify-center">
          <p
            className="text-2xl tracking-[0.3em] uppercase text-red-500/85 animate-pulse"
            style={{ fontFamily: '"Cinzel", Georgia, serif' }}
          >
            {subliminalText}
          </p>
        </div>
      )}

      {/* Bottom Narrative + Choices Stage */}
      <div className="mt-auto flex flex-col gap-3 max-w-4xl w-full mx-auto">
        {/* Narrative Panel */}
        <div
          onClick={reveal < 1 ? onSkipReveal : undefined}
          className={`pointer-events-auto border border-white/10 bg-black/82 backdrop-blur-[3px] px-7 py-5 transition-opacity duration-300 ${
            reveal < 1 ? 'cursor-pointer' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-4 mb-2">
            {scene.speaker ? (
              <div
                className="text-xs tracking-[0.26em] uppercase text-[#cc3b34]"
                style={{ fontFamily: '"Cinzel", Georgia, serif' }}
              >
                {scene.speaker}
              </div>
            ) : (
              <div />
            )}
            {hoverWhisper && (
              <span
                className="text-xs italic text-red-400/80 transition-opacity duration-200"
                style={{ fontFamily: '"EB Garamond", Georgia, serif' }}
              >
                “{hoverWhisper}”
              </span>
            )}
          </div>

          <p
            className={`text-[1.28rem] leading-[1.58] text-[#e4dccf] min-h-[4.2rem] ${
              textFx?.mode === 'tremble' && !reducedMotion ? 'tracking-[0.01em]' : ''
            }`}
            style={{ fontFamily: '"EB Garamond", Georgia, serif' }}
          >
            {renderedProse}
          </p>

          {reveal < 1 && (
            <div
              className="mt-2 text-[11px] tracking-[0.18em] text-white/35 uppercase"
              style={{ fontFamily: '"IBM Plex Mono", monospace' }}
            >
              Click or press Space to continue
            </div>
          )}
        </div>

        {/* Choices or Ending */}
        {ending ? (
          <div className="pointer-events-auto border border-red-900/40 bg-black/85 px-7 py-5 text-center">
            <h2
              className="text-2xl tracking-[0.22em] text-[#cf342e] uppercase mb-2"
              style={{ fontFamily: '"Cinzel", Georgia, serif' }}
            >
              {ending.title}
            </h2>
            <p
              className="text-base text-[#b8afa2] max-w-2xl mx-auto mb-4"
              style={{ fontFamily: '"EB Garamond", Georgia, serif' }}
            >
              {ending.description}
            </p>
            <button
              type="button"
              onClick={onExitMenu}
              className="px-6 py-2.5 border border-white/15 bg-white/[0.04] hover:bg-red-950/50 hover:border-red-700/60 text-xs tracking-[0.2em] uppercase text-[#e4dccf] transition-colors cursor-pointer"
              style={{ fontFamily: '"IBM Plex Mono", monospace' }}
            >
              Return to Main Menu
            </button>
          </div>
        ) : (
          <div
            className={`pointer-events-auto flex flex-col gap-2 transition-opacity duration-200 ${
              reveal >= 1 ? 'opacity-100' : 'opacity-45'
            }`}
            onMouseLeave={onClearHover}
          >
            {choices.map((choice, idx) => {
              const active = idx === selectedChoice;
              const weight = choice.presentation?.weight;
              return (
                <button
                  key={`${snapshot.sceneId}-${idx}`}
                  type="button"
                  onMouseEnter={() => onSelectChoice(idx)}
                  onFocus={() => onSelectChoice(idx)}
                  onClick={() => onChoose(idx)}
                  className={`group w-full text-left px-5 py-3 border transition-all duration-150 flex items-center justify-between gap-4 cursor-pointer ${
                    active
                      ? weight === 'forbidden'
                        ? 'bg-[#3d0a0a]/85 border-red-600/75 text-[#f2e8dc]'
                        : 'bg-[#2a0c0c]/80 border-[#962925]/80 text-[#f0e6d8]'
                      : 'bg-black/78 border-white/10 text-[#aea396] hover:text-[#ece3d6]'
                  }`}
                >
                  <span
                    className="text-[1.12rem] leading-snug"
                    style={{ fontFamily: '"EB Garamond", Georgia, serif' }}
                  >
                    {choice.text}
                  </span>
                  <span
                    className={`text-[11px] tracking-[0.18em] uppercase shrink-0 transition-opacity ${
                      active ? 'opacity-85 text-red-300' : 'opacity-0 group-hover:opacity-60'
                    }`}
                    style={{ fontFamily: '"IBM Plex Mono", monospace' }}
                  >
                    {weight === 'forbidden' ? 'Risk' : 'Choose'}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Inventory Footer (clean unboxed text) */}
        {state.inventory.length > 0 && (
          <div
            className="text-xs tracking-[0.14em] text-[#a69582] uppercase pt-0.5 truncate"
            style={{ fontFamily: '"IBM Plex Mono", monospace' }}
          >
            Carrying: {state.inventory.map(formatItemName).join('  /  ')}
          </div>
        )}
      </div>

      {/* Collapsible Case Log Drawer */}
      {logOpen && (
        <aside className="pointer-events-auto absolute top-14 right-9 bottom-8 w-80 sm:w-96 border border-white/15 bg-black/92 backdrop-blur-md flex flex-col z-30">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
            <h3
              className="text-xs tracking-[0.2em] uppercase text-[#d8cfc2]"
              style={{ fontFamily: '"Cinzel", Georgia, serif' }}
            >
              Case Log
            </h3>
            <button
              type="button"
              onClick={() => setLogOpen(false)}
              className="text-[#9e9386] hover:text-white transition-colors cursor-pointer"
              aria-label="Close Log"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {state.history.length === 0 ? (
              <p
                className="text-sm italic text-[#8a8076]"
                style={{ fontFamily: '"EB Garamond", Georgia, serif' }}
              >
                No decisions recorded yet.
              </p>
            ) : (
              state.history.map((entry, idx) => (
                <div key={idx} className="border-b border-white/8 pb-3 last:border-0">
                  {entry.speaker && (
                    <div
                      className="text-[11px] tracking-[0.18em] uppercase text-red-400/90 mb-1"
                      style={{ fontFamily: '"Cinzel", Georgia, serif' }}
                    >
                      {entry.speaker}
                    </div>
                  )}
                  {entry.text && (
                    <p
                      className="text-sm text-[#c4bab0] leading-relaxed mb-1.5"
                      style={{ fontFamily: '"EB Garamond", Georgia, serif' }}
                    >
                      {entry.text}
                    </p>
                  )}
                  <div
                    className="text-[11px] tracking-[0.08em] text-[#9c4c47]"
                    style={{ fontFamily: '"IBM Plex Mono", monospace' }}
                  >
                    → {entry.choice}
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>
      )}
    </div>
  );
};
