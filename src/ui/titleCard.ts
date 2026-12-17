import { GAME_TAGLINE, GAME_TITLE } from '../engine/config';
import {
  SeededRandom,
  clamp,
  createOffscreenCanvas,
  drawSpacedText,
  measureSpacedText,
} from '../engine/gfx';

const ALT_TAGLINES = [
  GAME_TAGLINE,
  'something is still awake',
  'do not answer the intercom',
  'it already knows your name',
  'room 404 is still occupied',
];

export class TitleCard {
  private rng = new SeededRandom(1987);
  private time = 0;
  private glitchTimer = 0;
  private nextGlitch = 4.5;
  private tagline = GAME_TAGLINE;
  private taglineTimer = 0;

  private titleCanvas: HTMLCanvasElement;
  private width = 0;

  constructor() {
    this.titleCanvas = this.bakeTitle();
  }

  private bakeTitle(): HTMLCanvasElement {
    const c = createOffscreenCanvas(760, 120);
    const ctx = c.getContext('2d')!;
    ctx.font = '700 54px "Cinzel", Georgia, serif';
    ctx.textBaseline = 'top';

    const spacing = 8;
    this.width = measureSpacedText(ctx, GAME_TITLE, spacing);

    // Subtle crimson under-bloom
    ctx.save();
    ctx.shadowColor = 'rgba(138, 16, 18, 0.55)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ddd4c4';
    drawSpacedText(ctx, GAME_TITLE, 6, 14, spacing);
    ctx.restore();

    // Pitted weathered scratches across title
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 65; i++) {
      const sx = this.rng.uniform(4, this.width + 12);
      const sy = this.rng.uniform(14, 68);
      const w = this.rng.uniform(2, 16);
      ctx.fillStyle = `rgba(0, 0, 0, ${this.rng.uniform(0.18, 0.45).toFixed(2)})`;
      ctx.fillRect(sx, sy, w, 1.2);
    }
    ctx.restore();

    return c;
  }

  public update(dt: number): void {
    this.time += dt;
    this.nextGlitch -= dt;
    if (this.nextGlitch <= 0) {
      this.glitchTimer = this.rng.uniform(0.08, 0.22);
      this.nextGlitch = this.rng.uniform(3.5, 9.5);
      if (this.rng.random() < 0.35) {
        this.tagline = this.rng.choice(ALT_TAGLINES);
        this.taglineTimer = 1.6;
      }
    }
    if (this.glitchTimer > 0) this.glitchTimer -= dt;
    if (this.taglineTimer > 0) {
      this.taglineTimer -= dt;
      if (this.taglineTimer <= 0) {
        this.tagline = GAME_TAGLINE;
      }
    }
  }

  public draw(ctx: CanvasRenderingContext2D, x: number, y: number, lightLevel = 1): void {
    const jitterX = this.glitchTimer > 0 ? this.rng.uniform(-3, 3) : 0;
    const jitterY = this.glitchTimer > 0 ? this.rng.uniform(-1.5, 1.5) : 0;
    const alpha = clamp(0.74 + lightLevel * 0.26);

    ctx.save();
    ctx.globalAlpha = alpha;
    if (this.glitchTimer > 0) {
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.drawImage(this.titleCanvas, x - 6 + jitterX, y + jitterY);
      ctx.restore();
    }
    ctx.drawImage(this.titleCanvas, x - 6 + jitterX, y + jitterY);

    // Hairline rule under title
    const ruleY = y + 80;
    const grad = ctx.createLinearGradient(x, ruleY, x + Math.max(360, this.width), ruleY);
    grad.addColorStop(0, 'rgba(150, 26, 26, 0.72)');
    grad.addColorStop(0.55, 'rgba(150, 26, 26, 0.28)');
    grad.addColorStop(1, 'rgba(150, 26, 26, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, ruleY, Math.max(360, this.width), 1);

    // Tagline
    ctx.font = 'italic 400 18px "EB Garamond", Georgia, serif';
    ctx.fillStyle = this.taglineTimer > 0 ? 'rgba(196, 70, 62, 0.92)' : 'rgba(166, 160, 150, 0.78)';
    ctx.textBaseline = 'top';
    drawSpacedText(ctx, this.tagline.toUpperCase(), x + 2, y + 92, 3.2);
    ctx.restore();
  }
}
