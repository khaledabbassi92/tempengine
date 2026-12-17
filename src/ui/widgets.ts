import {
  type RGB,
  approach,
  clamp,
  drawSpacedText,
  lerp,
  lerpColor,
  measureSpacedText,
  rgbStr,
  smoothstep,
} from '../engine/gfx';

const BASE_COL: RGB = [165, 159, 150];
const HOT_COL: RGB = [238, 232, 220];
const RED: RGB = [184, 30, 30];

function drawMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  cy: number,
  length: number,
  strength: number,
): void {
  if (length <= 1 || strength <= 0.02) return;
  ctx.save();
  ctx.fillStyle = rgbStr([185, 28, 28], strength);
  ctx.fillRect(x, cy - 1, length, 2);

  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = `rgba(${Math.round(34 * strength)}, ${Math.round(4 * strength)}, ${Math.round(4 * strength)}, 1)`;
  ctx.fillRect(x, cy - 4, length, 8);
  ctx.restore();
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function pointInRect(px: number, py: number, r: Rect): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export interface MenuItem {
  rect: Rect;
  update(dt: number, active: boolean): void;
  draw(ctx: CanvasRenderingContext2D, intro?: number): void;
  mouseMotion?(px: number, py: number): void;
  mouseDown?(px: number, py: number): boolean;
  mouseUp?(): void;
  key?(key: string): boolean;
}

export class MenuButton implements MenuItem {
  public label: string;
  public x: number;
  public y: number;
  public font: string;
  public action: () => void;
  public enabled: boolean;
  public rect: Rect;

  public hover = 0;
  public flash = 0;
  private jitterTimer = 0;
  private jx = 0;

  constructor(
    label: string,
    x: number,
    y: number,
    font: string,
    action: () => void,
    enabled = true,
  ) {
    this.label = label;
    this.x = x;
    this.y = y;
    this.font = font;
    this.action = action;
    this.enabled = enabled;
    const probe = document.createElement('canvas').getContext('2d')!;
    probe.font = font;
    const w = measureSpacedText(probe, label, 9);
    this.rect = { x: x - 16, y: y - 8, w: w + 80, h: 48 };
  }

  public update(dt: number, active: boolean): void {
    this.hover = approach(this.hover, active ? 1 : 0, 12, dt);
    this.flash = Math.max(0, this.flash - dt * 4.5);

    if (active && this.hover > 0.8 && this.enabled) {
      this.jitterTimer -= dt;
      if (this.jitterTimer <= 0) {
        const choices = [-2, -1, 0, 0, 0, 0, 1, 2];
        this.jx = choices[Math.floor(Math.random() * choices.length)];
        this.jitterTimer = this.jx !== 0 ? 0.06 : 0.2 + Math.random() * 1.4;
      }
    } else {
      this.jx = 0;
    }
  }

  public draw(ctx: CanvasRenderingContext2D, intro = 1): void {
    if (intro <= 0) return;
    const e = smoothstep(intro);
    const h = this.hover;
    const base: RGB = this.enabled ? BASE_COL : [74, 71, 68];
    let col = lerpColor(base, HOT_COL, this.enabled ? h : 0);
    if (this.flash > 0) col = lerpColor(col, [255, 255, 255], this.flash);

    const spacing = Math.round(lerp(4, 9, smoothstep(h)));
    const x = this.x + 26 * smoothstep(h) + this.jx - (1 - e) * 46;

    ctx.save();
    ctx.font = this.font;
    ctx.textBaseline = 'top';

    if (this.enabled && h > 0.03) {
      ctx.fillStyle = rgbStr(RED, 0.51 * h * e);
      drawSpacedText(ctx, this.label, x - 2, this.y + 1, spacing);
    }

    ctx.fillStyle = rgbStr(col, e);
    drawSpacedText(ctx, this.label, x, this.y, spacing);

    if (this.enabled) {
      drawMarker(ctx, this.x - 6, this.y + 18, Math.floor(24 * smoothstep(h)), h * e);
    }
    ctx.restore();
  }
}

abstract class SettingsRow implements MenuItem {
  protected static readonly CONTROL_X = 380;
  public label: string;
  public x: number;
  public y: number;
  public font: string;
  public smallFont: string;
  public rect: Rect;
  protected hover = 0;

  constructor(label: string, x: number, y: number, font: string, smallFont: string) {
    this.label = label;
    this.x = x;
    this.y = y;
    this.font = font;
    this.smallFont = smallFont;
    this.rect = { x: x - 16, y: y - 8, w: 820, h: 46 };
  }

  public update(dt: number, active: boolean): void {
    this.hover = approach(this.hover, active ? 1 : 0, 12, dt);
  }

  public draw(ctx: CanvasRenderingContext2D, intro = 1): void {
    if (intro <= 0) return;
    const e = smoothstep(intro);
    const h = this.hover;

    ctx.save();
    ctx.font = this.font;
    ctx.textBaseline = 'top';
    ctx.fillStyle = rgbStr(lerpColor(BASE_COL, HOT_COL, h), e);
    const x = this.x + 16 * smoothstep(h) - (1 - e) * 36;
    drawSpacedText(ctx, this.label, x, this.y, 4);
    drawMarker(ctx, this.x - 6, this.y + 16, Math.floor(14 * smoothstep(h)), h * e);
    this.drawControl(ctx, e, h);
    ctx.restore();
  }

  protected valueText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    e: number,
    h: number,
    col?: RGB,
  ): number {
    const color = col ?? lerpColor([170, 160, 150], [240, 230, 214], h);
    ctx.font = this.smallFont;
    ctx.fillStyle = rgbStr(color, e);
    return drawSpacedText(ctx, text, x, this.y + 4, 3);
  }

  protected abstract drawControl(ctx: CanvasRenderingContext2D, e: number, h: number): void;
  public key(_key: string): boolean {
    return false;
  }
  public mouseDown(_px: number, _py: number): boolean {
    return false;
  }
  public mouseMotion(_px: number, _py: number): void {}
  public mouseUp(): void {}
}

export class SliderRow extends SettingsRow {
  private static readonly TRACK_W = 300;
  private get: () => number;
  private set: (v: number) => void;
  private tick?: () => void;
  private released?: () => void;
  public dragging = false;
  private trackX: number;
  private hit: Rect;
  private lastTick: number;

  constructor(
    label: string,
    x: number,
    y: number,
    font: string,
    smallFont: string,
    get: () => number,
    set: (v: number) => void,
    tick?: () => void,
    released?: () => void,
  ) {
    super(label, x, y, font, smallFont);
    this.get = get;
    this.set = set;
    this.tick = tick;
    this.released = released;
    this.trackX = x + SettingsRow.CONTROL_X;
    this.hit = { x: this.trackX - 12, y: y - 6, w: SliderRow.TRACK_W + 24, h: 42 };
    this.lastTick = get();
  }

  private apply(raw: number): void {
    const v = Math.round(clamp(raw) * 100) / 100;
    if (v !== this.get()) {
      this.set(v);
      if (this.tick && Math.abs(v - this.lastTick) >= 0.05) {
        this.lastTick = v;
        this.tick();
      }
    }
  }

  public override key(key: string): boolean {
    if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
      this.apply(this.get() - 0.05);
      return true;
    }
    if (key === 'ArrowRight' || key === 'd' || key === 'D') {
      this.apply(this.get() + 0.05);
      return true;
    }
    return false;
  }

  public override mouseDown(px: number, py: number): boolean {
    if (pointInRect(px, py, this.hit)) {
      this.dragging = true;
      this.mouseMotion(px, py);
      return true;
    }
    return false;
  }

  public override mouseMotion(px: number, _py: number): void {
    if (this.dragging) {
      this.apply((px - this.trackX) / SliderRow.TRACK_W);
    }
  }

  public override mouseUp(): void {
    if (this.dragging && this.released) {
      this.released();
    }
    this.dragging = false;
  }

  protected drawControl(ctx: CanvasRenderingContext2D, e: number, h: number): void {
    const v = this.get();
    const cy = this.y + 18;
    const tx = this.trackX;
    const tw = SliderRow.TRACK_W;

    ctx.save();
    ctx.globalAlpha = e;
    ctx.strokeStyle = 'rgb(62, 58, 54)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx, cy);
    ctx.lineTo(tx + tw, cy);
    ctx.stroke();

    const fx = Math.floor(tx + tw * v);
    if (fx > tx) {
      ctx.strokeStyle = rgbStr(lerpColor([110, 20, 20], RED, h));
      ctx.beginPath();
      ctx.moveTo(tx, cy);
      ctx.lineTo(fx, cy);
      ctx.stroke();
    }

    const r = 6 + Math.floor(2 * h);
    ctx.fillStyle = rgbStr(lerpColor([170, 160, 148], [240, 230, 214], h));
    ctx.beginPath();
    ctx.moveTo(fx, cy - r);
    ctx.lineTo(fx + r, cy);
    ctx.lineTo(fx, cy + r);
    ctx.lineTo(fx - r, cy);
    ctx.closePath();
    ctx.fill();

    const pct = String(Math.round(v * 100)).padStart(3, ' ');
    this.valueText(ctx, pct, tx + tw + 24, e, h);
    ctx.restore();
  }
}

export class ToggleRow extends SettingsRow {
  private get: () => boolean;
  private set: (v: boolean) => void;
  private tick?: () => void;
  private hit: Rect;

  constructor(
    label: string,
    x: number,
    y: number,
    font: string,
    smallFont: string,
    get: () => boolean,
    set: (v: boolean) => void,
    tick?: () => void,
  ) {
    super(label, x, y, font, smallFont);
    this.get = get;
    this.set = set;
    this.tick = tick;
    this.hit = { x: x + SettingsRow.CONTROL_X - 12, y: y - 6, w: 220, h: 42 };
  }

  private toggle(): void {
    this.set(!this.get());
    this.tick?.();
  }

  public override key(key: string): boolean {
    if (
      key === 'ArrowLeft' ||
      key === 'ArrowRight' ||
      key === 'Enter' ||
      key === ' ' ||
      key === 'a' ||
      key === 'A' ||
      key === 'd' ||
      key === 'D'
    ) {
      this.toggle();
      return true;
    }
    return false;
  }

  public override mouseDown(px: number, py: number): boolean {
    if (pointInRect(px, py, this.hit)) {
      this.toggle();
      return true;
    }
    return false;
  }

  protected drawControl(ctx: CanvasRenderingContext2D, e: number, h: number): void {
    const on = this.get();
    const x = this.x + SettingsRow.CONTROL_X;
    this.valueText(ctx, 'OFF', x, e, h, !on ? [240, 230, 214] : [82, 78, 74]);
    this.valueText(ctx, 'ON', x + 90, e, h, on ? [205, 40, 40] : [82, 78, 74]);
  }
}

export class ChoiceRow extends SettingsRow {
  private options: Array<[number, number]>;
  private get: () => [number, number];
  private set: (v: [number, number]) => void;
  private tick?: () => void;
  private hit: Rect;

  constructor(
    label: string,
    x: number,
    y: number,
    font: string,
    smallFont: string,
    options: Array<[number, number]>,
    get: () => [number, number],
    set: (v: [number, number]) => void,
    tick?: () => void,
  ) {
    super(label, x, y, font, smallFont);
    this.options = options;
    this.get = get;
    this.set = set;
    this.tick = tick;
    this.hit = { x: x + SettingsRow.CONTROL_X - 12, y: y - 6, w: 360, h: 42 };
  }

  private index(): number {
    const cur = this.get();
    const idx = this.options.findIndex((o) => o[0] === cur[0] && o[1] === cur[1]);
    return idx >= 0 ? idx : 0;
  }

  private step(delta: number): void {
    const nextIdx = (this.index() + delta + this.options.length) % this.options.length;
    this.set(this.options[nextIdx]);
    this.tick?.();
  }

  public override key(key: string): boolean {
    if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
      this.step(-1);
      return true;
    }
    if (
      key === 'ArrowRight' ||
      key === 'd' ||
      key === 'D' ||
      key === 'Enter' ||
      key === ' '
    ) {
      this.step(1);
      return true;
    }
    return false;
  }

  public override mouseDown(px: number, py: number): boolean {
    if (pointInRect(px, py, this.hit)) {
      const center = this.hit.x + this.hit.w / 2;
      this.step(px < center ? -1 : 1);
      return true;
    }
    return false;
  }

  protected drawControl(ctx: CanvasRenderingContext2D, e: number, h: number): void {
    const x = this.x + SettingsRow.CONTROL_X;
    const cy = this.y + 18;
    const [w, hh] = this.options[this.index()];
    const width = this.valueText(ctx, `${w} x ${hh}`, x + 26, e, h);

    ctx.save();
    ctx.globalAlpha = e;
    ctx.strokeStyle = rgbStr(lerpColor([100, 94, 88], RED, h));
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 10, cy - 7);
    ctx.lineTo(x + 2, cy);
    ctx.lineTo(x + 10, cy + 7);
    ctx.stroke();

    const ex = x + 26 + width + 18;
    ctx.beginPath();
    ctx.moveTo(ex, cy - 7);
    ctx.lineTo(ex + 8, cy);
    ctx.lineTo(ex, cy + 7);
    ctx.stroke();
    ctx.restore();
  }
}
