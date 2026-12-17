"""Menu widgets. All share: rect, update(dt, active), draw(surface, intro)."""
import math
import random

import pygame

from engine import gfx

BASE_COL, HOT_COL = (150, 143, 134), (238, 228, 212)
RED = (190, 24, 24)


def _marker(surface, x, cy, length, strength):
    """Glowing red tick that grows in front of the active item."""
    if length < 1 or strength <= 0.01:
        return
    surface.fill((int(150 * strength), int(20 * strength), int(20 * strength)), (x, cy - 1, length, 2),
                 special_flags=pygame.BLEND_RGB_ADD)
    surface.fill((int(34 * strength), int(4 * strength), int(4 * strength)), (x, cy - 4, length, 8),
                 special_flags=pygame.BLEND_RGB_ADD)


class MenuButton:
    def __init__(self, label, x, y, font, action, enabled=True):
        self.label, self.x, self.y, self.font = label, x, y, font
        self.action, self.enabled = action, enabled
        self.hover = self.flash = self.jitter = 0.0
        self.jx = 0
        w, h = gfx.render_spaced(font, label, (255, 255, 255), 9).get_size()
        self.rect = pygame.Rect(x - 16, y - 8, w + 80, h + 16)

    def update(self, dt, active):
        self.hover = gfx.approach(self.hover, 1.0 if active else 0.0, 12, dt)
        self.flash = max(0.0, self.flash - dt * 4.5)
        if active and self.hover > 0.8 and self.enabled:
            self.jitter -= dt
            if self.jitter <= 0:  # rare 1-2px stutter makes the highlight feel unstable
                self.jx = random.choice((-2, -1, 0, 0, 0, 0, 1, 2))
                self.jitter = 0.06 if self.jx else random.uniform(0.2, 1.6)
        else:
            self.jx = 0

    # Keep the same input interface as settings rows. Buttons do not need
    # drag handling, but SettingsMenu dispatches these events to every item.
    def mouse_motion(self, pos):
        return None

    def mouse_down(self, pos):
        return False

    def mouse_up(self):
        return None

    def draw(self, surface, intro=1.0):
        if intro <= 0:
            return
        e, h = gfx.smoothstep(intro), self.hover
        base = BASE_COL if self.enabled else (74, 71, 68)
        col = gfx.lerp_color(base, HOT_COL, h if self.enabled else 0)
        if self.flash > 0:
            col = gfx.lerp_color(col, (255, 255, 255), self.flash)
        spacing = int(round(gfx.lerp(4, 9, gfx.smoothstep(h))))
        x = self.x + 26 * gfx.smoothstep(h) + self.jx - (1 - e) * 46
        text = gfx.render_spaced(self.font, self.label, col, spacing)
        if self.enabled and h > 0.03:
            glow = gfx.render_spaced(self.font, self.label, RED, spacing)
            glow.set_alpha(int(130 * h * e))
            surface.blit(glow, (x - 2, self.y + 1))
        text.set_alpha(int(255 * e))
        surface.blit(text, (x, self.y))
        if self.enabled:
            _marker(surface, self.x - 6, self.y + text.get_height() // 2, int(24 * gfx.smoothstep(h)), h * e)


class Row:
    """Settings row: label on the left, control on the right."""
    CONTROL_X = 380

    def __init__(self, label, x, y, font, small):
        self.label, self.x, self.y, self.font, self.small = label, x, y, font, small
        self.hover = 0.0
        self.rect = pygame.Rect(x - 16, y - 8, 820, 46)

    def update(self, dt, active):
        self.hover = gfx.approach(self.hover, 1.0 if active else 0.0, 12, dt)

    def draw(self, surface, intro=1.0):
        if intro <= 0:
            return
        e, h = gfx.smoothstep(intro), self.hover
        text = gfx.render_spaced(self.font, self.label, gfx.lerp_color(BASE_COL, HOT_COL, h), 4)
        x = self.x + 16 * gfx.smoothstep(h) - (1 - e) * 36
        text.set_alpha(int(255 * e))
        surface.blit(text, (x, self.y))
        _marker(surface, self.x - 6, self.y + text.get_height() // 2, int(14 * gfx.smoothstep(h)), h * e)
        self.draw_control(surface, e, h)

    def draw_control(self, surface, e, h): ...
    def key(self, key): return False
    def mouse_down(self, pos): return False
    def mouse_motion(self, pos): ...
    def mouse_up(self): ...

    def _value_text(self, surface, text, x, e, h, col=None):
        col = col or gfx.lerp_color((170, 160, 150), (240, 230, 214), h)
        s = gfx.render_spaced(self.small, text, col, 3)
        s.set_alpha(int(255 * e))
        surface.blit(s, (x, self.y + 4))
        return s


class SliderRow(Row):
    TRACK_W = 300

    def __init__(self, label, x, y, font, small, get, set_, tick=None, released=None):
        super().__init__(label, x, y, font, small)
        self.get, self.set, self.tick, self.released = get, set_, tick, released
        self.dragging = False
        self.track_x = x + self.CONTROL_X
        self.hit = pygame.Rect(self.track_x - 12, y - 6, self.TRACK_W + 24, 42)
        self._last_tick = self.get()

    def _apply(self, v):
        v = round(gfx.clamp(v) * 100) / 100
        if v != self.get():
            self.set(v)
            if self.tick and abs(v - self._last_tick) >= 0.05:
                self._last_tick = v
                self.tick()

    def key(self, key):
        if key in (pygame.K_LEFT, pygame.K_a):
            self._apply(self.get() - 0.05)
            return True
        if key in (pygame.K_RIGHT, pygame.K_d):
            self._apply(self.get() + 0.05)
            return True
        return False

    def mouse_down(self, pos):
        if self.hit.collidepoint(pos):
            self.dragging = True
            self.mouse_motion(pos)
            return True
        return False

    def mouse_motion(self, pos):
        if self.dragging:
            self._apply((pos[0] - self.track_x) / self.TRACK_W)

    def mouse_up(self):
        if self.dragging and self.released:
            self.released()
        self.dragging = False

    def draw_control(self, surface, e, h):
        v, cy, tx = self.get(), self.y + 18, self.track_x
        tw = self.TRACK_W
        pygame.draw.line(surface, (62, 58, 54), (tx, cy), (tx + tw, cy), 2)
        fx = int(tx + tw * v)
        if fx > tx:
            pygame.draw.line(surface, gfx.lerp_color((110, 20, 20), RED, h), (tx, cy), (fx, cy), 2)
        r = 6 + int(2 * h)
        pygame.draw.polygon(surface, gfx.lerp_color((170, 160, 148), (240, 230, 214), h),
                            [(fx, cy - r), (fx + r, cy), (fx, cy + r), (fx - r, cy)])
        self._value_text(surface, f"{int(round(v * 100)):3d}", tx + tw + 24, e, h)


class ToggleRow(Row):
    def __init__(self, label, x, y, font, small, get, set_, tick=None):
        super().__init__(label, x, y, font, small)
        self.get, self.set, self.tick = get, set_, tick
        self.hit = pygame.Rect(x + self.CONTROL_X - 12, y - 6, 220, 42)

    def toggle(self):
        self.set(not self.get())
        if self.tick:
            self.tick()

    def key(self, key):
        if key in (pygame.K_LEFT, pygame.K_RIGHT, pygame.K_RETURN, pygame.K_SPACE, pygame.K_a, pygame.K_d):
            self.toggle()
            return True
        return False

    def mouse_down(self, pos):
        if self.hit.collidepoint(pos):
            self.toggle()
            return True
        return False

    def draw_control(self, surface, e, h):
        on = self.get()
        x = self.x + self.CONTROL_X
        self._value_text(surface, "OFF", x, e, h, (240, 230, 214) if not on else (82, 78, 74))
        self._value_text(surface, "ON", x + 90, e, h, (205, 40, 40) if on else (82, 78, 74))


class ChoiceRow(Row):
    def __init__(self, label, x, y, font, small, options, get, set_, tick=None):
        super().__init__(label, x, y, font, small)
        self.options, self.get, self.set, self.tick = options, get, set_, tick
        self.hit = pygame.Rect(x + self.CONTROL_X - 12, y - 6, 360, 42)

    def _index(self):
        cur = self.get()
        return self.options.index(cur) if cur in self.options else 0

    def step(self, d):
        self.set(self.options[(self._index() + d) % len(self.options)])
        if self.tick:
            self.tick()

    def key(self, key):
        if key in (pygame.K_LEFT, pygame.K_a):
            self.step(-1)
            return True
        if key in (pygame.K_RIGHT, pygame.K_d, pygame.K_RETURN, pygame.K_SPACE):
            self.step(1)
            return True
        return False

    def mouse_down(self, pos):
        if self.hit.collidepoint(pos):
            self.step(-1 if pos[0] < self.hit.centerx else 1)
            return True
        return False

    def draw_control(self, surface, e, h):
        x, cy = self.x + self.CONTROL_X, self.y + 18
        w, hh = self.options[self._index()]
        s = self._value_text(surface, f"{w} x {hh}", x + 26, e, h)
        col = gfx.lerp_color((100, 94, 88), RED, h)
        pygame.draw.lines(surface, col, False, [(x + 10, cy - 7), (x + 2, cy), (x + 10, cy + 7)], 2)
        ex = x + 26 + s.get_width() + 18
        pygame.draw.lines(surface, col, False, [(ex, cy - 7), (ex + 8, cy), (ex, cy + 7)], 2)
