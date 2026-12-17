import { DEFAULT_SETTINGS, type GameSettings } from './config';

const SETTINGS_KEY = 'hollow_ward_settings';

export class SettingsManager {
  public data: GameSettings;

  constructor() {
    this.data = this.load();
  }

  load(): GameSettings {
    const out: GameSettings = { ...DEFAULT_SETTINGS, resolution: [...DEFAULT_SETTINGS.resolution] };
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GameSettings>;
        if (typeof parsed.master_volume === 'number') out.master_volume = parsed.master_volume;
        if (typeof parsed.music_volume === 'number') out.music_volume = parsed.music_volume;
        if (typeof parsed.sfx_volume === 'number') out.sfx_volume = parsed.sfx_volume;
        if (typeof parsed.fullscreen === 'boolean') out.fullscreen = parsed.fullscreen;
        if (typeof parsed.reduced_motion === 'boolean') out.reduced_motion = parsed.reduced_motion;
        if (Array.isArray(parsed.resolution) && parsed.resolution.length === 2) {
          out.resolution = [Number(parsed.resolution[0]), Number(parsed.resolution[1])];
        }
      }
    } catch {
      // ignore
    }
    return out;
  }

  save(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.data));
    } catch {
      // ignore
    }
  }
}
