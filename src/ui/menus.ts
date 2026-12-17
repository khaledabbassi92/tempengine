import type { AudioManager } from '../engine/audioManager';
import {
  BUILD_LABEL,
  GAME_TAGLINE,
  GAME_TITLE,
  INTERNAL_H as H,
  INTERNAL_W as W,
  RESOLUTIONS,
} from '../engine/config';
import { clamp, createHorizontalGradientCanvas, drawSpacedText } from '../engine/gfx';
import type { SaveManager } from '../engine/saveManager';
import type { SettingsManager } from '../engine/settingsManager';
import { TitleCard } from './titleCard';
import {
  ChoiceRow,
  MenuButton,
  type MenuItem,
  SliderRow,
  ToggleRow,
  pointInRect,
} from './widgets';

export interface SceneCallbacks {
  onNewGame: () => void;
  onContinue: () => void;
  onSettings: () => void;
  onCredits: () => void;
  onMainMenu: () => void;
  onQuit: () => void;
  onApplyFullscreen: (fs: boolean) => void;
}

export interface CanvasMenuScene {
  usesBackdrop: boolean;
  onEnter(): void;
  update(dt: number): void;
  draw(ctx: CanvasRenderingContext2D): void;
  handleKey(key: string): void;
  handleMouseMove(px: number, py: number): void;
  handleMouseDown(px: number, py: number): void;
  handleMouseUp(): void;
}

export class MainMenuScene implements CanvasMenuScene {
  public readonly usesBackdrop = true;
  private audio: AudioManager;
  private title: TitleCard;
  private buttons: MenuButton[] = [];
  private selected = 0;
  private time = 0;
  private shade = createHorizontalGradientCanvas(980, H, [0, 0, 0], 210, 0);

  constructor(audio: AudioManager, saves: SaveManager, cb: SceneCallbacks) {
    this.audio = audio;
    this.title = new TitleCard(GAME_TITLE, GAME_TAGLINE, [92, 92]);

    const font = '500 32px "EB Garamond", Georgia, serif';
    const entries: Array<[string, () => void, boolean]> = [
      ['NEW GAME', cb.onNewGame, true],
      ['CONTINUE', cb.onContinue, saves.hasSave()],
      ['SETTINGS', cb.onSettings, true],
      ['CREDITS', cb.onCredits, true],
      ['QUIT', cb.onQuit, true],
    ];

    this.buttons = entries.map(
      ([label, action, enabled], i) =>
        new MenuButton(label, 100, 312 + i * 62, font, action, enabled),
    );
  }

  public onEnter(): void {
    this.time = 0;
    this.audio.startMenuAmbience();
  }

  private select(i: number): void {
    if (i !== this.selected) {
      this.selected = i;
      this.audio.play('hover', 0.8);
    }
  }

  private activate(i: number): void {
    const b = this.buttons[i];
    if (!b.enabled) {
      this.audio.play('deny', 0.8);
      return;
    }
    b.flash = 1.0;
    this.title.poke();
    this.audio.play('click');
    b.action();
  }

  public handleKey(key: string): void {
    if (key === 'ArrowDown' || key === 's' || key === 'S') {
      this.select((this.selected + 1) % this.buttons.length);
    } else if (key === 'ArrowUp' || key === 'w' || key === 'W') {
      this.select((this.selected - 1 + this.buttons.length) % this.buttons.length);
    } else if (key === 'Enter' || key === ' ') {
      this.activate(this.selected);
    }
  }

  public handleMouseMove(px: number, py: number): void {
    for (let i = 0; i < this.buttons.length; i++) {
      if (pointInRect(px, py, this.buttons[i].rect)) {
        this.select(i);
        break;
      }
    }
  }

  public handleMouseDown(px: number, py: number): void {
    for (let i = 0; i < this.buttons.length; i++) {
      if (pointInRect(px, py, this.buttons[i].rect)) {
        this.select(i);
        this.activate(i);
        break;
      }
    }
  }

  public handleMouseUp(): void {}

  public update(dt: number): void {
    this.time += dt;
    this.title.update(dt);
    for (let i = 0; i < this.buttons.length; i++) {
      this.buttons[i].update(dt, i === this.selected);
    }
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    ctx.drawImage(this.shade, 0, 0);
    this.title.draw(ctx, clamp((this.time - 0.3) / 1.5));

    for (let i = 0; i < this.buttons.length; i++) {
      this.buttons[i].draw(ctx, clamp((this.time - 0.9 - i * 0.14) / 0.6));
    }

    const foot = clamp((this.time - 2.2) / 1.4);
    if (foot > 0.01) {
      ctx.save();
      ctx.font = '400 13px "IBM Plex Mono", monospace';
      ctx.textBaseline = 'top';
      ctx.fillStyle = `rgba(94, 88, 84, ${foot.toFixed(3)})`;
      drawSpacedText(ctx, BUILD_LABEL, 100, H - 36, 2);
      ctx.restore();
    }
  }
}

export class SettingsMenuScene implements CanvasMenuScene {
  public readonly usesBackdrop = true;
  private audio: AudioManager;
  private settings: SettingsManager;
  private cb: SceneCallbacks;
  private items: MenuItem[] = [];
  private backBtn: MenuButton;
  private selected = 0;
  private time = 0;
  private shade = createHorizontalGradientCanvas(W, H, [0, 0, 0], 215, 120);

  constructor(audio: AudioManager, settings: SettingsManager, cb: SceneCallbacks) {
    this.audio = audio;
    this.settings = settings;
    this.cb = cb;

    const font = '500 26px "EB Garamond", Georgia, serif';
    const small = '400 18px "IBM Plex Mono", monospace';
    const x = 100;
    const y0 = 195;
    const dy = 60;
    const st = settings.data;

    const tick = () => this.audio.play('tick', 0.6);
    const test = () => this.audio.play('click', 0.7);

    const makeVol = (key: 'master_volume' | 'music_volume' | 'sfx_volume') => ({
      get: () => st[key],
      set: (v: number) => {
        st[key] = v;
        this.audio.applyVolumes();
      },
    });

    const master = makeVol('master_volume');
    const music = makeVol('music_volume');
    const sfx = makeVol('sfx_volume');

    const rows: MenuItem[] = [
      new SliderRow('MASTER VOLUME', x, y0, font, small, master.get, master.set, tick, test),
      new SliderRow('MUSIC VOLUME', x, y0 + dy, font, small, music.get, music.set, tick, test),
      new SliderRow('EFFECTS VOLUME', x, y0 + 2 * dy, font, small, sfx.get, sfx.set, tick, test),
      new ToggleRow(
        'FULLSCREEN',
        x,
        y0 + 3 * dy,
        font,
        small,
        () => st.fullscreen,
        (v) => {
          st.fullscreen = v;
          this.cb.onApplyFullscreen(v);
        },
        test,
      ),
      new ChoiceRow(
        'RESOLUTION',
        x,
        y0 + 4 * dy,
        font,
        small,
        RESOLUTIONS,
        () => st.resolution,
        (r) => {
          st.resolution = r;
        },
        test,
      ),
      new ToggleRow(
        'REDUCED MOTION',
        x,
        y0 + 5 * dy,
        font,
        small,
        () => Boolean(st.reduced_motion),
        (v) => {
          st.reduced_motion = v;
        },
        test,
      ),
    ];

    this.backBtn = new MenuButton('RETURN TO MAIN MENU', x, y0 + 6 * dy + 16, font, () => this.back());
    this.items = [...rows, this.backBtn];
  }

  public onEnter(): void {
    this.time = 0;
  }

  private back(): void {
    this.settings.save();
    this.audio.play('back');
    this.cb.onMainMenu();
  }

  private select(i: number): void {
    if (i !== this.selected) {
      this.selected = i;
      this.audio.play('hover', 0.6);
    }
  }

  public handleKey(key: string): void {
    if (key === 'Escape') {
      this.back();
    } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
      this.select((this.selected + 1) % this.items.length);
    } else if (key === 'ArrowUp' || key === 'w' || key === 'W') {
      this.select((this.selected - 1 + this.items.length) % this.items.length);
    } else {
      const item = this.items[this.selected];
      if (item === this.backBtn) {
        if (key === 'Enter' || key === ' ') this.back();
      } else {
        item.key?.(key);
      }
    }
  }

  public handleMouseMove(px: number, py: number): void {
    for (const row of this.items) row.mouseMotion?.(px, py);
    const dragging = this.items.some((r) => (r as SliderRow).dragging);
    if (!dragging) {
      for (let i = 0; i < this.items.length; i++) {
        if (pointInRect(px, py, this.items[i].rect)) {
          this.select(i);
          break;
        }
      }
    }
  }

  public handleMouseDown(px: number, py: number): void {
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      if (pointInRect(px, py, item.rect)) {
        this.select(i);
        if (item === this.backBtn) {
          this.backBtn.flash = 1.0;
          this.back();
        } else {
          item.mouseDown?.(px, py);
        }
        break;
      }
    }
  }

  public handleMouseUp(): void {
    for (const row of this.items) row.mouseUp?.();
  }

  public update(dt: number): void {
    this.time += dt;
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].update(dt, i === this.selected);
    }
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    ctx.drawImage(this.shade, 0, 0);
    const e = clamp(this.time / 0.6);
    ctx.save();
    ctx.font = '700 44px "Cinzel", Georgia, serif';
    ctx.textBaseline = 'top';
    ctx.fillStyle = `rgba(205, 197, 184, ${e.toFixed(3)})`;
    drawSpacedText(ctx, 'SETTINGS', 100, 92, 10);
    ctx.restore();

    for (let i = 0; i < this.items.length; i++) {
      this.items[i].draw(ctx, clamp((this.time - 0.15 - i * 0.07) / 0.45));
    }
  }
}

const CREDIT_LINES: Array<[string, 'title' | 'sub' | 'role' | 'name' | '']> = [
  ['HOLLOW WARD', 'title'],
  ['a psychological horror visual novel engine', 'sub'],
  ['', ''],
  ['Original engine & story', 'role'],
  ['Khaled Abbassi — Game-Engnie-2', 'name'],
  ['', ''],
  ['Web presentation runtime', 'role'],
  ['HTML5 Canvas · Web Audio DSP · Data-Driven Scenes', 'name'],
  ['', ''],
  ['Audio & atmospheric rendering', 'role'],
  ['Procedural audio buffers & dynamic lighting', 'name'],
];

export class CreditsMenuScene implements CanvasMenuScene {
  public readonly usesBackdrop = true;
  private audio: AudioManager;
  private cb: SceneCallbacks;
  private backBtn: MenuButton;
  private time = 0;
  private shade = createHorizontalGradientCanvas(W, H, [0, 0, 0], 215, 120);

  constructor(audio: AudioManager, cb: SceneCallbacks) {
    this.audio = audio;
    this.cb = cb;
    this.backBtn = new MenuButton(
      'RETURN',
      100,
      620,
      '500 28px "EB Garamond", Georgia, serif',
      () => this.back(),
    );
  }

  public onEnter(): void {
    this.time = 0;
  }

  private back(): void {
    this.audio.play('back');
    this.cb.onMainMenu();
  }

  public handleKey(key: string): void {
    if (key === 'Escape' || key === 'Enter' || key === ' ') this.back();
  }

  public handleMouseMove(_px: number, _py: number): void {}

  public handleMouseDown(px: number, py: number): void {
    if (pointInRect(px, py, this.backBtn.rect)) {
      this.backBtn.flash = 1.0;
      this.audio.play('click');
      this.back();
    }
  }

  public handleMouseUp(): void {}

  public update(dt: number): void {
    this.time += dt;
    this.backBtn.update(dt, true);
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    ctx.drawImage(this.shade, 0, 0);
    let y = 90;
    ctx.save();
    ctx.textBaseline = 'top';
    for (let i = 0; i < CREDIT_LINES.length; i++) {
      const [text, kind] = CREDIT_LINES[i];
      if (!text || !kind) {
        y += 22;
        continue;
      }
      const alpha = clamp((this.time - 0.2 - i * 0.12) / 0.6);
      const colors: Record<string, string> = {
        title: `rgba(205, 197, 184, ${alpha})`,
        sub: `rgba(128, 120, 112, ${alpha})`,
        role: `rgba(165, 42, 42, ${alpha})`,
        name: `rgba(208, 200, 188, ${alpha})`,
      };
      const fonts: Record<string, string> = {
        title: '700 54px "Cinzel", Georgia, serif',
        sub: 'italic 22px "EB Garamond", Georgia, serif',
        role: '500 15px "IBM Plex Mono", monospace',
        name: '400 28px "EB Garamond", Georgia, serif',
      };
      ctx.font = fonts[kind];
      ctx.fillStyle = colors[kind];
      drawSpacedText(ctx, text, 100, y, kind === 'title' || kind === 'role' ? 7 : 2);
      y += kind === 'title' ? 60 : kind === 'name' ? 36 : 28;
    }
    ctx.restore();
    this.backBtn.draw(ctx, clamp((this.time - 1.3) / 0.5));
  }
}
