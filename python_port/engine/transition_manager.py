"""Cinematic scene transitions (fade, iris_collapse, vhs_tear, shutter_slam, phosphor_burn, blood_veil, static_cut)."""

import math
import random
import pygame
from engine import gfx


class TransitionManager:
    def __init__(self, size):
        self.w, self.h = size
        self.overlay = pygame.Surface(size, pygame.SRCALPHA)
        self.state = "idle"  # idle | out | hold | in
        self.t = 0.0
        self.d_out = self.d_in = 0.5
        self.hold = 0.05
        self.callback = None
        self.alpha = 0.0
        self.style = "fade"
        self.rng = random.Random(313)

    @property
    def blocking(self):
        return self.state != "idle"

    def fade_in_from_black(self, duration=2.2, style="fade"):
        self.state, self.t, self.d_in, self.alpha, self.style = "in", 0.0, duration, 1.0, style

    def start(self, callback, out=0.5, inn=0.7, hold=0.06, style="fade"):
        if self.state != "idle":
            return False
        self.callback, self.d_out, self.d_in, self.hold = callback, out, inn, hold
        self.style = style or "fade"
        self.state, self.t = "out", 0.0
        return True

    def update(self, dt):
        if self.state == "idle":
            return
        self.t += dt
        if self.state == "out":
            self.alpha = gfx.smoothstep(self.t / max(0.01, self.d_out))
            if self.t >= self.d_out:
                self.alpha, self.state, self.t = 1.0, "hold", 0.0
                if self.callback:
                    cb, self.callback = self.callback, None
                    cb()
        elif self.state == "hold":
            if self.t >= self.hold:
                self.state, self.t = "in", 0.0
        elif self.state == "in":
            self.alpha = 1.0 - gfx.smoothstep(self.t / max(0.01, self.d_in))
            if self.t >= self.d_in:
                self.alpha, self.state = 0.0, "idle"

    def draw(self, surface):
        p = gfx.clamp(self.alpha)
        if p <= 0.003:
            return
        w, h = self.w, self.h

        if self.style == "iris_collapse":
            self.overlay.fill((2, 2, 3, 255))
            r = int(math.hypot(w / 2, h / 2) * 1.05 * (1.0 - p))
            if r > 2:
                pygame.draw.circle(self.overlay, (0, 0, 0, 0), (w // 2, h // 2), r)
            surface.blit(self.overlay, (0, 0))
            return

        if self.style == "shutter_slam":
            bar_h = int((h / 2) * p)
            if bar_h > 0:
                pygame.draw.rect(surface, (3, 3, 4), (0, 0, w, bar_h))
                pygame.draw.rect(surface, (3, 3, 4), (0, h - bar_h, w, bar_h))
                if 0.15 < p < 0.96:
                    c = (int(155 * (1 - p)), 18, 18)
                    pygame.draw.line(surface, c, (0, bar_h - 1), (w, bar_h - 1), 2)
                    pygame.draw.line(surface, c, (0, h - bar_h), (w, h - bar_h), 2)
            return

        if self.style == "phosphor_burn":
            if p < 0.65:
                k = p / 0.65
                open_h = max(3, int(h * (1 - k)))
                top = (h - open_h) // 2
                pygame.draw.rect(surface, (2, 2, 3), (0, 0, w, top))
                pygame.draw.rect(surface, (2, 2, 3), (0, top + open_h, w, h - (top + open_h)))
                line_col = (int(220 * k), int(205 * k), int(195 * k))
                pygame.draw.line(surface, line_col, (0, top), (w, top), 2)
                pygame.draw.line(surface, line_col, (0, top + open_h), (w, top + open_h), 2)
            else:
                k = (p - 0.65) / 0.35
                surface.fill((2, 2, 3))
                lw = int(w * (1 - k))
                if lw > 2:
                    pygame.draw.rect(surface, (235, 190, 185), ((w - lw) // 2, h // 2 - 2, lw, 4))
            return

        if self.style in ("vhs_tear", "static_cut"):
            self.overlay.fill((3, 3, 5, int(255 * min(1.0, p * 1.15))))
            stripes = 22 if self.style == "static_cut" else 14
            for _ in range(stripes):
                sy = self.rng.randrange(0, h)
                sh = self.rng.randint(2, 14)
                col = (170, 25, 25, int(115 * p)) if self.rng.random() < 0.25 else (215, 220, 215, int(60 * p))
                pygame.draw.rect(self.overlay, col, (0, sy, w, sh))
            surface.blit(self.overlay, (0, 0))
            return

        if self.style == "blood_veil":
            self.overlay.fill((55, 5, 7, int(245 * p)))
            pygame.draw.rect(self.overlay, (14, 2, 3, int(225 * p)), (w // 8, h // 8, w * 3 // 4, h * 3 // 4))
            surface.blit(self.overlay, (0, 0))
            return

        # default fade
        self.overlay.fill((0, 0, 0, int(255 * p)))
        surface.blit(self.overlay, (0, 0))
