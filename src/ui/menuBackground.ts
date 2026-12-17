import type { AudioManager } from '../engine/audioManager';
import { INTERNAL_H as H, INTERNAL_W as W } from '../engine/config';
import {
  SeededRandom,
  approach,
  clamp,
  createHorizontalGradientCanvas,
  createOffscreenCanvas,
  createRadialGlowCanvas,
  createVignetteCanvas,
} from '../engine/gfx';

interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

class FlickerLight {
  public level = 0.85;
  public justSpiked = false;
  private target = 0.85;
  private timer = 0.15;
  private blackout = 0;
  private nextBlackout = 11;
  private rng = new SeededRandom(901);

  update(dt: number): void {
    this.justSpiked = false;
    if (this.blackout > 0) {
      this.blackout -= dt;
      this.level = approach(this.level, 0.08, 22, dt);
      return;
    }

    this.nextBlackout -= dt;
    if (this.nextBlackout <= 0) {
      this.blackout = this.rng.uniform(0.18, 0.55);
      this.nextBlackout = this.rng.uniform(9, 24);
      this.justSpiked = true;
      return;
    }

    this.timer -= dt;
    if (this.timer <= 0) {
      const r = this.rng.random();
      if (r < 0.08) {
        this.target = this.rng.uniform(0.22, 0.45);
        this.timer = this.rng.uniform(0.04, 0.12);
        this.justSpiked = true;
      } else if (r < 0.25) {
        this.target = this.rng.uniform(0.65, 0.92);
        this.timer = this.rng.uniform(0.08, 0.22);
      } else {
        this.target = this.rng.uniform(0.84, 1.0);
        this.timer = this.rng.uniform(0.25, 0.8);
      }
    }
    this.level = approach(this.level, this.target, 16, dt);
  }
}

class Watcher {
  private active = false;
  private alpha = 0;
  private timer = 0;
  private nextAppear = 8;
  private x = W * 0.72;
  private y = H * 0.56;
  private blinkTimer = 0;
  private rng = new SeededRandom(5150);

  update(dt: number, lightLevel: number): void {
    if (!this.active) {
      this.nextAppear -= dt * (lightLevel < 0.5 ? 1.7 : 1.0);
      if (this.nextAppear <= 0) {
        this.active = true;
        this.timer = this.rng.uniform(3.2, 6.5);
        this.x = this.rng.uniform(W * 0.62, W * 0.86);
        this.y = this.rng.uniform(H * 0.48, H * 0.62);
        this.blinkTimer = this.rng.uniform(1.1, 2.8);
      }
      return;
    }

    this.timer -= dt;
    this.blinkTimer -= dt;
    if (this.blinkTimer <= -0.11) {
      this.blinkTimer = this.rng.uniform(1.4, 3.2);
    }

    const fadeTarget = this.timer > 0.7 ? (lightLevel < 0.4 ? 0.85 : 0.42) : 0;
    this.alpha = approach(this.alpha, fadeTarget, 4.5, dt);

    if (this.timer <= 0 && this.alpha < 0.02) {
      this.active = false;
      this.alpha = 0;
      this.nextAppear = this.rng.uniform(9, 19);
    }
  }

  draw(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
    if (!this.active || this.alpha <= 0.02) return;
    if (this.blinkTimer <= 0 && this.blinkTimer > -0.11) return;

    const px = this.x + ox * 0.6;
    const py = this.y + oy * 0.6;

    ctx.save();
    ctx.fillStyle = `rgba(4, 4, 6, ${(this.alpha * 0.65).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(px, py + 58, 28, 84, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py - 24, 17, 0, Math.PI * 2);
    ctx.fill();

    const eyeAlpha = clamp(this.alpha * 0.9);
    ctx.fillStyle = `rgba(195, 42, 34, ${eyeAlpha.toFixed(3)})`;
    ctx.shadowColor = 'rgba(180, 20, 20, 0.7)';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(px - 6, py - 26, 2.1, 0, Math.PI * 2);
    ctx.arc(px + 6, py - 26, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export class AtmosphereBackdrop {
  private audio: AudioManager;
  private rng = new SeededRandom(707);
  private flicker = new FlickerLight();
  private watcher = new Watcher();
  private motes: DustMote[] = [];

  private bulbGlow: HTMLCanvasElement;
  private cursorGlow: HTMLCanvasElement;
  private vignette: HTMLCanvasElement;
  private leftShade: HTMLCanvasElement;
  private corridorCanvas: HTMLCanvasElement;
  private menuArt: HTMLImageElement | null = null;
  private menuArtReady = false;

  private swayT = 0;
  private camX = 0;
  private camY = 0;
  private pointerX = W * 0.5;
  private pointerY = H * 0.5;

  public get lightLevel(): number {
    return this.flicker.level;
  }

  constructor(audio: AudioManager) {
    this.audio = audio;

    for (let i = 0; i < 42; i++) {
      this.motes.push({
        x: this.rng.uniform(0, W),
        y: this.rng.uniform(0, H),
        vx: this.rng.uniform(-6, 6),
        vy: this.rng.uniform(-14, -3),
        size: this.rng.uniform(1.0, 2.4),
        alpha: this.rng.uniform(0.08, 0.32),
        phase: this.rng.uniform(0, Math.PI * 2),
      });
    }

    this.bulbGlow = createRadialGlowCanvas(290, [196, 174, 134], 0.34, 2.1);
    this.cursorGlow = createRadialGlowCanvas(190, [160, 170, 165], 0.14, 2.2);
    this.vignette = createVignetteCanvas(W, H, 15, 220, [0.46, 0.48], 1.85);
    this.leftShade = createHorizontalGradientCanvas(Math.round(W * 0.52), H, [4, 4, 6], 205, 0);
    this.corridorCanvas = this.bakeCorridor();

    if (typeof Image !== 'undefined') {
      const img = new Image();
      img.onload = () => {
        this.menuArt = img;
        this.menuArtReady = true;
      };
      img.src = '/assets/images/main_menu.jpg';
    }
  }

  private bakeCorridor(): HTMLCanvasElement {
    const c = createOffscreenCanvas(W, H);
    const ctx = c.getContext('2d')!;

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#07080a');
    bg.addColorStop(0.55, '#0c0d10');
    bg.addColorStop(1, '#040406');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle hospital corridor perspective lines shifted right so menu text sits in shadow
    const vpX = W * 0.72;
    const vpY = H * 0.48;
    ctx.strokeStyle = 'rgba(130, 138, 134, 0.08)';
    ctx.lineWidth = 1;
    const corners: Array<[number, number]> = [
      [W * 0.25, 0],
      [W, 0],
      [W, H],
      [W * 0.25, H],
    ];
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.moveTo(vpX, vpY);
      ctx.lineTo(cx, cy);
      ctx.stroke();
    }

    // Tile seams and doorway ribs
    for (let i = 1; i <= 5; i++) {
      const k = Math.pow(i / 6, 1.5);
      const rx = vpX - 280 * k;
      const rw = 520 * k;
      const ry = vpY - 210 * k;
      const rh = 420 * k;
      ctx.strokeStyle = `rgba(110, 118, 115, ${(0.09 * k).toFixed(3)})`;
      ctx.strokeRect(rx, ry, rw, rh);
    }

    // End-of-hall doorway silhouette
    ctx.fillStyle = '#030305';
    ctx.fillRect(vpX - 38, vpY - 68, 76, 146);
    ctx.strokeStyle = 'rgba(145, 36, 32, 0.16)';
    ctx.strokeRect(vpX - 38, vpY - 68, 76, 146);

    return c;
  }

  public update(dt: number, mouseX: number, mouseY: number): void {
    this.pointerX = mouseX;
    this.pointerY = mouseY;
    this.swayT += dt;

    this.flicker.update(dt);
    if (this.flicker.justSpiked) {
      this.audio.play('buzz', 0.22, 0.3);
    }

    this.watcher.update(dt, this.flicker.level);

    const targetCamX = ((mouseX - W / 2) / (W / 2)) * -12;
    const targetCamY = ((mouseY - H / 2) / (H / 2)) * -7;
    this.camX = approach(this.camX, targetCamX, 5, dt);
    this.camY = approach(this.camY, targetCamY, 5, dt);

    for (const m of this.motes) {
      m.x += m.vx * dt + Math.sin(this.swayT * 0.7 + m.phase) * 3 * dt;
      m.y += m.vy * dt;
      if (m.y < -10) {
        m.y = H + 8;
        m.x = this.rng.uniform(0, W);
      }
      if (m.x < -10) m.x = W + 8;
      if (m.x > W + 10) m.x = -8;
    }
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    if (this.menuArtReady && this.menuArt) {
      const breath = 1 + 0.012 * Math.sin(this.swayT * 0.55);
      const dw = (W + 44) * breath;
      const dh = (H + 26) * breath;
      const dx = (W - dw) / 2 + this.camX * 0.8;
      const dy = (H - dh) / 2 + this.camY * 0.8;
      ctx.drawImage(this.menuArt, dx, dy, dw, dh);

      // Subtle atmospheric dim modulated by flickering bulb
      const dimAlpha = clamp(0.18 + (1 - this.flicker.level) * 0.38, 0.12, 0.58);
      ctx.fillStyle = `rgba(3, 4, 6, ${dimAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.drawImage(this.corridorCanvas, this.camX * 0.5, this.camY * 0.5);
    }

    this.watcher.draw(ctx, this.camX, this.camY);

    // Hanging bulb glow aligned with corridor lamp
    const bx = W * 0.688 + Math.sin(this.swayT * 0.9) * 5 + this.camX * 0.85;
    const by = 166 + this.camY * 0.5;

    ctx.save();
    if (!this.menuArtReady) {
      ctx.strokeStyle = 'rgba(40, 42, 46, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(W * 0.688 + this.camX * 0.4, -10);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.fillStyle = `rgba(245, 232, 200, ${clamp(this.flicker.level * 0.95).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(bx, by, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp(this.flicker.level * 0.95);
    ctx.drawImage(this.bulbGlow, bx - 290, by - 290);
    ctx.restore();

    // Dust motes
    ctx.save();
    for (const m of this.motes) {
      const a = m.alpha * (0.35 + 0.65 * this.flicker.level);
      ctx.fillStyle = `rgba(195, 198, 190, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(m.x + this.camX, m.y + this.camY, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Subtle pointer flashlight spill
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(this.cursorGlow, this.pointerX - 190, this.pointerY - 190);
    ctx.restore();

    ctx.drawImage(this.leftShade, 0, 0);
    ctx.drawImage(this.vignette, 0, 0);
  }
}
