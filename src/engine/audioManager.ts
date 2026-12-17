import type { GameSettings } from './config';
import type { SceneAudioFX } from './storyRuntime';

const SOUND_CATEGORIES: Record<string, 'music' | 'sfx'> = {
  hover: 'sfx',
  click: 'sfx',
  back: 'sfx',
  deny: 'sfx',
  tick: 'sfx',
  static: 'sfx',
  buzz: 'sfx',
  whisper: 'sfx',
  voice_hum: 'sfx',
  thump: 'sfx',
  footsteps: 'sfx',
  creak: 'sfx',
  sting: 'sfx',
  drone: 'music',
  wind: 'music',
};

const AMBIENT_EVENTS: Array<[string, number, [number, number]]> = [
  ['whisper', 3, [0.35, 0.7]],
  ['footsteps', 3, [0.4, 0.7]],
  ['thump', 2, [0.5, 0.9]],
  ['creak', 2, [0.4, 0.7]],
  ['voice_hum', 1, [0.4, 0.6]],
];

interface ActiveLoop {
  source: AudioBufferSourceNode;
  gainNode: GainNode;
  panner: StereoPannerNode;
  baseGain: number;
  category: 'music' | 'sfx';
  name: string;
  detune: number;
}

export class AudioManager {
  private settings: GameSettings;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delayWet: GainNode | null = null;

  private buffers = new Map<string, AudioBuffer>();
  private loadingPromise: Promise<void> | null = null;
  private loops = new Map<string, ActiveLoop>();
  private desiredLoops = new Map<string, { gain: number; fadeMs: number }>();

  public eventsOn = false;
  private eventTimer = 8.0;
  private lastEvent: string | null = null;

  private currentAudioFx: SceneAudioFX = {};
  private heartbeatTimer = 0;
  private heartbeatPhase = 0;
  private orbitTime = 0;
  private unlocked = false;

  constructor(settings: GameSettings) {
    this.settings = settings;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.musicBus = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();

      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 18000;
      this.musicFilter.Q.value = 0.8;

      this.delayNode = this.ctx.createDelay(1.5);
      this.delayNode.delayTime.value = 0.34;
      this.delayFeedback = this.ctx.createGain();
      this.delayFeedback.gain.value = 0.32;
      this.delayWet = this.ctx.createGain();
      this.delayWet.gain.value = 0.12;

      this.musicBus.connect(this.musicFilter);
      this.musicFilter.connect(this.masterGain);

      // Spatial echo send for horror ambience
      this.musicFilter.connect(this.delayNode);
      this.delayNode.connect(this.delayFeedback);
      this.delayFeedback.connect(this.delayNode);
      this.delayNode.connect(this.delayWet);
      this.delayWet.connect(this.masterGain);

      this.sfxBus.connect(this.masterGain);
      this.sfxBus.connect(this.delayNode);

      this.masterGain.connect(this.ctx.destination);
      this.applyVolumes();
    }
    return this.ctx;
  }

  public async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return;
      }
    }
    this.unlocked = ctx.state === 'running';
    if (this.unlocked) {
      // Start any loops that were queued before user gesture
      for (const [name, cfg] of this.desiredLoops.entries()) {
        if (!this.loops.has(name) && this.buffers.has(name)) {
          this.startLoopNode(name, cfg.gain, cfg.fadeMs);
        }
      }
    }
  }

  public async preload(onProgress?: (name: string, index: number, total: number) => void): Promise<void> {
    if (this.loadingPromise) return this.loadingPromise;
    const names = Object.keys(SOUND_CATEGORIES);
    const ctx = this.ensureContext();

    this.loadingPromise = (async () => {
      for (let i = 0; i < names.length; i++) {
        const name = names[i];
        onProgress?.(name, i, names.length);
        try {
          const resp = await fetch(`/assets/audio/_generated/${name}.wav`);
          if (resp.ok && ctx) {
            const arr = await resp.arrayBuffer();
            const decoded = await ctx.decodeAudioData(arr);
            this.buffers.set(name, decoded);
            // If this sound was already queued as a loop, spin it up now
            const desired = this.desiredLoops.get(name);
            if (desired && this.unlocked && !this.loops.has(name)) {
              this.startLoopNode(name, desired.gain, desired.fadeMs);
            }
          }
        } catch {
          // Graceful degradation if audio decoding fails
        }
      }
      onProgress?.('', names.length, names.length);
    })();

    return this.loadingPromise;
  }

  private volumeFor(category: 'music' | 'sfx'): number {
    return (
      this.settings.master_volume *
      (category === 'music' ? this.settings.music_volume : this.settings.sfx_volume)
    );
  }

  public applyVolumes(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.settings.master_volume, now, 0.03);
    }
    if (this.musicBus) {
      this.musicBus.gain.setTargetAtTime(this.settings.music_volume, now, 0.03);
    }
    if (this.sfxBus) {
      this.sfxBus.gain.setTargetAtTime(this.settings.sfx_volume, now, 0.03);
    }
  }

  public setSceneAudioFx(fx: SceneAudioFX = {}, threat = 1): void {
    this.currentAudioFx = fx;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.musicFilter) {
      const type = fx.filterType ?? 'lowpass';
      if (this.musicFilter.type !== type) this.musicFilter.type = type;
      const baseFreq = fx.filterFreq ?? (type === 'lowpass' ? Math.max(2200, 14000 - threat * 1800) : 600);
      this.musicFilter.frequency.setTargetAtTime(baseFreq, now, 0.45);
    }

    if (this.delayWet) {
      const wet = fx.reverbMix ?? 0.1 + threat * 0.04;
      this.delayWet.gain.setTargetAtTime(Math.min(0.45, wet), now, 0.4);
    }

    const detune = fx.droneDetune ?? (threat >= 4 ? -120 : 0);
    for (const loop of this.loops.values()) {
      loop.detune = detune;
      loop.source.detune.setTargetAtTime(detune, now, 0.6);
    }
  }

  public play(name: string, volume = 1.0, pan = 0.0, detuneCents = 0): void {
    const ctx = this.ensureContext();
    const buffer = this.buffers.get(name);
    if (!ctx || !buffer || ctx.state !== 'running') return;

    const category = SOUND_CATEGORIES[name] ?? 'sfx';
    const bus = category === 'music' ? this.musicBus : this.sfxBus;
    if (!bus) return;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    if (detuneCents !== 0) src.detune.value = detuneCents;

    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1.5, volume));

    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));

    src.connect(gain);
    gain.connect(panner);
    panner.connect(bus);
    src.start();
  }

  public playLoop(name: string, gain = 1.0, fadeMs = 2500): void {
    this.desiredLoops.set(name, { gain, fadeMs });
    if (this.loops.has(name)) return;
    if (this.ctx && this.ctx.state === 'running' && this.buffers.has(name)) {
      this.startLoopNode(name, gain, fadeMs);
    }
  }

  private startLoopNode(name: string, baseGain: number, fadeMs: number): void {
    const ctx = this.ctx;
    const buffer = this.buffers.get(name);
    if (!ctx || !buffer) return;

    const category = SOUND_CATEGORIES[name] ?? 'sfx';
    const bus = category === 'music' ? this.musicBus : this.sfxBus;
    if (!bus) return;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const gainNode = ctx.createGain();
    const now = ctx.currentTime;
    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.exponentialRampToValueAtTime(Math.max(0.001, baseGain), now + Math.max(0.05, fadeMs / 1000));

    const panner = ctx.createStereoPanner();
    panner.pan.value = 0;

    source.connect(gainNode);
    gainNode.connect(panner);
    panner.connect(bus);
    source.start();

    this.loops.set(name, {
      source,
      gainNode,
      panner,
      baseGain,
      category,
      name,
      detune: this.currentAudioFx.droneDetune ?? 0,
    });
  }

  public fadeOutAll(ms = 900): void {
    this.desiredLoops.clear();
    this.eventsOn = false;
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = Math.max(0.05, ms / 1000);

    for (const [name, loop] of this.loops.entries()) {
      try {
        loop.gainNode.gain.cancelScheduledValues(now);
        loop.gainNode.gain.setValueAtTime(Math.max(0.001, loop.gainNode.gain.value), now);
        loop.gainNode.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        loop.source.stop(now + dur + 0.05);
      } catch {
        // ignore stopped nodes
      }
      this.loops.delete(name);
    }
  }

  public startMenuAmbience(): void {
    this.setSceneAudioFx({ filterFreq: 14000, reverbMix: 0.16, heartbeatBpm: 0 }, 1);
    this.playLoop('drone', 0.85, 2200);
    this.playLoop('wind', 0.5, 2800);
    this.eventsOn = true;
    this.eventTimer = 5 + Math.random() * 6;
  }

  public triggerHeartbeat(intensity = 0.6): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.sfxBus) return;
    if (this.volumeFor('sfx') <= 0.01) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(54, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.18);

    const amp = Math.min(0.55, 0.22 * intensity);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(amp, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public update(dt: number): void {
    this.orbitTime += dt;

    // Spatial orbit panning for eerie surround movement
    if (this.ctx && this.currentAudioFx.spatialOrbit) {
      let idx = 0;
      for (const loop of this.loops.values()) {
        const pan = Math.sin(this.orbitTime * (0.45 + idx * 0.23)) * 0.65;
        loop.panner.pan.setTargetAtTime(pan, this.ctx.currentTime, 0.1);
        idx++;
      }
    }

    // Dynamic heartbeat synthesis when heartbeatBpm is active
    const bpm = this.currentAudioFx.heartbeatBpm ?? 0;
    if (bpm > 0 && this.ctx && this.ctx.state === 'running') {
      const beatInterval = 60 / bpm;
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        if (this.heartbeatPhase === 0) {
          this.triggerHeartbeat(0.95);
          this.heartbeatTimer = 0.22;
          this.heartbeatPhase = 1;
        } else {
          this.triggerHeartbeat(0.6);
          this.heartbeatTimer = Math.max(0.25, beatInterval - 0.22);
          this.heartbeatPhase = 0;
        }
      }
    }

    if (!this.eventsOn || !this.ctx || this.ctx.state !== 'running') return;

    this.eventTimer -= dt;
    if (this.eventTimer <= 0) {
      this.eventTimer = 10 + Math.random() * 16;
      const pool = AMBIENT_EVENTS.filter((e) => e[0] !== this.lastEvent);
      const totalWeight = pool.reduce((sum, e) => sum + e[1], 0);
      let r = Math.random() * totalWeight;
      let chosen = pool[0];
      for (const item of pool) {
        r -= item[1];
        if (r <= 0) {
          chosen = item;
          break;
        }
      }
      this.lastEvent = chosen[0];
      const vol = chosen[2][0] + Math.random() * (chosen[2][1] - chosen[2][0]);
      const pan = -0.85 + Math.random() * 1.7;
      this.play(chosen[0], vol, pan);
    }
  }
}
