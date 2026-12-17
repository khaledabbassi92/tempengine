export type ConditionOp = '==' | '!=' | '>' | '>=' | '<' | '<=' | 'in';

export interface StoryCondition {
  all?: StoryCondition[];
  any?: StoryCondition[];
  not?: StoryCondition;
  var?: string;
  op?: ConditionOp;
  value?: unknown;
  has_item?: string;
  has_flag?: string;
}

export type TransitionStyle =
  | 'fade'
  | 'iris_collapse'
  | 'vhs_tear'
  | 'shutter_slam'
  | 'phosphor_burn'
  | 'blood_veil'
  | 'static_cut';

export type LightingMode =
  | 'emergency_strobe'
  | 'flicker_lamp'
  | 'flashlight_only'
  | 'searchlight'
  | 'candlelight'
  | 'eclipse'
  | 'uv_scan'
  | 'dawn_wash';

export type ParticleMode =
  | 'dust'
  | 'upward_rain'
  | 'ash'
  | 'spores'
  | 'embers'
  | 'static_motes'
  | 'none';

export type TextEffectMode = 'typewriter' | 'signal_decode' | 'whisper_fade' | 'tremble';

export interface SceneCameraConfig {
  drift?: number;
  breath?: number;
  zoom?: number;
  shake?: number;
  dutch?: number;
}

export interface SceneAudioFX {
  filterFreq?: number;
  filterType?: 'lowpass' | 'bandpass' | 'highpass';
  reverbMix?: number;
  droneDetune?: number;
  heartbeatBpm?: number;
  spatialOrbit?: boolean;
}

export interface SceneCharacterFX {
  id?: string;
  pose?: 'standing' | 'tilted' | 'kneeling' | 'mirror' | 'looming' | 'silhouette';
  distance?: number; // 0 (close) to 1 (far)
  glitchOnBlink?: boolean;
  eyeGlow?: boolean;
  entrance?: 'materialize' | 'flicker_in' | 'mirror_step' | 'loom';
}

export interface SceneCue {
  atReveal?: number; // 0..1 text reveal threshold
  atTime?: number; // seconds after entering scene
  sound?: string;
  pan?: number;
  volume?: number;
  glitch?: number;
  flash?: string; // color hex/rgba
  apparition?: number; // seconds
  whisperOverlay?: string; // brief subliminal text flash
}

export interface ScenePresentation {
  environment?: string;
  locationLabel?: string;
  palette?: {
    accent?: string;
    fog?: string;
    light?: string;
    bg?: string;
  };
  lighting?: {
    mode?: LightingMode;
    intensity?: number;
    flashlightRadius?: number;
    strobeSpeed?: number;
  };
  particles?: ParticleMode;
  camera?: SceneCameraConfig;
  transitionIn?: TransitionStyle;
  transitionOut?: TransitionStyle;
  characterFx?: SceneCharacterFX;
  textFx?: {
    mode?: TextEffectMode;
    speed?: number;
    corruptWords?: string[];
    pulseWords?: string[];
  };
  audioFx?: SceneAudioFX;
  cues?: SceneCue[];
  hiddenDetail?: string; // revealed by sweeping the flashlight across the scene
}

export interface ChoicePresentation {
  weight?: 'calm' | 'dread' | 'forbidden' | 'echo';
  hoverWhisper?: string;
  exitTransition?: TransitionStyle;
  onChooseSound?: string;
  onChooseGlitch?: number;
}

export interface StoryChoice {
  text: string;
  goto: string;
  show_if?: StoryCondition;
  set?: Record<string, number | { add: number }>;
  give?: string[];
  remove?: string[];
  flags?: string[];
  presentation?: ChoicePresentation;
}

export interface StoryEnding {
  title: string;
  description: string;
}

export interface StorySceneDef {
  background?: string;
  character?: string;
  speaker?: string;
  text?: string;
  ambience?: string[];
  audio?: string[];
  jumpscare?: boolean;
  threat_tick?: boolean;
  on_enter?: {
    set?: Record<string, number>;
    add?: Record<string, number>;
    flags?: string[];
  };
  choices?: StoryChoice[];
  ending?: StoryEnding;
  presentation?: ScenePresentation;
}

export interface StoryData {
  id: string;
  title: string;
  start: string;
  scenes: Record<string, StorySceneDef>;
}

export interface StoryHistoryEntry {
  scene: string;
  speaker?: string;
  text?: string;
  choice: string;
}

export interface StoryState {
  scene: string;
  variables: Record<string, number>;
  inventory: string[];
  flags: string[];
  history: StoryHistoryEntry[];
  ending: StoryEnding | null;
  visits: Record<string, number>;
}

export class StoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StoryError';
  }
}

export function conditionOk(condition: StoryCondition | undefined, state: StoryState): boolean {
  if (!condition) return true;
  if (condition.all) {
    return condition.all.every((c) => conditionOk(c, state));
  }
  if (condition.any) {
    return condition.any.some((c) => conditionOk(c, state));
  }
  if (condition.not) {
    return !conditionOk(condition.not, state);
  }
  if (condition.var !== undefined) {
    const actual = state.variables[condition.var] ?? 0;
    const expected = condition.value;
    const op = condition.op ?? '==';
    switch (op) {
      case '==':
        return actual === expected;
      case '!=':
        return actual !== expected;
      case '>':
        return actual > Number(expected);
      case '>=':
        return actual >= Number(expected);
      case '<':
        return actual < Number(expected);
      case '<=':
        return actual <= Number(expected);
      case 'in':
        return Array.isArray(expected) ? expected.includes(actual) : false;
      default:
        return false;
    }
  }
  if (condition.has_item !== undefined) {
    return state.inventory.includes(condition.has_item);
  }
  if (condition.has_flag !== undefined) {
    return state.flags.includes(condition.has_flag);
  }
  return false;
}

export class Story {
  public readonly data: StoryData;

  constructor(data: StoryData) {
    this.data = data;
    this.validate();
  }

  validate(): void {
    const { scenes, start } = this.data;
    if (!scenes || typeof scenes !== 'object' || !scenes[start]) {
      throw new StoryError('Story needs a scenes object and a valid start scene');
    }
    for (const [sid, scene] of Object.entries(scenes)) {
      if (!scene || typeof scene !== 'object') {
        throw new StoryError(`Scene '${sid}' must be an object`);
      }
      if (scene.ending) continue;
      const choices = scene.choices ?? [];
      if (!choices.length) {
        throw new StoryError(`Scene '${sid}' needs choices or ending`);
      }
      for (const choice of choices) {
        if (!choice.text || !scenes[choice.goto]) {
          throw new StoryError(`Scene '${sid}' has an invalid choice or destination`);
        }
      }
    }
  }

  newState(): StoryState {
    return {
      scene: this.data.start,
      variables: { fear: 0, trust: 0, demon: 1 },
      inventory: [],
      flags: [],
      history: [],
      ending: null,
      visits: {},
    };
  }

  availableChoices(state: StoryState): StoryChoice[] {
    const scene = this.data.scenes[state.scene];
    return (scene?.choices ?? []).filter((c) => conditionOk(c.show_if, state));
  }

  enter(state: StoryState): void {
    const scene = this.data.scenes[state.scene];
    state.visits[state.scene] = (state.visits[state.scene] ?? 0) + 1;
    const actions = scene.on_enter ?? {};
    for (const [k, v] of Object.entries(actions.set ?? {})) {
      state.variables[k] = v;
    }
    for (const [k, v] of Object.entries(actions.add ?? {})) {
      state.variables[k] = (state.variables[k] ?? 0) + v;
    }
    if (actions.flags) {
      for (const f of actions.flags) {
        if (!state.flags.includes(f)) state.flags.push(f);
      }
    }
    if (scene.ending) {
      state.ending = scene.ending;
    }
  }

  choose(state: StoryState, index: number): { scene: StorySceneDef; choice: StoryChoice } {
    const choices = this.availableChoices(state);
    if (index < 0 || index >= choices.length) {
      throw new StoryError('Choice is not available');
    }
    const choice = choices[index];
    const currentScene = this.data.scenes[state.scene];
    state.history.push({
      scene: state.scene,
      speaker: currentScene.speaker,
      text: currentScene.text,
      choice: choice.text,
    });

    for (const [key, value] of Object.entries(choice.set ?? {})) {
      const current = state.variables[key] ?? 0;
      state.variables[key] =
        typeof value === 'object' && value !== null && 'add' in value
          ? current + value.add
          : Number(value);
    }

    for (const item of choice.give ?? []) {
      if (!state.inventory.includes(item)) {
        state.inventory.push(item);
      }
    }

    for (const item of choice.remove ?? []) {
      const idx = state.inventory.indexOf(item);
      if (idx !== -1) state.inventory.splice(idx, 1);
    }

    for (const flag of choice.flags ?? []) {
      if (!state.flags.includes(flag)) {
        state.flags.push(flag);
      }
    }

    state.scene = choice.goto;
    this.enter(state);
    return { scene: this.data.scenes[state.scene], choice };
  }

  current(state: StoryState): StorySceneDef {
    return this.data.scenes[state.scene];
  }

  demonLevel(state: StoryState): number {
    return Math.max(0, Math.min(5, Math.floor(state.variables.demon ?? 1)));
  }
}
