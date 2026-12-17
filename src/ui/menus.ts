import type { AudioManager } from '../engine/audioManager';
import { BUILD_LABEL, INTERNAL_H as H, INTERNAL_W as W } from '../engine/config';
import { drawSpacedText } from '../engine/gfx';
import type { SaveManager } from '../engine/saveManager';
import type { SettingsManager } from '../engine/settingsManager';
import { AtmosphereBackdrop } from './menuBackground';
import { TitleCard } from './titleCard';
import { MenuButton, SliderRow, ToggleRow } from './widgets';

export interface SceneCallbacks {
  onNewGame: () => void;
  onContinue: () => void;
  onSettings: () => void;
  onCredits: () => void;
  onExit: () => void;
  onBack: () => void;
}

export class MainMenuScene {
  private audio: AudioManager;
  private saves: SaveManager;
  private cb: SceneCallbacks;
  private backdrop: AtmosphereBackdrop;
  private title = new TitleCard();
  private buttons: MenuButton[] = [];
  private focusIdx = 0;

  constructor(audio: AudioManager, saves: SaveManager, cb: SceneCallbacks) {
    this.audio = audio;
    this.saves = saves;
    this.cb = cb;
    this.backdrop = new AtmosphereBackdrop(audio);
    this.rebuildButtons();
  }

  private rebuildButtons(): void {
    const startY = 290;
    const step = 48;
    const items: Array<{ label: string; action: () => void }> = [];

    if (this.saves.hasSave()) {
      items.push({ label: 'CONTINUE CASE', action: () => this.cb.onContinue() });
    }
    items.push(
      { label: 'ENTER THE WARD', action: () => this.cb.onNewGame() },
      { label: 'SETTINGS', action: () => this.cb.onSettings() },
      { label: 'CREDITS', action: () => this.cb.onCredits() },
      { label: 'EXIT', action: () => this.cb.onExit() },
    );

    this.buttons = items.map(
      (item, idx) =>
        new MenuButton(
          item.label,
          { x: 96, y: startY + idx * step, w: 360, h: 42 },
          item.action,
        ),
    );
    this.focusIdx = 0;
    this.syncFocus();
  }

  private syncFocus(): void {
    this.buttons.forEach((b, i) => {
      b.focused = i === this.focusIdx;
    });
  }

  public onEnter(): void {
    this.rebuildButtons();
    this.audio.startMenuAmbience();
  }

  public handlePointerMove(x: number, y: number): void {
    this.buttons.forEach((b, idx) => {
      const hit = b.hitTest(x, y);
      if (hit && !b.hovered) {
        this.audio.play('hover', 0.45);
        this.focusIdx = idx;
        this.syncFocus();
      }
      b.hovered = hit;
    });
  }

  public handleClick(x: number, y: number): void {
    for (const b of this.buttons) {
      if (b.hitTest(x, y)) {
        this.audio.play('click', 0.65);
        b.onClick();
        return;
      }
    }
  }

  public handlePointerUp(): void {
    // noop
  }

  public handleKey(key: string): void {
    if (key === 'Escape') {
      this.focusIdx = this.buttons.length - 1;
      this.syncFocus();
      this.audio.play('hover', 0.45);
    } else if (key === 'ArrowUp' || key === 'w' || key === 'W') {
      this.focusIdx = (this.focusIdx - 1 + this.buttons.length) % this.buttons.length;
      this.syncFocus();
      this.audio.play('hover', 0.45);
    } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
      this.focusIdx = (this.focusIdx + 1) % this.buttons.length;
      this.syncFocus();
      this.audio.play('hover', 0.45);
    } else if (key === 'Enter' || key === ' ') {
      const target = this.buttons[this.focusIdx];
      if (target) {
        this.audio.play('click', 0.65);
        target.onClick();
      }
    }
  }

  public update(dt: number, mouseX: number, mouseY: number): void {
    this.backdrop.update(dt, mouseX, mouseY);
    this.title.update(dt);
    for (const b of this.buttons) b.update(dt);
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    this.backdrop.draw(ctx);
    this.title.draw(ctx, 96, 134, this.backdrop.lightLevel);

    for (const b of this.buttons) {
      b.draw(ctx);
    }

    ctx.save();
    ctx.font = '400 11px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(148, 142, 134, 0.64)';
    ctx.textBaseline = 'bottom';
    drawSpacedText(ctx, BUILD_LABEL, 96, H - 34, 1.4);

    if (!this.audio.isUnlocked()) {
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(195, 178, 160, 0.62)';
      ctx.fillText('CLICK OR PRESS ANY KEY TO ENABLE AUDIO', W - 54, H - 34);
    }
    ctx.restore();
  }
}

export class SettingsMenuScene {
  private audio: AudioManager;
  private settings: SettingsManager;
  private cb: SceneCallbacks;
  private backdrop: AtmosphereBackdrop;

  private sliders: SliderRow[] = [];
  private toggles: ToggleRow[] = [];
  private backBtn!: MenuButton;
  private focusIdx = 0;

  constructor(audio: AudioManager, settings: SettingsManager, cb: SceneCallbacks) {
    this.audio = audio;
    this.settings = settings;
    this.cb = cb;
    this.backdrop = new AtmosphereBackdrop(audio);
    this.buildWidgets();
  }

  private buildWidgets(): void {
    const x = 96;
    const w = 520;
    const y0 = 220;
    const step = 54;

    this.sliders = [
      new SliderRow('MASTER VOLUME', { x, y: y0, w, h: 42 }, this.settings.data.master_volume, (v) => {
        this.settings.data.master_volume = v;
        this.audio.applyVolumes();
        this.settings.save();
      }),
      new SliderRow('AMBIENCE VOLUME', { x, y: y0 + step, w, h: 42 }, this.settings.data.music_volume, (v) => {
        this.settings.data.music_volume = v;
        this.audio.applyVolumes();
        this.settings.save();
      }),
      new SliderRow('SFX VOLUME', { x, y: y0 + step * 2, w, h: 42 }, this.settings.data.sfx_volume, (v) => {
        this.settings.data.sfx_volume = v;
        this.audio.applyVolumes();
        this.settings.save();
      }),
    ];

    this.toggles = [
      new ToggleRow('REDUCED MOTION', { x, y: y0 + step * 3, w, h: 42 }, Boolean(this.settings.data.reduced_motion), (v) => {
        this.settings.data.reduced_motion = v;
        this.settings.save();
      }),
      new ToggleRow('FULLSCREEN', { x, y: y0 + step * 4, w, h: 42 }, Boolean(this.settings.data.fullscreen), (v) => {
        this.settings.data.fullscreen = v;
        this.settings.save();
        if (typeof document !== 'undefined') {
          if (v && document.documentElement.requestFullscreen) {
            document.documentElement.requestFullscreen().catch(() => {});
          } else if (!v && document.fullscreenElement && document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
          }
        }
      }),
    ];

    this.backBtn = new MenuButton('RETURN', { x, y: y0 + step * 5 + 18, w: 260, h: 42 }, () => {
      this.cb.onBack();
    });

    this.focusIdx = 0;
    this.syncFocus();
  }

  private get rowCount(): number {
    return this.sliders.length + this.toggles.length + 1;
  }

  private syncFocus(): void {
    this.sliders.forEach((s, i) => {
      s.focused = i === this.focusIdx;
    });
    this.toggles.forEach((t, i) => {
      t.focused = i + this.sliders.length === this.focusIdx;
    });
    this.backBtn.focused = this.focusIdx === this.rowCount - 1;
  }

  public onEnter(): void {
    this.buildWidgets();
  }

  public handlePointerMove(x: number, y: number): void {
    for (let i = 0; i < this.sliders.length; i++) {
      const s = this.sliders[i];
      if (s.dragging) {
        s.setFromPointer(x);
      }
      const hit = s.hitTest(x, y);
      if (hit && !s.hovered) {
        this.audio.play('hover', 0.4);
        this.focusIdx = i;
        this.syncFocus();
      }
      s.hovered = hit;
    }

    for (let i = 0; i < this.toggles.length; i++) {
      const t = this.toggles[i];
      const hit = t.hitTest(x, y);
      if (hit && !t.hovered) {
        this.audio.play('hover', 0.4);
        this.focusIdx = this.sliders.length + i;
        this.syncFocus();
      }
      t.hovered = hit;
    }

    const backHit = this.backBtn.hitTest(x, y);
    if (backHit && !this.backBtn.hovered) {
      this.audio.play('hover', 0.4);
      this.focusIdx = this.rowCount - 1;
      this.syncFocus();
    }
    this.backBtn.hovered = backHit;
  }

  public handleClick(x: number, y: number): void {
    for (const s of this.sliders) {
      if (s.hitTest(x, y)) {
        s.dragging = true;
        s.setFromPointer(x);
        this.audio.play('tick', 0.4);
        return;
      }
    }
    for (const t of this.toggles) {
      if (t.hitTest(x, y)) {
        t.toggle();
        this.audio.play('click', 0.55);
        return;
      }
    }
    if (this.backBtn.hitTest(x, y)) {
      this.audio.play('back', 0.55);
      this.backBtn.onClick();
    }
  }

  public handlePointerUp(): void {
    for (const s of this.sliders) s.dragging = false;
  }

  public handleKey(key: string): void {
    if (key === 'Escape') {
      this.audio.play('back', 0.55);
      this.cb.onBack();
      return;
    }
    if (key === 'ArrowUp' || key === 'w' || key === 'W') {
      this.focusIdx = (this.focusIdx - 1 + this.rowCount) % this.rowCount;
      this.syncFocus();
      this.audio.play('hover', 0.4);
      return;
    }
    if (key === 'ArrowDown' || key === 's' || key === 'S') {
      this.focusIdx = (this.focusIdx + 1) % this.rowCount;
      this.syncFocus();
      this.audio.play('hover', 0.4);
      return;
    }

    if (this.focusIdx < this.sliders.length) {
      const s = this.sliders[this.focusIdx];
      if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
        s.nudge(-0.05);
        this.audio.play('tick', 0.35);
      } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
        s.nudge(0.05);
        this.audio.play('tick', 0.35);
      }
    } else if (this.focusIdx < this.sliders.length + this.toggles.length) {
      if (key === 'Enter' || key === ' ') {
        this.toggles[this.focusIdx - this.sliders.length].toggle();
        this.audio.play('click', 0.55);
      }
    } else if (key === 'Enter' || key === ' ') {
      this.audio.play('back', 0.55);
      this.cb.onBack();
    }
  }

  public update(dt: number, mouseX: number, mouseY: number): void {
    this.backdrop.update(dt, mouseX, mouseY);
    this.backBtn.update(dt);
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    this.backdrop.draw(ctx);

    ctx.save();
    ctx.font = '700 34px "Cinzel", Georgia, serif';
    ctx.fillStyle = '#ddd4c4';
    ctx.textBaseline = 'top';
    drawSpacedText(ctx, 'SETTINGS', 96, 134, 5);
    ctx.fillStyle = 'rgba(150, 26, 26, 0.55)';
    ctx.fillRect(96, 184, 340, 1);
    ctx.restore();

    for (const s of this.sliders) s.draw(ctx);
    for (const t of this.toggles) t.draw(ctx);
    this.backBtn.draw(ctx);
  }
}

export class CreditsMenuScene {
  private audio: AudioManager;
  private cb: SceneCallbacks;
  private backdrop: AtmosphereBackdrop;
  private backBtn: MenuButton;

  constructor(audio: AudioManager, cb: SceneCallbacks) {
    this.audio = audio;
    this.cb = cb;
    this.backdrop = new AtmosphereBackdrop(audio);
    this.backBtn = new MenuButton('RETURN', { x: 96, y: 552, w: 240, h: 42 }, () => {
      this.cb.onBack();
    });
    this.backBtn.focused = true;
  }

  public onEnter(): void {
    this.backBtn.focused = true;
  }

  public handlePointerMove(x: number, y: number): void {
    const hit = this.backBtn.hitTest(x, y);
    if (hit && !this.backBtn.hovered) this.audio.play('hover', 0.4);
    this.backBtn.hovered = hit;
  }

  public handleClick(x: number, y: number): void {
    if (this.backBtn.hitTest(x, y)) {
      this.audio.play('back', 0.55);
      this.cb.onBack();
    }
  }

  public handlePointerUp(): void {
    // noop
  }

  public handleKey(key: string): void {
    if (key === 'Escape' || key === 'Enter' || key === ' ') {
      this.audio.play('back', 0.55);
      this.cb.onBack();
    }
  }

  public update(dt: number, mouseX: number, mouseY: number): void {
    this.backdrop.update(dt, mouseX, mouseY);
    this.backBtn.update(dt);
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    this.backdrop.draw(ctx);

    ctx.save();
    ctx.font = '700 34px "Cinzel", Georgia, serif';
    ctx.fillStyle = '#ddd4c4';
    ctx.textBaseline = 'top';
    drawSpacedText(ctx, 'CREDITS', 96, 134, 5);
    ctx.fillStyle = 'rgba(150, 26, 26, 0.55)';
    ctx.fillRect(96, 184, 340, 1);

    const lines = [
      ['ENGINE', 'HOLLOW WARD PRESENTATION ENGINE'],
      ['CASE FILE', 'THE DEMON  —  27 SCENES · 4 ENDINGS'],
      ['AUDIO DSP', 'PROCEDURAL WAV FOLEY · SPATIAL WEB AUDIO'],
      ['CONTROLS', 'W/S OR ARROWS · ENTER · F5 SAVE · TAB LOG'],
    ];

    let y = 236;
    for (const [k, v] of lines) {
      ctx.font = '500 12px "IBM Plex Mono", monospace';
      ctx.fillStyle = 'rgba(182, 54, 48, 0.85)';
      drawSpacedText(ctx, k, 96, y, 2);

      ctx.font = '400 20px "EB Garamond", Georgia, serif';
      ctx.fillStyle = '#d4cbbd';
      ctx.fillText(v, 96, y + 22);
      y += 72;
    }

    ctx.font = '400 11px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(130, 125, 118, 0.5)';
    ctx.fillText(`RESOLUTION ${W}x${H}`, 96, H - 36);
    ctx.restore();

    this.backBtn.draw(ctx);
  }
}
