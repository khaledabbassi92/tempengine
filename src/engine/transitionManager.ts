import { INTERNAL_H as H, INTERNAL_W as W } from './config';
import { clamp, smoothstep } from './gfx';
import type { TransitionStyle } from './storyRuntime';

export class TransitionManager {
  private state: 'idle' | 'out' | 'hold' | 'in' = 'idle';
  private t = 0;
  private dOut = 0.5;
  private dIn = 0.7;
  private hold = 0.06;
  private callback: (() => void) | null = null;
  private progress = 0;
  private style: TransitionStyle = 'fade';

  public get blocking(): boolean {
    return this.state !== 'idle';
  }

  public fadeInFromBlack(duration = 2.2, style: TransitionStyle = 'fade'): void {
    this.state = 'in';
    this.t = 0;
    this.dIn = duration;
    this.progress = 1;
    this.style = style;
  }

  public start(
    callback: () => void,
    options?: { out?: number; inn?: number; hold?: number; style?: TransitionStyle },
  ): boolean {
    if (this.state !== 'idle') return false;
    this.callback = callback;
    this.dOut = options?.out ?? 0.5;
    this.dIn = options?.inn ?? 0.7;
    this.hold = options?.hold ?? 0.06;
    this.style = options?.style ?? 'fade';
    this.state = 'out';
    this.t = 0;
    return true;
  }

  public update(dt: number): void {
    if (this.state === 'idle') return;
    this.t += dt;
    if (this.state === 'out') {
      this.progress = smoothstep(this.t / this.dOut);
      if (this.t >= this.dOut) {
        this.progress = 1;
        this.state = 'hold';
        this.t = 0;
        if (this.callback) {
          const cb = this.callback;
          this.callback = null;
          cb();
        }
      }
    } else if (this.state === 'hold') {
      if (this.t >= this.hold) {
        this.state = 'in';
        this.t = 0;
      }
    } else if (this.state === 'in') {
      this.progress = 1 - smoothstep(this.t / this.dIn);
      if (this.t >= this.dIn) {
        this.progress = 0;
        this.state = 'idle';
      }
    }
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    if (this.progress <= 0.003) return;
    const p = clamp(this.progress);

    ctx.save();
    switch (this.style) {
      case 'iris_collapse': {
        const maxR = Math.hypot(W / 2, H / 2) * 1.05;
        const r = maxR * (1 - p);
        ctx.fillStyle = '#020203';
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        if (r > 1) {
          ctx.moveTo(W / 2 + r, H / 2);
          ctx.arc(W / 2, H / 2, r, 0, Math.PI * 2, true);
        }
        ctx.fill('evenodd');
        break;
      }
      case 'shutter_slam': {
        const barH = (H / 2) * p;
        ctx.fillStyle = '#030304';
        ctx.fillRect(0, 0, W, barH);
        ctx.fillRect(0, H - barH, W, barH);
        if (p > 0.15 && p < 0.96) {
          ctx.fillStyle = `rgba(155, 22, 22, ${(1 - p) * 0.65})`;
          ctx.fillRect(0, barH - 2, W, 2);
          ctx.fillRect(0, H - barH, W, 2);
        }
        break;
      }
      case 'phosphor_burn': {
        if (p < 0.65) {
          const k = p / 0.65;
          const openH = Math.max(3, H * (1 - k));
          const top = (H - openH) / 2;
          ctx.fillStyle = '#020203';
          ctx.fillRect(0, 0, W, top);
          ctx.fillRect(0, top + openH, W, top);
          ctx.fillStyle = `rgba(220, 210, 200, ${k * 0.7})`;
          ctx.fillRect(0, top, W, 2);
          ctx.fillRect(0, top + openH - 2, W, 2);
        } else {
          const k = (p - 0.65) / 0.35;
          ctx.fillStyle = '#020203';
          ctx.fillRect(0, 0, W, H);
          const lineW = W * (1 - k);
          if (lineW > 2) {
            ctx.fillStyle = `rgba(235, 190, 185, ${1 - k})`;
            ctx.fillRect((W - lineW) / 2, H / 2 - 2, lineW, 4);
          }
        }
        break;
      }
      case 'vhs_tear':
      case 'static_cut': {
        ctx.fillStyle = `rgba(3, 3, 5, ${Math.min(1, p * 1.15)})`;
        ctx.fillRect(0, 0, W, H);
        const stripes = this.style === 'static_cut' ? 22 : 14;
        for (let i = 0; i < stripes; i++) {
          const y = Math.random() * H;
          const sh = 2 + Math.random() * 14;
          const isRed = Math.random() < 0.25;
          ctx.fillStyle = isRed
            ? `rgba(170, 25, 25, ${p * 0.45})`
            : `rgba(215, 220, 215, ${p * 0.22})`;
          ctx.fillRect(0, y, W, sh);
        }
        break;
      }
      case 'blood_veil': {
        const grad = ctx.createRadialGradient(
          W / 2,
          H / 2,
          W * 0.08 * (1 - p),
          W / 2,
          H / 2,
          W * 0.72,
        );
        grad.addColorStop(0, `rgba(18, 2, 3, ${p * 0.88})`);
        grad.addColorStop(0.55, `rgba(75, 6, 8, ${Math.min(1, p * 1.1)})`);
        grad.addColorStop(1, `rgba(3, 1, 2, ${Math.min(1, p * 1.25)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
        break;
      }
      case 'fade':
      default: {
        ctx.fillStyle = `rgba(0, 0, 0, ${p})`;
        ctx.fillRect(0, 0, W, H);
        break;
      }
    }
    ctx.restore();
  }
}
