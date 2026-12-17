import {
  SeededRandom,
  createOffscreenCanvas,
  drawSpacedText,
  measureSpacedText,
  smoothstep,
} from '../engine/gfx';

const ALT_TAGLINES = [
  'it can see you',
  'do not turn around',
  'you were never alone',
  'check behind you',
  'it moved closer',
  'you left the door open',
];

export class TitleCard {
  private pos: [number, number];
  private tagline: string;
  private rng = new SeededRandom(777);

  private baseCanvas: HTMLCanvasElement;
  private redCanvas: HTMLCanvasElement;
  private cyanCanvas: HTMLCanvasElement;
  private glowCanvas: HTMLCanvasElement;
  private pad = 54;
  private size: [number, number];

  private t = 0;
  private glitch = 0;
  private nextGlitch = 6;
  private alt: string | null = null;
  private altT = 0;
  private nextAlt = 15;

  constructor(text: string, tagline: string, pos: [number, number]) {
    this.pos = pos;
    this.tagline = tagline;

    const font = '700 88px "Cinzel", Georgia, serif';
    const probe = createOffscreenCanvas(10, 10).getContext('2d')!;
    probe.font = font;
    const spacing = 12;
    const w = Math.ceil(measureSpacedText(probe, text, spacing)) + 16;
    const h = 104;
    this.size = [w, h];

    const base = createOffscreenCanvas(w, h);
    const bctx = base.getContext('2d')!;
    bctx.font = font;
    bctx.textBaseline = 'top';
    const grad = bctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgb(218, 210, 196)');
    grad.addColorStop(0.6, 'rgb(190, 182, 168)');
    grad.addColorStop(1, 'rgb(112, 106, 98)');
    bctx.fillStyle = grad;
    drawSpacedText(bctx, text, 4, 8, spacing);

    // Pitting & scratches for worn distressed lettering
    const r = new SeededRandom(7);
    bctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < Math.floor((w * h) / 220); i++) {
      bctx.beginPath();
      bctx.arc(r.randrange(w), r.randrange(h), r.choice([1, 1, 1.5, 2]), 0, Math.PI * 2);
      bctx.fill();
    }
    bctx.lineWidth = 1.2;
    for (let i = 0; i < 8; i++) {
      const x0 = r.randrange(w);
      bctx.beginPath();
      bctx.moveTo(x0, r.randrange(Math.floor(h / 3)));
      bctx.lineTo(x0 + r.randint(-30, 30), r.randint(Math.floor(h / 2), h));
      bctx.stroke();
    }
    this.baseCanvas = base;

    this.redCanvas = this.makeTint(base, 'rgb(255, 20, 20)');
    this.cyanCanvas = this.makeTint(base, 'rgb(20, 235, 235)');

    // Crimson bloom halo
    const glow = createOffscreenCanvas(w + this.pad * 2, h + this.pad * 2);
    const gctx = glow.getContext('2d')!;
    gctx.filter = 'blur(16px)';
    gctx.drawImage(this.makeTint(base, 'rgb(168, 12, 12)'), this.pad, this.pad);
    this.glowCanvas = glow;
  }

  private makeTint(src: HTMLCanvasElement, color: string): HTMLCanvasElement {
    const out = createOffscreenCanvas(src.width, src.height);
    const ctx = out.getContext('2d')!;
    ctx.drawImage(src, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, src.width, src.height);
    return out;
  }

  public poke(strength = 1.0): void {
    this.glitch = 0.18 * strength;
  }

  public update(dt: number): void {
    this.t += dt;
    this.glitch = Math.max(0, this.glitch - dt);
    this.nextGlitch -= dt;
    if (this.nextGlitch <= 0) {
      this.nextGlitch = this.rng.uniform(6, 15);
      this.glitch = this.rng.uniform(0.1, 0.28);
    }

    this.nextAlt -= dt;
    if (this.nextAlt <= 0 && this.alt === null) {
      this.alt = this.rng.choice(ALT_TAGLINES);
      this.altT = 0.9;
    }
    if (this.alt !== null) {
      this.altT -= dt;
      if (this.altT <= 0) {
        this.alt = null;
        this.nextAlt = this.rng.uniform(16, 32);
      }
    }
  }

  public draw(ctx: CanvasRenderingContext2D, intro = 1.0): void {
    if (intro <= 0) return;
    const [x, y] = this.pos;
    const [w, h] = this.size;
    const e = smoothstep(intro);
    const g = Math.min(1, this.glitch / 0.2);
    const breathe = 0.5 + 0.5 * Math.sin(this.t * 0.9);

    ctx.save();
    // Crimson bloom
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = ((60 + 45 * breathe + 80 * g) / 255) * e;
    ctx.drawImage(this.glowCanvas, x - this.pad, y - this.pad);

    if (g > 0 && this.rng.random() < 0.12) {
      ctx.restore();
      return;
    }

    const fringe = 1 + Math.floor(g * 8);
    ctx.globalAlpha = 0.45 * e;
    ctx.drawImage(this.redCanvas, x - fringe, y);
    ctx.drawImage(this.cyanCanvas, x + fringe, y);

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = e;
    ctx.drawImage(this.baseCanvas, x, y);

    if (g > 0) {
      for (let i = 0; i < 5; i++) {
        const by = this.rng.randrange(h - 10);
        const bh = this.rng.randint(5, 22);
        const dx = this.rng.randint(-40, 40) * g;
        ctx.drawImage(this.baseCanvas, 0, by, w, bh, x + dx, y + by, w, bh);
      }
    }

    // Tagline
    const text = this.alt ?? this.tagline;
    const flick = this.alt ? 1.0 : 0.75 + 0.25 * Math.sin(this.t * 1.7);
    ctx.font = 'italic 23px "EB Garamond", Georgia, serif';
    ctx.textBaseline = 'top';
    ctx.fillStyle = this.alt ? 'rgb(175, 28, 28)' : 'rgb(122, 114, 106)';
    ctx.globalAlpha = flick * e;
    const jx = this.alt ? this.rng.randint(-3, 3) : 0;
    drawSpacedText(ctx, text, x + 4 + jx, y + h + 6, 7);
    ctx.restore();
  }
}
