import { approach, clamp, drawSpacedText } from '../engine/gfx';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function inRect(px: number, py: number, r: Rect): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export class MenuButton {
  public readonly label: string;
  public readonly rect: Rect;
  public readonly onClick: () => void;
  public focused = false;
  public hovered = false;
  private hoverT = 0;

  constructor(label: string, rect: Rect, onClick: () => void) {
    this.label = label;
    this.rect = rect;
    this.onClick = onClick;
  }

  public hitTest(x: number, y: number): boolean {
    return inRect(x, y, this.rect);
  }

  public update(dt: number): void {
    const active = this.hovered || this.focused;
    this.hoverT = approach(this.hoverT, active ? 1 : 0, 14, dt);
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    const { x, y, w, h } = this.rect;
    const t = this.hoverT;

    ctx.save();
    if (t > 0.02) {
      const grad = ctx.createLinearGradient(x, y, x + w, y);
      grad.addColorStop(0, `rgba(128, 20, 22, ${(t * 0.24).toFixed(3)})`);
      grad.addColorStop(0.7, `rgba(70, 14, 16, ${(t * 0.08).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      ctx.fillStyle = `rgba(180, 38, 34, ${(t * 0.85).toFixed(3)})`;
      ctx.fillRect(x, y + 6, 2, h - 12);
    }

    const offsetX = x + 14 + t * 10;
    ctx.font = '400 20px "Cinzel", Georgia, serif';
    ctx.textBaseline = 'middle';
    const r = Math.round(182 + t * 62);
    const g = Math.round(176 + t * 52);
    const b = Math.round(164 + t * 44);
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    drawSpacedText(ctx, this.label, offsetX, y + h / 2, 2.4);
    ctx.restore();
  }
}

export class SliderRow {
  public readonly label: string;
  public readonly rect: Rect;
  public value: number;
  public focused = false;
  public hovered = false;
  public dragging = false;
  private onChange: (v: number) => void;

  constructor(label: string, rect: Rect, initial: number, onChange: (v: number) => void) {
    this.label = label;
    this.rect = rect;
    this.value = clamp(initial);
    this.onChange = onChange;
  }

  private get trackRect(): Rect {
    return {
      x: this.rect.x + 240,
      y: this.rect.y + this.rect.h / 2 - 2,
      w: this.rect.w - 310,
      h: 4,
    };
  }

  public hitTest(x: number, y: number): boolean {
    return inRect(x, y, this.rect);
  }

  public setFromPointer(x: number): void {
    const tr = this.trackRect;
    const next = clamp((x - tr.x) / tr.w);
    if (Math.abs(next - this.value) > 0.002) {
      this.value = next;
      this.onChange(this.value);
    }
  }

  public nudge(delta: number): void {
    const next = clamp(Math.round((this.value + delta) * 20) / 20);
    if (next !== this.value) {
      this.value = next;
      this.onChange(this.value);
    }
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    const { x, y, w, h } = this.rect;
    const active = this.focused || this.hovered || this.dragging;
    const tr = this.trackRect;

    ctx.save();
    if (active) {
      ctx.fillStyle = 'rgba(130, 22, 22, 0.14)';
      ctx.fillRect(x, y, w, h);
    }

    ctx.font = '400 17px "Cinzel", Georgia, serif';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = active ? '#eae1d2' : '#aba497';
    drawSpacedText(ctx, this.label, x + 14, y + h / 2, 1.8);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(tr.x, tr.y, tr.w, tr.h);

    const fillW = tr.w * this.value;
    ctx.fillStyle = active ? '#b3322c' : '#7a2522';
    ctx.fillRect(tr.x, tr.y, fillW, tr.h);

    ctx.fillStyle = '#e8dfd0';
    ctx.beginPath();
    ctx.arc(tr.x + fillW, tr.y + 2, active ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '400 13px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = active ? '#e2d9c9' : '#8e887d';
    ctx.fillText(`${Math.round(this.value * 100)}%`, x + w - 12, y + h / 2);
    ctx.restore();
  }
}

export class ToggleRow {
  public readonly label: string;
  public readonly rect: Rect;
  public value: boolean;
  public focused = false;
  public hovered = false;
  private onToggle: (v: boolean) => void;

  constructor(label: string, rect: Rect, initial: boolean, onToggle: (v: boolean) => void) {
    this.label = label;
    this.rect = rect;
    this.value = initial;
    this.onToggle = onToggle;
  }

  public hitTest(x: number, y: number): boolean {
    return inRect(x, y, this.rect);
  }

  public toggle(): void {
    this.value = !this.value;
    this.onToggle(this.value);
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    const { x, y, w, h } = this.rect;
    const active = this.focused || this.hovered;

    ctx.save();
    if (active) {
      ctx.fillStyle = 'rgba(130, 22, 22, 0.14)';
      ctx.fillRect(x, y, w, h);
    }

    ctx.font = '400 17px "Cinzel", Georgia, serif';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = active ? '#eae1d2' : '#aba497';
    drawSpacedText(ctx, this.label, x + 14, y + h / 2, 1.8);

    ctx.font = '500 13px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = this.value ? '#cf483e' : '#847e74';
    ctx.fillText(this.value ? 'ENABLED' : 'OFF', x + w - 12, y + h / 2);
    ctx.restore();
  }
}
