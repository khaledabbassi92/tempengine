import { INTERNAL_H as H, INTERNAL_W as W } from './config';
import { SeededRandom, createOffscreenCanvas } from './gfx';

interface GlitchBand {
  y: number;
  h: number;
  dx: number;
}

export class PostFX {
  private readonly w = W;
  private readonly h = H;
  private rng = new SeededRandom(4242);

  public light = 1.0;
  public threat = 1;
  public reducedMotion = false;
  public onGlitch?: () => void;

  private grainCanvases: HTMLCanvasElement[] = [];
  private lastGrain = 0;
  private scanCanvas: HTMLCanvasElement;
  private tearBuffer: HTMLCanvasElement;
  private tearCtx: CanvasRenderingContext2D;

  private glitchT = 0;
  private glitchStrength = 1;
  private nextGlitch = 6;
  private bands: GlitchBand[] = [];
  private bandTimer = 0;

  private trackT = -1;
  private nextTrack = 9;

  private flashAlpha = 0;
  private flashColor = 'rgba(180, 20, 20, 1)';

  constructor() {
    // 6 precomputed 3x upscaled sparse film grain layers
    const lw = Math.floor(this.w / 3) + 1;
    const lh = Math.floor(this.h / 3);
    for (let f = 0; f < 6; f++) {
      const small = createOffscreenCanvas(lw, lh);
      const sctx = small.getContext('2d')!;
      const img = sctx.createImageData(lw, lh);
      for (let i = 0; i < lw * lh; i++) {
        const raw = this.rng.random();
        const v = Math.floor(raw * raw * 22);
        const idx = i * 4;
        img.data[idx] = v;
        img.data[idx + 1] = v;
        img.data[idx + 2] = v;
        img.data[idx + 3] = v > 2 ? 200 : 0;
      }
      sctx.putImageData(img, 0, 0);

      const full = createOffscreenCanvas(this.w, this.h);
      const fctx = full.getContext('2d')!;
      fctx.imageSmoothingEnabled = false;
      fctx.drawImage(small, 0, 0, this.w, this.h);
      this.grainCanvases.push(full);
    }

    // CRT scanlines
    this.scanCanvas = createOffscreenCanvas(this.w, this.h);
    const scCtx = this.scanCanvas.getContext('2d')!;
    scCtx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    for (let y = 0; y < this.h; y += 3) {
      scCtx.fillRect(0, y, this.w, 1);
    }

    this.tearBuffer = createOffscreenCanvas(this.w, this.h);
    this.tearCtx = this.tearBuffer.getContext('2d')!;
  }

  public triggerGlitch(duration = 0.25, strength = 1.0): void {
    if (this.reducedMotion) {
      this.glitchT = Math.min(0.14, duration * 0.5);
      this.glitchStrength = Math.min(0.45, strength * 0.4);
    } else {
      this.glitchT = Math.max(this.glitchT, duration);
      this.glitchStrength = Math.max(this.glitchStrength, strength);
    }
    this.bandTimer = 0;
    this.onGlitch?.();
  }

  public triggerFlash(color = '#7a0c0c', alpha = 0.55): void {
    this.flashColor = color;
    this.flashAlpha = this.reducedMotion ? alpha * 0.35 : alpha;
  }

  public update(dt: number): void {
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.2);

    this.nextGlitch -= dt;
    if (this.nextGlitch <= 0) {
      const freqScale = Math.max(0.45, 1.15 - this.threat * 0.14);
      this.nextGlitch = this.rng.uniform(7, 17) * freqScale;
      this.triggerGlitch(this.rng.uniform(0.1, 0.26), this.rng.uniform(0.4, 0.95));
    }

    if (this.glitchT > 0) {
      this.glitchT -= dt;
      this.bandTimer -= dt;
      if (this.bandTimer <= 0) {
        this.bandTimer = 0.045;
        const count = this.rng.randint(2, 5);
        this.bands = [];
        for (let i = 0; i < count; i++) {
          const y = this.rng.randrange(this.h - 70);
          const h = this.rng.randint(8, 56);
          const dir = this.rng.random() < 0.5 ? -1 : 1;
          const dx = Math.round(dir * this.rng.randint(8, 58) * this.glitchStrength);
          this.bands.push({ y, h, dx });
        }
      }
    }

    this.nextTrack -= dt;
    if (this.nextTrack <= 0 && this.trackT < 0) {
      this.trackT = 0;
      this.nextTrack = this.rng.uniform(10, 22);
    }
    if (this.trackT >= 0) {
      this.trackT += dt / 1.6;
      if (this.trackT > 1) this.trackT = -1;
    }
  }

  public apply(ctx: CanvasRenderingContext2D): void {
    // VHS horizontal tearing + RGB chromatic fringes
    if (this.glitchT > 0 && this.bands.length > 0) {
      this.tearCtx.clearRect(0, 0, this.w, this.h);
      this.tearCtx.drawImage(ctx.canvas, 0, 0);

      for (const band of this.bands) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, band.y, this.w, band.h);
        ctx.clip();

        ctx.drawImage(this.tearBuffer, band.dx, 0);
        if (band.dx > 0) {
          ctx.drawImage(this.tearBuffer, band.dx - this.w, 0);
        } else {
          ctx.drawImage(this.tearBuffer, band.dx + this.w, 0);
        }

        // Red / cyan chromatic split
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.24 * Math.min(1.4, this.glitchStrength);
        ctx.fillStyle = 'rgba(210, 25, 25, 1)';
        ctx.fillRect(0, band.y, this.w, band.h);
        ctx.drawImage(this.tearBuffer, band.dx + 8, 0);

        ctx.fillStyle = 'rgba(20, 170, 175, 0.35)';
        ctx.drawImage(this.tearBuffer, band.dx - 8, 0);
        ctx.restore();
      }
    }

    // VHS tracking bar
    if (this.trackT >= 0 && !this.reducedMotion) {
      const y = Math.floor(this.trackT * (this.h + 40)) - 20;
      if (y >= 0 && y < this.h - 18) {
        ctx.save();
        const grad = ctx.createLinearGradient(0, y, 0, y + 18);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.5, 'rgba(210,220,215,0.09)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, y, this.w, 18);
        ctx.restore();
      }
    }

    // Film grain
    let idx = this.rng.randrange(this.grainCanvases.length);
    if (idx === this.lastGrain) idx = (idx + 1) % this.grainCanvases.length;
    this.lastGrain = idx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(this.grainCanvases[idx], 0, 0);
    ctx.restore();

    // Scanlines
    ctx.drawImage(this.scanCanvas, 0, 0);

    // Scene dimming tied to flickering lights
    if (this.light < 0.995) {
      const dimAlpha = 0.22 * (1 - this.light);
      ctx.fillStyle = `rgba(0, 0, 0, ${dimAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }

    // Sudden crimson / emergency flash
    if (this.flashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, this.w, this.h);
      ctx.restore();
    }
  }
}
