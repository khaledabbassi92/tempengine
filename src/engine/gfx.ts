export function clamp(v: number, lo = 0, hi = 1): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export type RGB = [number, number, number];

export function lerpColor(c1: RGB, c2: RGB, t: number): RGB {
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
  ];
}

export function rgbStr(c: RGB, alpha = 1): string {
  if (alpha >= 1) return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;
}

export function smoothstep(t: number): number {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
}

export function approach(cur: number, target: number, rate: number, dt: number): number {
  return cur + (target - cur) * (1 - Math.exp(-rate * dt));
}

export class SeededRandom {
  private state: number;

  constructor(seed = 1337) {
    this.state = (seed >>> 0) || 1;
  }

  random(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  uniform(lo: number, hi: number): number {
    return lo + (hi - lo) * this.random();
  }

  randint(lo: number, hiInclusive: number): number {
    return Math.floor(this.uniform(lo, hiInclusive + 1));
  }

  randrange(stop: number): number {
    return Math.floor(this.random() * stop);
  }

  choice<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.random() * arr.length)];
  }
}

export function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createOffscreenCanvas(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return canvas;
}

export function createRadialGlowCanvas(
  radius: number,
  color: RGB,
  peakAlpha = 1,
  power = 2.0,
): HTMLCanvasElement {
  const d = radius * 2;
  const n = Math.max(24, Math.min(d, 96));
  const small = createOffscreenCanvas(n, n);
  const sctx = small.getContext('2d')!;
  const img = sctx.createImageData(n, n);
  const c = (n - 1) / 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - c, y - c) / c;
      const a = r < 1 ? Math.pow(1 - r, power) * peakAlpha : 0;
      const idx = (y * n + x) * 4;
      img.data[idx] = color[0];
      img.data[idx + 1] = color[1];
      img.data[idx + 2] = color[2];
      img.data[idx + 3] = Math.round(clamp(a) * 255);
    }
  }
  sctx.putImageData(img, 0, 0);

  const out = createOffscreenCanvas(d, d);
  const octx = out.getContext('2d')!;
  octx.drawImage(small, 0, 0, d, d);
  return out;
}

export function createVignetteCanvas(
  w: number,
  h: number,
  innerAlpha: number,
  outerAlpha: number,
  center: [number, number] = [0.5, 0.5],
  power = 2.0,
): HTMLCanvasElement {
  const nx = 64;
  const ny = 36;
  const small = createOffscreenCanvas(nx, ny);
  const sctx = small.getContext('2d')!;
  const img = sctx.createImageData(nx, ny);
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      const r = Math.hypot(x / (nx - 1) - center[0], y / (ny - 1) - center[1]) / 0.72;
      const a = innerAlpha + (outerAlpha - innerAlpha) * Math.pow(clamp(r), power);
      const idx = (y * nx + x) * 4;
      img.data[idx] = 0;
      img.data[idx + 1] = 0;
      img.data[idx + 2] = 0;
      img.data[idx + 3] = Math.round(clamp(a, 0, 255));
    }
  }
  sctx.putImageData(img, 0, 0);

  const out = createOffscreenCanvas(w, h);
  const octx = out.getContext('2d')!;
  octx.drawImage(small, 0, 0, w, h);
  return out;
}

export function createHorizontalGradientCanvas(
  w: number,
  h: number,
  color: RGB,
  leftAlpha: number,
  rightAlpha: number,
): HTMLCanvasElement {
  const canvas = createOffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, rgbStr(color, leftAlpha / 255));
  grad.addColorStop(0.5, rgbStr(color, lerp(leftAlpha, rightAlpha, 0.5) / 255));
  grad.addColorStop(1, rgbStr(color, rightAlpha / 255));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  return canvas;
}

export function drawSpacedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  spacing: number,
): number {
  let cursor = x;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + (i < text.length - 1 ? spacing : 0);
  }
  return cursor - x;
}

export function measureSpacedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  spacing: number,
): number {
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    total += ctx.measureText(text[i]).width + (i < text.length - 1 ? spacing : 0);
  }
  return total;
}
