import type { AudioManager } from '../engine/audioManager';
import { INTERNAL_H as H, INTERNAL_W as W } from '../engine/config';
import {
  SeededRandom,
  approach,
  clamp,
  createOffscreenCanvas,
  createRadialGlowCanvas,
  createVignetteCanvas,
} from '../engine/gfx';

const MX = 40;
const MY = 24;
const SW = W + 2 * MX;
const SH = H + 2 * MY;
const F = 880.0;
const VPX = SW * 0.6;
const VPY = SH * 0.46;
const CW = 1.7;
const CEIL = 1.35;
const FLOOR = 1.55;
const MID = 0.45;
const Z_NEAR = 0.7;
const Z_FAR = 30.0;
const SLICES = 110;
const LAMP_Z = 8.85;

function project(x: number, y: number, z: number): [number, number] {
  return [VPX + (x * F) / z, VPY + (y * F) / z];
}

class FlickerLight {
  private rng: SeededRandom;
  public level = 1.0;
  private state: 'steady' | 'burst' | 'dead' = 'steady';
  private timer: number;
  private pattern: Array<[number, number]> = [];
  private t = 0;
  private thenDead = false;
  public wentDark = false;
  public burstStarted = false;

  constructor(rng: SeededRandom) {
    this.rng = rng;
    this.timer = rng.uniform(4, 7);
  }

  private startBurst(thenDead: boolean): void {
    let on = this.rng.random() < 0.5;
    const segs: Array<[number, number]> = [];
    const count = this.rng.randint(4, 9);
    for (let i = 0; i < count; i++) {
      segs.push([on ? 1.0 : this.rng.uniform(0.02, 0.25), this.rng.uniform(0.03, 0.22)]);
      on = !on;
    }
    this.state = 'burst';
    this.thenDead = thenDead;
    this.burstStarted = true;
    this.pattern = segs;
    const first = this.pattern.shift()!;
    this.level = first[0];
    this.timer = first[1];
  }

  public update(dt: number): void {
    this.wentDark = false;
    this.burstStarted = false;
    this.t += dt;
    this.timer -= dt;

    if (this.state === 'steady') {
      this.level = 0.92 + 0.05 * Math.sin(this.t * 3.1) + 0.03 * Math.sin(this.t * 11.7);
      if (this.timer <= 0) {
        this.startBurst(this.rng.random() < 0.65);
      }
    } else if (this.state === 'burst') {
      if (this.timer <= 0) {
        if (this.pattern.length > 0) {
          const next = this.pattern.shift()!;
          this.level = next[0];
          this.timer = next[1];
        } else if (this.thenDead) {
          this.state = 'dead';
          this.level = 0.02;
          this.wentDark = true;
          this.timer = this.rng.uniform(1.6, 3.6);
        } else {
          this.state = 'steady';
          this.timer = this.rng.uniform(7, 16);
        }
      }
    } else {
      this.level = 0.02 + (this.rng.random() < 0.04 ? 0.03 : 0);
      if (this.timer <= 0) {
        this.startBurst(false);
      }
    }
  }
}

class Watcher {
  private static readonly PATH: Array<[number, number]> = [
    [0.05, 27.5],
    [0.45, 22.0],
    [-CW + 0.3, 18.1],
    [CW - 0.3, 14.4],
    [-0.2, 11.0],
    [CW - 0.3, 7.1],
  ];

  public rng: SeededRandom;
  private idx = 0;
  private hidden = false;
  private alpha = 0;
  private sprite: HTMLCanvasElement;

  constructor(rng: SeededRandom) {
    this.rng = rng;
    this.sprite = this.makeSprite();
  }

  private makeSprite(): HTMLCanvasElement {
    const c = createOffscreenCanvas(72, 200);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#040507';
    // Head
    ctx.beginPath();
    ctx.ellipse(39, 21, 10, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    // Neck
    ctx.fillRect(33, 32, 8, 9);
    // Torso
    ctx.beginPath();
    ctx.moveTo(14, 42);
    ctx.lineTo(33, 38);
    ctx.lineTo(41, 38);
    ctx.lineTo(58, 42);
    ctx.lineTo(54, 100);
    ctx.lineTo(18, 100);
    ctx.closePath();
    ctx.fill();
    // Left arm
    ctx.beginPath();
    ctx.moveTo(14, 42);
    ctx.lineTo(8, 46);
    ctx.lineTo(2, 110);
    ctx.lineTo(2, 152);
    ctx.lineTo(7, 154);
    ctx.lineTo(11, 112);
    ctx.lineTo(19, 58);
    ctx.closePath();
    ctx.fill();
    // Right arm
    ctx.beginPath();
    ctx.moveTo(58, 42);
    ctx.lineTo(64, 46);
    ctx.lineTo(70, 110);
    ctx.lineTo(70, 152);
    ctx.lineTo(65, 154);
    ctx.lineTo(61, 112);
    ctx.lineTo(53, 58);
    ctx.closePath();
    ctx.fill();
    // Legs
    ctx.beginPath();
    ctx.moveTo(20, 98);
    ctx.lineTo(35, 98);
    ctx.lineTo(33, 198);
    ctx.lineTo(23, 198);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(37, 98);
    ctx.lineTo(52, 98);
    ctx.lineTo(50, 198);
    ctx.lineTo(40, 198);
    ctx.closePath();
    ctx.fill();
    // Hair
    ctx.strokeStyle = '#040507';
    ctx.lineWidth = 1;
    for (const dx of [-5, 0, 5]) {
      ctx.beginPath();
      ctx.moveTo(33 + dx, 12);
      ctx.lineTo(28 + dx * 2, 48);
      ctx.stroke();
    }
    return c;
  }

  public relocate(): void {
    const r = this.rng.random();
    if (this.hidden) {
      this.hidden = r < 0.35;
    } else if (r < 0.55 && this.idx < Watcher.PATH.length - 1) {
      this.idx += 1;
    } else if (r < 0.68 && this.idx > 0) {
      this.idx -= 1;
    } else if (r < 0.84) {
      this.hidden = true;
    }
    if (this.idx === Watcher.PATH.length - 1 && r > 0.7) {
      this.idx = 0;
    }
    this.alpha = 0;
  }

  public update(dt: number, lampOn: boolean): void {
    const target = this.hidden ? 0 : 1;
    this.alpha = approach(this.alpha, target, lampOn ? 1.1 : 4.0, dt);
  }

  public draw(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
    if (this.alpha < 0.03) return;
    const [x, z] = Watcher.PATH[this.idx];
    const [sx, sy] = project(x, FLOOR, z);
    const h = Math.floor((1.78 * F) / z);
    if (h < 8) return;
    const w = Math.floor(h * 0.36);

    ctx.save();
    ctx.globalAlpha = 0.84 * this.alpha;
    ctx.drawImage(this.sprite, sx - MX + ox - w / 2, sy - MY + oy - h, w, h);
    ctx.restore();
  }
}

interface FogLayer {
  canvas: HTMLCanvasElement;
  speed: number;
  off: number;
}

interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
  freq: number;
}

export class AtmosphereBackdrop {
  private audio: AudioManager;
  private rng = new SeededRandom(1313);
  private t = 0;
  private sceneCanvas: HTMLCanvasElement;
  private fog: FogLayer[];
  private light: FlickerLight;
  private watcher: Watcher;

  private darkBase = createVignetteCanvas(W, H, 150, 240, [0.58, 0.5], 1.5);
  private darknessBuffer = createOffscreenCanvas(W, H);
  private lanternHole = createRadialGlowCanvas(270, [255, 255, 255], 0.8, 1.1);
  private lampHole = createRadialGlowCanvas(330, [255, 255, 255], 0.52, 1.2);
  private doorHole = createRadialGlowCanvas(170, [255, 255, 255], 0.38, 1.2);

  private doorGlow = createRadialGlowCanvas(190, [125, 165, 148], 0.85, 1.8);
  private lampGlow = createRadialGlowCanvas(250, [150, 170, 150], 0.9, 2.2);
  private lampPool = createRadialGlowCanvas(250, [110, 130, 112], 0.8, 2.0);

  private dust: DustMote[] = [];
  private mouse = [W * 0.6, H * 0.5];
  private offset = [0, 0];

  constructor(audio: AudioManager) {
    this.audio = audio;
    this.sceneCanvas = this.buildScene();
    this.fog = [
      this.makeFogLayer(10, 4, [95, 118, 118], 0.62, 16.0),
      this.makeFogLayer(7, 3, [80, 80, 105], 0.55, -9.0),
    ];
    this.light = new FlickerLight(this.rng);
    this.watcher = new Watcher(this.rng);

    for (let i = 0; i < 70; i++) {
      this.dust.push({
        x: this.rng.uniform(0, W),
        y: this.rng.uniform(0, H),
        vx: this.rng.uniform(-7, 7),
        vy: this.rng.uniform(-8, -1),
        radius: this.rng.choice([1.4, 1.4, 2.2, 2.2, 3.2]),
        phase: this.rng.uniform(0, Math.PI * 2),
        freq: this.rng.uniform(0.4, 1.4),
      });
    }
  }

  public get lightLevel(): number {
    return this.light.level;
  }

  private makeFogLayer(
    cx: number,
    cy: number,
    tint: [number, number, number],
    strength: number,
    speed: number,
  ): FogLayer {
    const rng = new SeededRandom(Math.floor(Math.abs(speed) * 7));
    const small = createOffscreenCanvas(cx, cy);
    const sctx = small.getContext('2d')!;
    const img = sctx.createImageData(cx, cy);
    const grid: number[][] = [];
    for (let x = 0; x < cx - 1; x++) {
      const col: number[] = [];
      for (let y = 0; y < cy; y++) {
        col.push(Math.pow(rng.random(), 1.5));
      }
      grid.push(col);
    }

    for (let x = 0; x < cx; x++) {
      for (let y = 0; y < cy; y++) {
        const wy = 0.3 + 0.7 * (y / Math.max(1, cy - 1));
        const v = grid[x % (cx - 1)][y] * strength * wy;
        const idx = (y * cx + x) * 4;
        img.data[idx] = Math.round(tint[0] * v);
        img.data[idx + 1] = Math.round(tint[1] * v);
        img.data[idx + 2] = Math.round(tint[2] * v);
        img.data[idx + 3] = 255;
      }
    }
    sctx.putImageData(img, 0, 0);

    const out = createOffscreenCanvas(1600, H);
    const octx = out.getContext('2d')!;
    octx.drawImage(small, 0, 0, 1600, H);
    return { canvas: out, speed, off: 0 };
  }

  private buildScene(): HTMLCanvasElement {
    const rng = new SeededRandom(99);
    const canvas = createOffscreenCanvas(SW, SH);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgb(6, 8, 8)';
    ctx.fillRect(0, 0, SW, SH);

    const zs: number[] = [];
    for (let i = 0; i <= SLICES; i++) {
      zs.push(Z_NEAR * Math.pow(Z_FAR / Z_NEAR, i / SLICES));
    }

    const shade = (base: [number, number, number], z: number): string => {
      const k = Math.max(0.22, Math.exp(-z / 17.0));
      const far = Math.pow(Math.min(1.0, z / Z_FAR), 1.6) * 0.55;
      const fcol = [10, 16, 15];
      const r = Math.round(base[0] * k * (1 - far) + fcol[0] * far);
      const g = Math.round(base[1] * k * (1 - far) + fcol[1] * far);
      const b = Math.round(base[2] * k * (1 - far) + fcol[2] * far);
      return `rgb(${r},${g},${b})`;
    };

    const poly = (col: string, pts: Array<[number, number]>) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fill();
    };

    for (let i = 0; i < SLICES; i++) {
      const za = zs[i];
      const zb = zs[i + 1];
      const zm = (za + zb) / 2;
      poly(shade([52, 48, 42], zm), [
        project(-CW, FLOOR, za),
        project(CW, FLOOR, za),
        project(CW, FLOOR, zb),
        project(-CW, FLOOR, zb),
      ]);
      poly(shade([60, 62, 58], zm), [
        project(-CW, -CEIL, za),
        project(CW, -CEIL, za),
        project(CW, -CEIL, zb),
        project(-CW, -CEIL, zb),
      ]);

      for (const [side, dim] of [
        [-1, 1.0],
        [1, 0.82],
      ] as const) {
        const x = side * CW;
        const up = shade([Math.round(70 * dim), Math.round(76 * dim), Math.round(70 * dim)], zm);
        const lo = shade([Math.round(48 * dim), Math.round(66 * dim), Math.round(60 * dim)], zm);
        poly(up, [
          project(x, -CEIL, za),
          project(x, MID, za),
          project(x, MID, zb),
          project(x, -CEIL, zb),
        ]);
        poly(lo, [
          project(x, MID, za),
          project(x, FLOOR, za),
          project(x, FLOOR, zb),
          project(x, MID, zb),
        ]);
      }
    }

    // Seams, tiles, dado trim
    for (const side of [-1, 1]) {
      const x = side * CW;
      const p0 = project(x, MID, Z_NEAR);
      const p1 = project(x, MID, Z_FAR);
      ctx.strokeStyle = 'rgb(26, 32, 30)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.stroke();

      let z = 1.5;
      while (z < Z_FAR) {
        const a = project(x, -CEIL, z);
        const b = project(x, FLOOR, z);
        ctx.strokeStyle = shade([24, 28, 26], z);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
        z += 2.5;
      }
    }

    let zt = 0.9;
    while (zt < Z_FAR) {
      const a = project(-CW, FLOOR, zt);
      const b = project(CW, FLOOR, zt);
      ctx.strokeStyle = shade([30, 28, 25], zt);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      zt += 0.9;
    }

    for (const fx of [-1.1, -0.55, 0, 0.55, 1.1]) {
      const a = project(fx, FLOOR, Z_NEAR);
      const b = project(fx, FLOOR, Z_FAR);
      ctx.strokeStyle = 'rgb(24, 22, 20)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }

    // Far end doorway
    poly('rgb(10, 14, 13)', [
      project(-CW, -CEIL, Z_FAR),
      project(CW, -CEIL, Z_FAR),
      project(CW, FLOOR, Z_FAR),
      project(-CW, FLOOR, Z_FAR),
    ]);
    poly('rgb(150, 185, 165)', [
      project(-0.55, -0.95, Z_FAR),
      project(0.55, -0.95, Z_FAR),
      project(0.55, FLOOR, Z_FAR),
      project(-0.55, FLOOR, Z_FAR),
    ]);

    // Corridor doors
    const doors: Array<[number, number, number, 'ajar' | 'closed' | 'face' | 'open']> = [
      [-1, 4.0, 5.2, 'ajar'],
      [1, 6.5, 7.7, 'closed'],
      [-1, 10.5, 11.7, 'face'],
      [1, 13.8, 15.0, 'open'],
      [-1, 17.5, 18.7, 'ajar'],
      [1, 21.0, 22.2, 'closed'],
      [-1, 25.0, 26.2, 'closed'],
    ];

    for (const [side, za, zb, state] of doors) {
      const x = side * CW;
      const zm = (za + zb) / 2;
      const top = -0.95;
      const quad = (
        pad: number,
        col: string,
        y0 = top,
        y1 = FLOOR,
        a = za,
        b = zb,
      ) => {
        poly(col, [
          project(x, y0 - pad, a - pad * 0.6),
          project(x, y1, a - pad * 0.6),
          project(x, y1, b + pad * 0.6),
          project(x, y0 - pad, b + pad * 0.6),
        ]);
      };

      quad(0.08, shade([96, 102, 94], zm));
      if (state === 'closed' || state === 'face') {
        quad(0, shade([42, 52, 48], zm));
        quad(0, shade([3, 6, 7], zm), -0.8, -0.3, za + 0.3, zb - 0.3);
        if (state === 'face') {
          const xa = project(x, 0, zb - 0.3)[0];
          const xb = project(x, 0, za + 0.3)[0];
          const cx = (xa + xb) / 2;
          const cy = project(x, -0.55, zm)[1];
          const w = Math.abs(xb - xa) * 0.42;
          ctx.save();
          ctx.fillStyle = 'rgba(110, 125, 118, 0.28)';
          ctx.beginPath();
          ctx.ellipse(cx, cy, w, w * 1.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
          ctx.beginPath();
          ctx.ellipse(cx - w * 0.4, cy - w * 0.5, w * 0.2, w * 0.15, 0, 0, Math.PI * 2);
          ctx.ellipse(cx + w * 0.4, cy - w * 0.5, w * 0.2, w * 0.15, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else {
        quad(0, 'rgb(2, 3, 3)');
        if (state === 'ajar') {
          quad(0, shade([38, 46, 42], zm), top, FLOOR, za, za + 0.22);
        }
      }
    }

    // Ceiling fixtures
    const fixtures = [3.0, LAMP_Z - 0.45, 13.5, 18.5, 23.5, 28.5];
    fixtures.forEach((zc, k) => {
      const col: [number, number, number] =
        k === 1 ? [170, 185, 170] : k === 3 ? [90, 100, 90] : [24, 26, 24];
      poly(shade(col, zc), [
        project(-0.28, -CEIL, zc),
        project(0.28, -CEIL, zc),
        project(0.28, -CEIL, zc + 0.9),
        project(-0.28, -CEIL, zc + 0.9),
      ]);
    });

    // Floor debris & dark stain
    for (let i = 0; i < 16; i++) {
      const x = rng.uniform(-1.4, 1.4);
      const z = rng.uniform(2.0, 22.0);
      const a = rng.uniform(0.15, 0.3);
      const b = rng.uniform(0.2, 0.35);
      poly(shade([92, 90, 80], z), [
        project(x, FLOOR, z),
        project(x + a, FLOOR, z + 0.05),
        project(x + a * 1.1, FLOOR, z + b),
        project(x - 0.03, FLOOR, z + b * 0.9),
      ]);
    }

    const stainPts: Array<[number, number]> = [];
    for (let a = 0; a < 20; a++) {
      stainPts.push(
        project(
          0.3 + 0.55 * Math.cos((a / 10) * Math.PI * 2),
          FLOOR,
          12.0 + 0.9 * Math.sin((a / 10) * Math.PI * 2),
        ),
      );
    }
    poly('rgb(30, 8, 8)', stainPts);

    // Wheelchair silhouette facing the wall
    const [wx, wy] = project(-CW + 0.8, FLOOR, 9.6);
    const u = F / 9.6;
    ctx.strokeStyle = 'rgb(9, 11, 11)';
    ctx.lineWidth = Math.max(2, u * 0.045);
    ctx.beginPath();
    ctx.arc(wx, wy - 0.36 * u, 0.36 * u, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(wx - 0.5 * u, wy - 0.6 * u);
    ctx.lineTo(wx + 0.35 * u, wy - 0.6 * u);
    ctx.moveTo(wx - 0.5 * u, wy - 0.6 * u);
    ctx.lineTo(wx - 0.55 * u, wy - 1.1 * u);
    ctx.lineTo(wx - 0.72 * u, wy - 1.1 * u);
    ctx.moveTo(wx + 0.35 * u, wy - 0.6 * u);
    ctx.lineTo(wx + 0.5 * u, wy - 0.15 * u);
    ctx.stroke();

    ctx.fillStyle = 'rgb(9, 11, 11)';
    ctx.beginPath();
    ctx.arc(wx + 0.46 * u, wy - 0.08 * u, 0.08 * u, 0, Math.PI * 2);
    ctx.fill();

    // Blood drips & smeared handprint
    for (let k = 0; k < 9; k++) {
      const a = project(CW, -CEIL, 11.0 + k * 0.045);
      ctx.strokeStyle = `rgba(55, 10, 10, ${rng.uniform(0.2, 0.45)})`;
      ctx.lineWidth = rng.choice([1, 2, 3]);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(a[0], a[1] + rng.randint(40, 150));
      ctx.stroke();
    }

    const [hx, hy] = project(-CW, -0.15, 15.6);
    const hw = Math.abs(project(-CW, 0, 15.2)[0] - project(-CW, 0, 16.0)[0]) * 0.5;
    ctx.fillStyle = 'rgba(70, 12, 12, 0.35)';
    ctx.beginPath();
    ctx.ellipse(hx, hy + hw * 1.2, hw, hw * 1.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft mould blotches
    for (let i = 0; i < 45; i++) {
      ctx.fillStyle = `rgba(0, 0, 0, ${rng.uniform(0.06, 0.18)})`;
      ctx.beginPath();
      ctx.arc(rng.randrange(SW), rng.randrange(SH), rng.uniform(18, 85), 0, Math.PI * 2);
      ctx.fill();
    }

    // Cold green-teal color grade
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = 'rgb(215, 245, 232)';
    ctx.fillRect(0, 0, SW, SH);
    ctx.restore();

    return canvas;
  }

  private toScreen(p: [number, number]): [number, number] {
    return [p[0] - MX + this.offset[0], p[1] - MY + this.offset[1]];
  }

  public update(dt: number, mouseX: number, mouseY: number): void {
    this.t += dt;
    this.mouse[0] = approach(this.mouse[0], mouseX, 9, dt);
    this.mouse[1] = approach(this.mouse[1], mouseY, 9, dt);

    const tx = (-(mouseX - W / 2) / W) * 22 + 4 * Math.sin(this.t * 0.37);
    const ty = (-(mouseY - H / 2) / H) * 12 + 2.5 * Math.sin(this.t * 0.53 + 1);
    this.offset[0] = approach(this.offset[0], tx, 3, dt);
    this.offset[1] = approach(this.offset[1], ty, 3, dt);

    this.light.update(dt);
    if (this.light.burstStarted) {
      this.audio.play('buzz', 0.45, 0.25);
    }
    if (this.light.wentDark) {
      this.watcher.relocate();
      if (this.watcher.rng.random() < 0.45) {
        this.audio.play('whisper', 0.35, this.watcher.rng.uniform(-0.9, 0.9));
      }
    }
    this.watcher.update(dt, this.light.level > 0.5);

    for (const f of this.fog) {
      f.off = (f.off + f.speed * dt + 1600) % 1600;
    }

    for (const d of this.dust) {
      d.x = (d.x + d.vx * dt + Math.sin(this.t * 0.6 + d.phase) * 4 * dt + W) % W;
      d.y = (d.y + d.vy * dt + H) % H;
    }
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    const [ox, oy] = this.offset;
    ctx.drawImage(this.sceneCanvas, -MX + ox, -MY + oy);

    // Fog layers
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.fog) {
      const x = -Math.floor(f.off);
      ctx.drawImage(f.canvas, x, 0);
      if (x + 1600 < W) {
        ctx.drawImage(f.canvas, x + 1600, 0);
      }
    }

    // Floating dust motes
    for (const d of this.dust) {
      const tw = 0.5 + 0.5 * Math.sin(this.t * d.freq + d.phase);
      ctx.fillStyle = `rgba(230, 225, 210, ${(0.14 + 0.35 * tw).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Darkness mask punched by mouse flashlight, corridor lamp, far door halo
    const dctx = this.darknessBuffer.getContext('2d')!;
    dctx.globalCompositeOperation = 'source-over';
    dctx.clearRect(0, 0, W, H);
    dctx.drawImage(this.darkBase, 0, 0);

    dctx.globalCompositeOperation = 'destination-out';
    const pulse = 1 + 0.03 * Math.sin(this.t * 2.3);
    const lr = 270 * pulse;
    dctx.drawImage(this.lanternHole, this.mouse[0] - lr, this.mouse[1] - lr, lr * 2, lr * 2);

    const lamp = clamp(this.light.level);
    const lampPos = this.toScreen(project(0, -0.2, LAMP_Z));
    if (lamp > 0.04) {
      dctx.save();
      dctx.globalAlpha = lamp;
      dctx.drawImage(this.lampHole, lampPos[0] - 330, lampPos[1] - 330);
      dctx.restore();
    }

    const far = this.toScreen(project(0, 0.2, Z_FAR));
    dctx.drawImage(this.doorHole, far[0] - 170, far[1] - 170);

    ctx.drawImage(this.darknessBuffer, 0, 0);

    // Additive door glow
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const flick = 0.85 + 0.15 * Math.sin(this.t * 5.0);
    ctx.globalAlpha = clamp(0.55 + 0.45 * Math.pow(lamp, 0.3)) * flick;
    ctx.drawImage(this.doorGlow, far[0] - 190, far[1] - 190);
    ctx.restore();

    // Watcher silhouette
    this.watcher.draw(ctx, ox, oy);

    // Additive lamp bloom & floor pool
    if (lamp > 0.04) {
      const ceilPos = this.toScreen(project(0, -CEIL, LAMP_Z));
      const floorPos = this.toScreen(project(0, FLOOR, LAMP_Z));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = lamp;
      ctx.drawImage(this.lampGlow, ceilPos[0] - 250, ceilPos[1] - 250);
      ctx.drawImage(this.lampPool, floorPos[0] - 280, floorPos[1] - 85, 560, 170);
      ctx.restore();
    }
  }
}
