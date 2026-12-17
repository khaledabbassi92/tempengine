export const INTERNAL_W = 1280;
export const INTERNAL_H = 720;
export const FPS = 60;

export const GAME_TITLE = 'HOLLOW WARD';
export const GAME_TAGLINE = 'something is still awake';
export const BUILD_LABEL = 'BUILD 0.2  -  STORY ENGINE  -  THE DEMON';

export const RESOLUTIONS: Array<[number, number]> = [
  [1024, 576],
  [1280, 720],
  [1366, 768],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
];

export interface GameSettings {
  master_volume: number;
  music_volume: number;
  sfx_volume: number;
  fullscreen: boolean;
  resolution: [number, number];
  reduced_motion?: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  master_volume: 0.8,
  music_volume: 0.7,
  sfx_volume: 0.8,
  fullscreen: false,
  resolution: [1280, 720],
  reduced_motion: false,
};
