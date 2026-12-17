"""Game title with worn, scratched lettering, blood-red bloom, chromatic fringes, VHS tearing,
and a tagline that occasionally tells you something it shouldn't."""
import math
import random

import pygame

from engine import gfx

ALT_TAGLINES = ["it can see you", "do not turn around", "you were never alone",
                "check behind you", "it moved closer", "you left the door open"]


class TitleCard:
    def __init__(self, fonts, text, tagline, pos):
        self.pos, self.rng = pos, random.Random()
        self.fonts, self.tagline = fonts, tagline
        font = fonts.get("title", 92, bold=True)
        spacing, glyphs, x = 12, [], 0
        for ch in text:
            g = font.render(ch, True, (216, 208, 194))
            glyphs.append((g, x))
            x += g.get_width() + (spacing if ch != " " else spacing // 2)
        w, h = x - spacing, font.get_height()
        base = pygame.Surface((w, h), pygame.SRCALPHA)
        for g, gx in glyphs:
            base.blit(g, (gx, 0))
        grad = pygame.Surface((w, h))                        # lettering decays towards the bottom
        for yy in range(h):
            v = int(255 - 135 * (yy / h) ** 1.4)
            pygame.draw.line(grad, (v, int(v * .97), int(v * .93)), (0, yy), (w, yy))
        base.blit(grad, (0, 0), special_flags=pygame.BLEND_RGB_MULT)
        r = random.Random(7)
        for _ in range(int(w * h / 260)):                    # pitting
            pygame.draw.circle(base, (0, 0, 0, 0), (r.randrange(w), r.randrange(h)), r.choice((1, 1, 1, 2)))
        for _ in range(7):                                   # scratches
            x0 = r.randrange(w)
            pygame.draw.line(base, (0, 0, 0, 0), (x0, r.randrange(h // 3)), (x0 + r.randint(-30, 30), r.randrange(h // 2, h)), 1)
        self.base, self.size = base, (w, h)
        self.pad = pad = 60
        glow = pygame.Surface((w + 2 * pad, h + 2 * pad), pygame.SRCALPHA)
        tint = base.copy()
        tint.fill((170, 10, 10, 255), special_flags=pygame.BLEND_RGBA_MULT)
        glow.blit(tint, (pad, pad))
        small = pygame.transform.smoothscale(glow, (glow.get_width() // 6, glow.get_height() // 6))
        self.glow = pygame.transform.smoothscale(small, glow.get_size())
        # fringe layers for additive blits must be opaque-on-black (transparent pixels keep RGB)
        self.red, self.cyan = (self._fringe(base, c) for c in ((255, 0, 0), (0, 255, 255)))
        self.tag_font = fonts.get("ui", 24, italic=True)
        self.t, self.glitch = 0.0, 0.0
        self.next_glitch = self.rng.uniform(5, 9)
        self.alt, self.alt_t, self.next_alt = None, 0.0, self.rng.uniform(14, 24)

    @staticmethod
    def _fringe(base, color):
        s = pygame.Surface(base.get_size())
        s.fill((0, 0, 0))
        s.blit(base, (0, 0))
        s.fill(color, special_flags=pygame.BLEND_RGB_MULT)
        return s

    def poke(self, strength=1.0):
        self.glitch = 0.18 * strength

    def update(self, dt):
        self.t += dt
        self.glitch = max(0.0, self.glitch - dt)
        self.next_glitch -= dt
        if self.next_glitch <= 0:
            self.next_glitch = self.rng.uniform(6, 15)
            self.glitch = self.rng.uniform(0.1, 0.28)
        self.next_alt -= dt
        if self.next_alt <= 0 and self.alt is None:
            self.alt, self.alt_t = self.rng.choice(ALT_TAGLINES), 0.9
        if self.alt is not None:
            self.alt_t -= dt
            if self.alt_t <= 0:
                self.alt, self.next_alt = None, self.rng.uniform(16, 32)

    def draw(self, surface, intro=1.0):
        if intro <= 0:
            return
        x, y = self.pos
        w, h = self.size
        e = gfx.smoothstep(intro)
        g = min(1.0, self.glitch / 0.2)
        breathe = 0.5 + 0.5 * math.sin(self.t * 0.9)
        self.glow.set_alpha(int((60 + 45 * breathe + 80 * g) * e))
        surface.blit(self.glow, (x - self.pad, y - self.pad))
        if g > 0 and self.rng.random() < 0.12:
            return                                           # one-frame dropout
        fringe = 1 + int(g * 8)
        self.base.set_alpha(int(255 * e))
        surface.blit(self.red, (x - fringe, y), special_flags=pygame.BLEND_RGB_ADD)
        surface.blit(self.cyan, (x + fringe, y), special_flags=pygame.BLEND_RGB_ADD)
        surface.blit(self.base, (x, y))
        if g > 0:
            for _ in range(5):
                by, bh = self.rng.randrange(0, h - 10), self.rng.randint(5, 24)
                surface.blit(self.base, (x + self.rng.randint(-40, 40) * g, y + by), area=(0, by, w, bh))
        # tagline
        text = self.alt or self.tagline
        col = (150, 24, 24) if self.alt else (118, 110, 102)
        flick = 1.0 if self.alt else 0.75 + 0.25 * math.sin(self.t * 1.7)
        s = gfx.render_spaced(self.tag_font, text, col, 7)
        s.set_alpha(int(255 * flick * e))
        surface.blit(s, (x + 4 + (self.rng.randint(-3, 3) if self.alt else 0), y + h + 6))
