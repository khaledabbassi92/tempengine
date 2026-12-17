import type { AudioManager } from './audioManager';
import type { PostFX } from './postfx';
import type { SaveManager } from './saveManager';
import { SceneArtEngine } from './sceneArtEngine';
import {
  Story,
  type StoryChoice,
  type StoryData,
  type StorySceneDef,
  type StoryState,
} from './storyRuntime';
import type { TransitionManager } from './transitionManager';

export interface StorySnapshot {
  storyTitle: string;
  sceneId: string;
  scene: StorySceneDef;
  state: StoryState;
  choices: StoryChoice[];
  threat: number;
  reveal: number;
  selectedChoice: number;
  hoverWhisper: string | null;
  subliminalText: string | null;
  savedFlash: boolean;
  noticeText: string | null;
  discoveredClues: Array<{ scene: string; detail: string }>;
  hasHiddenClue: boolean;
  currentClueFound: boolean;
}

export class StoryDirector {
  public readonly story: Story;
  public state: StoryState;
  public art: SceneArtEngine;

  private audio: AudioManager;
  private postfx: PostFX;
  private transitions: TransitionManager;
  private saves: SaveManager;

  private reveal = 0;
  private sceneTime = 0;
  private selectedChoice = 0;
  private hoveredChoice: StoryChoice | null = null;
  private activeAmbienceKey = '';
  private presenceTimer = 13.0;
  private apparition = 0;
  private firedCues = new Set<number>();
  private subliminalText: string | null = null;
  private subliminalTimer = 0;
  private savedFlashTimer = 0;
  private noticeText: string | null = null;
  private noticeTimer = 0;
  private discoveredClues: Array<{ scene: string; detail: string }> = [];
  private discoveredSet = new Set<string>();
  private onExitToMenu: () => void;
  private onRestartStory?: () => void;
  private onChange: () => void;

  constructor(
    storyData: StoryData,
    loaded: boolean,
    audio: AudioManager,
    postfx: PostFX,
    transitions: TransitionManager,
    saves: SaveManager,
    onExitToMenu: () => void,
    onChange: () => void,
    onRestartStory?: () => void,
  ) {
    this.story = new Story(storyData);
    this.state = this.story.newState();
    this.art = new SceneArtEngine();
    this.audio = audio;
    this.postfx = postfx;
    this.transitions = transitions;
    this.saves = saves;
    this.onExitToMenu = onExitToMenu;
    this.onChange = onChange;
    this.onRestartStory = onRestartStory;

    if (loaded) {
      const payload = this.saves.load();
      if (payload && payload.story === this.story.data.id) {
        const candidate = payload.state;
        if (candidate && candidate.scene && this.story.data.scenes[candidate.scene]) {
          this.state = candidate;
        }
      }
    }

    if (!this.state.visits || Object.keys(this.state.visits).length === 0) {
      this.story.enter(this.state);
    }
  }

  public onEnter(): void {
    this.setupScenePresentation(true);
  }

  private setupScenePresentation(initial: boolean): void {
    const scene = this.story.current(this.state);
    const threat = this.story.demonLevel(this.state);
    this.postfx.threat = threat;
    this.reveal = 0;
    this.sceneTime = 0;
    this.selectedChoice = 0;
    this.hoveredChoice = null;
    this.firedCues.clear();
    this.subliminalText = null;
    this.subliminalTimer = 0;

    this.art.resetForScene(this.state.scene, scene, this.story.data.id);

    const ambience = (scene.ambience ?? []).slice(0, 2);
    const ambKey = ambience.join('|');
    if (ambience.length > 0 && ambKey !== this.activeAmbienceKey) {
      this.audio.fadeOutAll(600);
      for (const s of ambience) {
        this.audio.playLoop(s, 0.45, 900);
      }
      this.activeAmbienceKey = ambKey;
    } else if (initial && !this.activeAmbienceKey) {
      this.audio.playLoop('drone', 0.45, 1000);
      this.audio.playLoop('wind', 0.3, 1200);
      this.activeAmbienceKey = 'drone|wind';
    }

    this.audio.setSceneAudioFx(scene.presentation?.audioFx ?? {}, threat);

    for (const s of scene.audio ?? []) {
      this.audio.play(s, 0.85);
    }

    if (scene.jumpscare) {
      this.postfx.triggerGlitch(0.7, 1.35);
      this.postfx.triggerFlash('#6b0808', 0.45);
      this.art.addShake(7.5);
      this.audio.play('sting', 0.95);
    }

    this.onChange();
  }

  public saveNow(): void {
    this.saves.save(this.state, this.story.data.id);
    this.audio.play('click', 0.55);
    this.savedFlashTimer = 1.6;
    this.onChange();
  }

  public skipReveal(): void {
    if (this.reveal < 1) {
      this.reveal = 1;
      this.onChange();
    }
  }

  public selectChoice(index: number): void {
    const choices = this.story.availableChoices(this.state);
    if (index < 0 || index >= choices.length) return;
    if (index !== this.selectedChoice) {
      this.selectedChoice = index;
      const choice = choices[index];
      this.hoveredChoice = choice;
      const w = choice.presentation?.weight;
      if (w === 'forbidden') {
        this.audio.triggerHeartbeat(0.45);
        this.art.addShake(1.4);
      } else if (w === 'dread') {
        this.audio.play('hover', 0.75, 0, -250);
      } else {
        this.audio.play('hover', 0.55);
      }
      this.onChange();
    }
  }

  public clearHover(): void {
    if (this.hoveredChoice !== null) {
      this.hoveredChoice = null;
      this.onChange();
    }
  }

  public choose(index: number): void {
    if (this.transitions.blocking) return;

    const current = this.story.current(this.state);
    if (current.ending) {
      this.exitToMenu();
      return;
    }

    if (this.reveal < 1) {
      this.skipReveal();
      return;
    }

    const choices = this.story.availableChoices(this.state);
    const picked = choices[index];
    if (!picked) {
      this.audio.play('deny');
      return;
    }

    const nextScene = this.story.data.scenes[picked.goto];
    const exitStyle =
      picked.presentation?.exitTransition ??
      nextScene?.presentation?.transitionIn ??
      'fade';

    this.audio.play(picked.presentation?.onChooseSound ?? 'click', 0.75);
    if (picked.presentation?.onChooseGlitch) {
      this.postfx.triggerGlitch(0.3, picked.presentation.onChooseGlitch);
    }

    const prevThreat = this.story.demonLevel(this.state);
    const gainedItems = (picked.give ?? []).map((item) => item.replace(/_/g, ' ').toUpperCase());

    this.transitions.start(
      () => {
        this.story.choose(this.state, index);
        this.saves.save(this.state, this.story.data.id);
        this.setupScenePresentation(false);
        const newThreat = this.story.demonLevel(this.state);
        if (gainedItems.length > 0) {
          this.noticeText = `ACQUIRED: ${gainedItems.join(' · ')}`;
          this.noticeTimer = 3.2;
          this.onChange();
        } else if (newThreat > prevThreat) {
          this.noticeText = 'SOMETHING DRAWS CLOSER';
          this.noticeTimer = 2.6;
          this.onChange();
        }
      },
      {
        out: exitStyle === 'static_cut' ? 0.16 : 0.42,
        inn: exitStyle === 'static_cut' ? 0.25 : 0.68,
        hold: 0.05,
        style: exitStyle,
      },
    );
  }

  public restartStory(): void {
    if (this.transitions.blocking) return;
    if (this.onRestartStory) {
      this.onRestartStory();
    } else {
      this.exitToMenu();
    }
  }

  public exitToMenu(): void {
    if (this.transitions.blocking) return;
    this.audio.fadeOutAll(700);
    this.transitions.start(
      () => {
        this.onExitToMenu();
      },
      { out: 0.6, inn: 0.9, style: 'fade' },
    );
  }

  public handleKey(key: string): void {
    if (this.transitions.blocking) return;
    const scene = this.story.current(this.state);
    const choices = this.story.availableChoices(this.state);

    if (key === 'Escape') {
      this.exitToMenu();
    } else if (key === 'F5') {
      this.saveNow();
    } else if (key === 'ArrowUp' || key === 'w' || key === 'W') {
      if (choices.length > 0) {
        this.selectChoice((this.selectedChoice - 1 + choices.length) % choices.length);
      }
    } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
      if (choices.length > 0) {
        this.selectChoice((this.selectedChoice + 1) % choices.length);
      }
    } else if (key === '1' || key === '2' || key === '3' || key === '4') {
      const idx = Number(key) - 1;
      if (!scene.ending && this.reveal >= 1 && idx < choices.length) {
        this.selectChoice(idx);
        this.choose(idx);
      }
    } else if (key === 'Enter' || key === ' ') {
      if (scene.ending) {
        this.exitToMenu();
      } else if (this.reveal < 1) {
        this.skipReveal();
      } else {
        this.choose(this.selectedChoice);
      }
    }
  }

  public update(dt: number, mouseX: number, mouseY: number): void {
    this.sceneTime += dt;
    const scene = this.story.current(this.state);
    const speed = scene.presentation?.textFx?.speed ?? 1.65;
    const prevReveal = this.reveal;
    this.reveal = Math.min(1, this.reveal + dt * speed);

    if (this.savedFlashTimer > 0) {
      this.savedFlashTimer = Math.max(0, this.savedFlashTimer - dt);
      if (this.savedFlashTimer === 0) this.onChange();
    }

    if (this.noticeTimer > 0) {
      this.noticeTimer = Math.max(0, this.noticeTimer - dt);
      if (this.noticeTimer === 0) {
        this.noticeText = null;
        this.onChange();
      }
    }

    if (this.subliminalTimer > 0) {
      this.subliminalTimer -= dt;
      if (this.subliminalTimer <= 0) {
        this.subliminalText = null;
        this.onChange();
      }
    }

    const cues = scene.presentation?.cues ?? [];
    for (let i = 0; i < cues.length; i++) {
      if (this.firedCues.has(i)) continue;
      const cue = cues[i];
      const byReveal = cue.atReveal !== undefined && this.reveal >= cue.atReveal;
      const byTime = cue.atTime !== undefined && this.sceneTime >= cue.atTime;
      if (byReveal || byTime) {
        this.firedCues.add(i);
        if (cue.sound) this.audio.play(cue.sound, cue.volume ?? 0.75, cue.pan ?? 0);
        if (cue.glitch) this.postfx.triggerGlitch(0.28, cue.glitch);
        if (cue.flash) this.postfx.triggerFlash(cue.flash, 0.45);
        if (cue.apparition) this.apparition = Math.max(this.apparition, cue.apparition);
        if (cue.whisperOverlay) {
          this.subliminalText = cue.whisperOverlay;
          this.subliminalTimer = 0.85;
          this.onChange();
        }
      }
    }

    if (scene.threat_tick) {
      const val = this.state.variables.demon ?? 1;
      this.state.variables.demon = Math.min(5, val + dt * 0.02);
    }

    const threat = this.story.demonLevel(this.state);
    this.presenceTimer -= dt;
    this.apparition = Math.max(0, this.apparition - dt);
    if (this.presenceTimer <= 0 && threat >= 2) {
      this.presenceTimer = (16 + Math.random() * 16) / Math.max(1, threat * 0.45);
      if (threat >= 3) {
        this.apparition = 0.45 + Math.random() * 0.65;
      }
      const pool = ['footsteps', 'whisper', 'creak'];
      this.audio.play(pool[Math.floor(Math.random() * pool.length)], 0.55, -0.7 + Math.random() * 1.4);
      if (threat >= 4 && Math.random() < 0.28) {
        this.postfx.triggerGlitch(0.22, 0.8);
      }
    }

    this.art.setPointer(mouseX, mouseY);
    const wasFound = this.discoveredSet.has(this.state.scene);
    this.art.update(dt, threat, scene);

    if (!wasFound && this.art.secretDiscovered && scene.presentation?.hiddenDetail) {
      this.discoveredSet.add(this.state.scene);
      this.discoveredClues.push({
        scene: scene.presentation.locationLabel ?? this.state.scene,
        detail: scene.presentation.hiddenDetail,
      });
      this.noticeText = 'CLUE UNCOVERED BY LIGHT';
      this.noticeTimer = 2.8;
      this.audio.play('whisper', 0.42, 0.25);
      this.onChange();
    }

    if (Math.floor(prevReveal * 40) !== Math.floor(this.reveal * 40)) {
      this.onChange();
    }
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    const scene = this.story.current(this.state);
    const threat = this.story.demonLevel(this.state);
    this.art.draw(ctx, scene, this.story.data.id, threat, this.apparition);
  }

  public snapshot(): StorySnapshot {
    const scene = this.story.current(this.state);
    return {
      storyTitle: this.story.data.title ?? 'STORY',
      sceneId: this.state.scene,
      scene,
      state: this.state,
      choices: this.story.availableChoices(this.state),
      threat: this.story.demonLevel(this.state),
      reveal: this.reveal,
      selectedChoice: this.selectedChoice,
      hoverWhisper: this.hoveredChoice?.presentation?.hoverWhisper ?? null,
      subliminalText: this.subliminalText,
      savedFlash: this.savedFlashTimer > 0,
      noticeText: this.noticeText,
      discoveredClues: [...this.discoveredClues],
      hasHiddenClue: Boolean(scene.presentation?.hiddenDetail),
      currentClueFound: this.discoveredSet.has(this.state.scene),
    };
  }
}
