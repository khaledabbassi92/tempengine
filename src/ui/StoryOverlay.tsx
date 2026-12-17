import React, { useMemo, useState } from 'react';
import type { StoryDirector, StorySnapshot } from '../engine/storyDirector';
import type { ChoicePresentation, TextEffectMode } from '../engine/storyRuntime';

interface StoryOverlayProps {
  director: StoryDirector;
  snapshot: StorySnapshot;
  audioMuted: boolean;
  onToggleMute: () => void;
}

const GLITCH_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#@%&*';

function romanThreat(level: number): string {
  const clamped = Math.max(0, Math.min(5, Math.round(level)));
  return ['0', 'I', 'II', 'III', 'IV', 'V'][clamped] ?? 'I';
}

function hashWord(word: string): number {
  let h = 2166136261;
  for (let i = 0; i < word.length; i++) {
    h ^= word.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function renderNarrativeWords(
  text: string,
  reveal: number,
  mode: TextEffectMode,
  corruptWords: string[],
  pulseWords: string[],
): React.ReactNode {
  if (!text) return null;
  const corruptSet = new Set(corruptWords.map((w) => w.toLowerCase()));
  const pulseSet = new Set(pulseWords.map((w) => w.toLowerCase()));

  const totalChars = text.length;
  const visibleChars = Math.floor(totalChars * Math.min(1, Math.max(0, reveal)));
  const tokens = text.split(/(\s+)/);
  let cursor = 0;

  return tokens.map((token, idx) => {
    const start = cursor;
    const end = cursor + token.length;
    cursor = end;

    if (/^\s+$/.test(token)) {
      return start < visibleChars ? token : null;
    }

    if (start >= visibleChars) return null;

    const shownLen = Math.min(token.length, Math.max(0, visibleChars - start));
    const cleanWord = token.replace(/[^a-zA-Z0-9'-]/g, '').toLowerCase();
    const isCorrupt = corruptSet.has(cleanWord);
    const isPulse = pulseSet.has(cleanWord);

    let display = token.slice(0, shownLen);
    if (mode === 'signal_decode' && shownLen < token.length) {
      const h = hashWord(token + shownLen);
      display += GLITCH_CHARS[h % GLITCH_CHARS.length];
    }

    const fadeFrac =
      mode === 'whisper_fade' && end > visibleChars
        ? Math.max(0.2, shownLen / Math.max(1, token.length))
        : 1;

    let className = 'inline transition-opacity duration-150';
    if (isCorrupt) {
      className += ' text-[#d4443b] tracking-wide font-semibold';
    } else if (isPulse) {
      className += ' text-[#f0dec2]';
    }
    if (mode === 'tremble' && isCorrupt) {
      className += ' inline-block translate-y-[0.5px]';
    }

    return (
      <span
        key={`${idx}-${start}`}
        className={className}
        style={fadeFrac < 1 ? { opacity: fadeFrac } : undefined}
      >
        {display}
      </span>
    );
  });
}

function weightColor(weight?: ChoicePresentation['weight'], active?: boolean): string {
  if (weight === 'forbidden') {
    return active ? 'text-[#e85c50]' : 'text-[#bf4d43]';
  }
  if (weight === 'dread') {
    return active ? 'text-[#e4b387]' : 'text-[#ba916d]';
  }
  if (weight === 'echo') {
    return active ? 'text-[#a3cfd1]' : 'text-[#7fa3a5]';
  }
  return active ? 'text-[#f2eadc]' : 'text-[#c2baa9]';
}

export const StoryOverlay: React.FC<StoryOverlayProps> = ({
  director,
  snapshot,
  audioMuted,
  onToggleMute,
}) => {
  const [logOpen, setLogOpen] = useState(false);

  const {
    storyTitle,
    scene,
    state,
    choices,
    threat,
    reveal,
    selectedChoice,
    hoverWhisper,
    subliminalText,
    savedFlash,
    noticeText,
    discoveredClues,
    hasHiddenClue,
    currentClueFound,
  } = snapshot;

  const locationLabel = scene.presentation?.locationLabel || storyTitle;
  const textMode: TextEffectMode = scene.presentation?.textFx?.mode ?? 'typewriter';
  const corruptWords = scene.presentation?.textFx?.corruptWords ?? [];
  const pulseWords = scene.presentation?.textFx?.pulseWords ?? [];

  const fear = Math.round(state.variables.fear ?? 0);
  const visitedCount = Object.keys(state.visits ?? {}).length;
  const itemsLabel = useMemo(() => {
    if (!state.inventory.length) return 'NONE';
    return state.inventory.map((i) => i.replace(/_/g, ' ').toUpperCase()).join(', ');
  }, [state.inventory]);

  const renderedBody = useMemo(
    () => renderNarrativeWords(scene.text ?? '', reveal, textMode, corruptWords, pulseWords),
    [scene.text, reveal, textMode, corruptWords, pulseWords],
  );

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        setLogOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between text-[#dfd6c7]">
      {/* Top atmospheric strip */}
      <header className="pointer-events-auto flex items-center justify-between gap-4 bg-gradient-to-b from-black/88 via-black/48 to-transparent px-7 pt-4 pb-7">
        <div className="flex min-w-0 items-baseline gap-3.5 font-['IBM_Plex_Mono',monospace] text-[11px] tracking-[0.14em] uppercase">
          <span className="truncate font-['Cinzel',Georgia,serif] text-[13px] tracking-[0.2em] text-[#e6ddd0]">
            {locationLabel}
          </span>
          <span className="text-[#666058]">·</span>
          <span className="whitespace-nowrap tabular-nums text-[#c84d44]">
            THREAT {romanThreat(threat)}/V
          </span>
          <span className="text-[#666058]">·</span>
          <span className="whitespace-nowrap tabular-nums text-[#a49c8f]">
            FEAR {fear}
          </span>
          <span className="text-[#666058]">·</span>
          <span className="whitespace-nowrap tabular-nums text-[#8e9e9c]">
            CLUES {discoveredClues.length}
          </span>
          <span className="text-[#666058]">·</span>
          <span className="truncate text-[#968f82]">ITEMS: {itemsLabel}</span>
        </div>

        <nav className="flex shrink-0 items-center gap-5 font-['IBM_Plex_Mono',monospace] text-[11px] tracking-[0.16em] uppercase">
          {savedFlash && (
            <span className="whitespace-nowrap text-[#d15b50]">CASE SAVED</span>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            className="whitespace-nowrap text-[#a39b8e] transition-colors hover:text-[#ece3d5] focus:outline-none"
          >
            {audioMuted ? 'AUDIO OFF [M]' : 'AUDIO ON [M]'}
          </button>
          <button
            type="button"
            onClick={() => setLogOpen((v) => !v)}
            className="whitespace-nowrap text-[#a39b8e] transition-colors hover:text-[#ece3d5] focus:outline-none"
          >
            {logOpen ? 'CLOSE LOG [TAB]' : 'CASE LOG [TAB]'}
          </button>
          <button
            type="button"
            onClick={() => director.saveNow()}
            className="whitespace-nowrap text-[#a39b8e] transition-colors hover:text-[#ece3d5] focus:outline-none"
          >
            SAVE [F5]
          </button>
          <button
            type="button"
            onClick={() => director.exitToMenu()}
            className="whitespace-nowrap text-[#a39b8e] transition-colors hover:text-[#e2574c] focus:outline-none"
          >
            EXIT [ESC]
          </button>
        </nav>
      </header>

      {/* Center atmospheric cues & notices */}
      <div className="relative flex flex-1 flex-col items-center justify-center px-12">
        {subliminalText && (
          <p className="pointer-events-none font-['Cinzel',Georgia,serif] text-2xl tracking-[0.26em] text-[#cf3c32]/90 uppercase drop-shadow-[0_0_16px_rgba(160,18,18,0.85)]">
            {subliminalText}
          </p>
        )}
        {noticeText && !subliminalText && (
          <p className="pointer-events-none mt-auto mb-2 font-['IBM_Plex_Mono',monospace] text-[11px] tracking-[0.24em] text-[#d9b89c]/90 uppercase drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
            {noticeText}
          </p>
        )}
      </div>

      {/* Bottom narrative & choices */}
      <section
        className="pointer-events-auto bg-gradient-to-t from-black/96 via-black/84 to-transparent px-12 pt-10 pb-6"
        onClick={() => {
          if (reveal < 1) director.skipReveal();
        }}
      >
        <div className="mx-auto max-w-[980px]">
          {scene.speaker && (
            <div className="mb-1.5 font-['Cinzel',Georgia,serif] text-[13px] font-semibold tracking-[0.24em] text-[#cf4e44] uppercase">
              {scene.speaker}
            </div>
          )}

          <p className="min-h-[68px] font-['EB_Garamond',Georgia,serif] text-[22px] leading-[1.45] text-[#e8e0d3]">
            {renderedBody}
            {reveal < 1 && (
              <span className="ml-1 inline-block h-[16px] w-[2px] animate-pulse bg-[#c7493f] align-middle" />
            )}
          </p>

          {scene.ending ? (
            <div className="mt-5 border-t border-white/12 pt-4">
              <div className="font-['Cinzel',Georgia,serif] text-lg tracking-[0.22em] text-[#d95046] uppercase">
                {scene.ending.title}
              </div>
              <p className="mt-1 font-['EB_Garamond',Georgia,serif] text-lg text-[#c7beb0]">
                {scene.ending.description}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-4 font-['IBM_Plex_Mono',monospace] text-[11px] tracking-[0.14em] text-[#8f887b] uppercase tabular-nums">
                <span>ROOMS EXPLORED {visitedCount}</span>
                <span>·</span>
                <span>PEAK THREAT {romanThreat(threat)}/V</span>
                <span>·</span>
                <span>ITEMS {state.inventory.length}</span>
                <span>·</span>
                <span>CLUES UNCOVERED {discoveredClues.length}</span>
              </div>

              <div className="mt-4 flex items-center gap-7">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    director.restartStory();
                  }}
                  className="font-['Cinzel',Georgia,serif] text-sm tracking-[0.2em] text-[#f0e7d8] underline decoration-[#b5372f] underline-offset-4 transition-colors hover:text-[#eb6256]"
                >
                  PLAY AGAIN
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    director.exitToMenu();
                  }}
                  className="font-['Cinzel',Georgia,serif] text-sm tracking-[0.2em] text-[#a79f91] transition-colors hover:text-[#e8dfd0]"
                >
                  EXIT TO MENU [ENTER]
                </button>
              </div>
            </div>
          ) : (
            <div
              className="mt-4 border-t border-white/10 pt-3"
              onMouseLeave={() => director.clearHover()}
            >
              {reveal < 1 ? (
                <div className="font-['IBM_Plex_Mono',monospace] text-[11px] tracking-[0.18em] text-[#888075] uppercase">
                  CLICK OR PRESS ENTER TO SKIP
                </div>
              ) : (
                <div className="space-y-1">
                  {choices.map((choice, idx) => {
                    const active = idx === selectedChoice;
                    return (
                      <button
                        key={`${choice.goto}-${idx}`}
                        type="button"
                        onMouseEnter={() => director.selectChoice(idx)}
                        onClick={(e) => {
                          e.stopPropagation();
                          director.choose(idx);
                        }}
                        className={`flex w-full items-baseline gap-3 px-2 py-1 text-left transition-colors duration-150 ${
                          active ? 'bg-[#821818]/24' : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <span className="font-['IBM_Plex_Mono',monospace] text-[11px] tabular-nums text-[#8a8278]">
                          [{idx + 1}]
                        </span>
                        <span
                          className={`font-['EB_Garamond',Georgia,serif] text-[19px] ${weightColor(
                            choice.presentation?.weight,
                            active,
                          )}`}
                        >
                          {choice.text}
                        </span>
                      </button>
                    );
                  })}

                  <div className="flex h-5 items-center justify-between pt-1">
                    <span className="font-['EB_Garamond',Georgia,serif] text-sm italic text-[#c45b52]/95">
                      {hoverWhisper ?? ''}
                    </span>
                    {hasHiddenClue && !currentClueFound && (
                      <span className="font-['IBM_Plex_Mono',monospace] text-[10px] tracking-[0.16em] text-[#7c8c89]/80 uppercase">
                        SWEEP LIGHT TO INSPECT THE ROOM
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Case Log Drawer */}
      {logOpen && (
        <aside className="pointer-events-auto absolute inset-y-0 right-0 z-20 flex w-[420px] flex-col border-l border-white/10 bg-[#08080a]/96 p-6 backdrop-blur-sm">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <h2 className="font-['Cinzel',Georgia,serif] text-base tracking-[0.22em] text-[#e0d7c9] uppercase">
              CASE LOG
            </h2>
            <button
              type="button"
              onClick={() => setLogOpen(false)}
              className="font-['IBM_Plex_Mono',monospace] text-[11px] tracking-[0.16em] text-[#9b9386] hover:text-[#eee6d8]"
            >
              CLOSE [TAB]
            </button>
          </div>

          <div className="mt-3 flex items-center gap-3 font-['IBM_Plex_Mono',monospace] text-[11px] tracking-[0.14em] text-[#8d867a] uppercase tabular-nums">
            <span>EVENTS {state.history.length}</span>
            <span>·</span>
            <span>CLUES {discoveredClues.length}</span>
            <span>·</span>
            <span>ITEMS {state.inventory.length}</span>
          </div>

          {discoveredClues.length > 0 && (
            <div className="mt-4 border-b border-white/10 pb-3">
              <div className="font-['IBM_Plex_Mono',monospace] text-[10px] tracking-[0.18em] text-[#8aa5a1] uppercase">
                LIGHT-REVEALED OBSERVATIONS
              </div>
              <ul className="mt-2 space-y-1.5">
                {discoveredClues.map((c, idx) => (
                  <li key={`${c.scene}-${idx}`} className="font-['EB_Garamond',Georgia,serif] text-[15px] text-[#c7d3cf]">
                    <span className="font-['IBM_Plex_Mono',monospace] text-[10px] text-[#7c8a87] uppercase mr-2">
                      {c.scene}:
                    </span>
                    {c.detail}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-2">
            {state.history.length === 0 ? (
              <p className="font-['EB_Garamond',Georgia,serif] text-lg italic text-[#7a7368]">
                No entries logged yet.
              </p>
            ) : (
              [...state.history].reverse().map((entry, idx) => (
                <div key={`${entry.scene}-${idx}`} className="border-b border-white/8 pb-3">
                  {entry.speaker && (
                    <div className="font-['Cinzel',Georgia,serif] text-[11px] tracking-[0.18em] text-[#b4433b] uppercase">
                      {entry.speaker}
                    </div>
                  )}
                  {entry.text && (
                    <p className="mt-1 font-['EB_Garamond',Georgia,serif] text-[16px] leading-snug text-[#bbb2a3]">
                      {entry.text}
                    </p>
                  )}
                  <div className="mt-1.5 font-['IBM_Plex_Mono',monospace] text-[11px] text-[#9a7e67]">
                    &gt; {entry.choice}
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
