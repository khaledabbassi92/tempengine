"""Screen handling and atmospheric post-processing:
film grain, scanlines, light flicker, VHS tearing/chromatic glitches, tracking line, flash."""

import os
import random
import pygame
from engine.config import INTERNAL_W as W, INTERNAL_H as H, RESOLUTIONS


class Display:
    """Owns the OS window. All game code draws to `canvas` (1280x720) which is scaled to fit."""

    def __init__(self, settings):
        self.settings = settings
        self.window = None
        self.canvas = None
        self.scale, self.offset = 1.0, (0, 0)
        self._scaled, self._size = None, (W, H)
        self.apply()

    @staticmethod
    def desktop_size():
        try:
            return pygame.display.get_desktop_sizes()[0]
        except (pygame.error, AttributeError, IndexError):
            info = pygame.display.Info()
            return info.current_w, info.current_h

    def available_resolutions(self):
        dw, dh = self.desktop_size()
        res = [r for r in RESOLUTIONS if r[0] <= dw and r[1] <= dh]
        cur = tuple(self.settings["resolution"])
        if cur not in res:
            res.append(cur)
            res.sort()
        return res or [(W, H)]

    def apply(self):
        w, h = self.settings["resolution"]
        flags = pygame.FULLSCREEN if self.settings["fullscreen"] else pygame.RESIZABLE
        try:
            self.window = pygame.display.set_mode((w, h), flags)
        except pygame.error as exc:
            print(f"[display] mode {w}x{h} failed ({exc}); falling back to windowed 1280x720")
            self.settings["fullscreen"] = False
            self.settings["resolution"] = [W, H]
            self.window = pygame.display.set_mode((W, H), pygame.RESIZABLE)
        if self.canvas is None:
            self.canvas = pygame.Surface((W, H)).convert()
        self.update_viewport()

    def update_viewport(self):
        self.window = pygame.display.get_surface()
        ww, wh = self.window.get_size()
        self.scale = min(ww / W, wh / H)
        self._size = (max(1, int(W * self.scale)), max(1, int(H * self.scale)))
        self.offset = ((ww - self._size[0]) // 2, (wh - self._size[1]) // 2)
        self._scaled = None if self._size == (W, H) else pygame.Surface(self._size, 0, self.canvas)

    def to_internal(self, pos):
        return ((pos[0] - self.offset[0]) / self.scale, (pos[1] - self.offset[1]) / self.scale)

    def present(self):
        if self.offset != (0, 0):
            self.window.fill((0, 0, 0))
        if self._scaled is None:
            self.window.blit(self.canvas, self.offset)
        else:
            pygame.transform.smoothscale(self.canvas, self._size, self._scaled)
            self.window.blit(self._scaled, self.offset)
        pygame.display.flip()


class PostFX:
    def __init__(self, size):
        self.w, self.h = size
        self.rng = random.Random()
        self.quality = 0
        self.light = 1.0
        self.on_glitch = None

        lw, lh = self.w // 3 + 1, self.h // 3
        table = bytes((v * v // 255) * 20 // 255 for v in range(256))
        self.grain = []
        for _ in range(6):
            g = os.urandom(lw * lh).translate(table)
            rgb = bytearray(lw * lh * 3)
            rgb[0::3] = rgb[1::3] = rgb[2::3] = g
            small = pygame.image.frombuffer(bytes(rgb), (lw, lh), "RGB")
            self.grain.append(pygame.transform.scale(small, (self.w, self.h)).convert())
        self._last_grain = 0

        self.scan = pygame.Surface(size).convert()
        self.scan.fill((255, 255, 255))
        for y in range(0, self.h, 3):
            pygame.draw.line(self.scan, (218, 218, 218), (0, y), (self.w, y))
        self.dim = pygame.Surface(size).convert()

        self.bar = pygame.Surface((self.w, 18)).convert()
        for yy in range(18):
            v = int(30 * (1 - abs(yy - 9) / 9))
            pygame.draw.line(self.bar, (v, v, v), (0, yy), (self.w, yy))

        self.glitch_t = 0.0
        self.glitch_strength = 1.0
        self.next_glitch = self.rng.uniform(5, 11)
        self._bands, self._band_timer = [], 0.0
        self.track_t, self.next_track = -1.0, self.rng.uniform(8, 16)
        self.flash_alpha = 0.0
        self.flash_color = (120, 12, 12)
        self._flash_surf = pygame.Surface(size, pygame.SRCALPHA)

    def trigger_glitch(self, duration=0.25, strength=1.0):
        self.glitch_t, self.glitch_strength = duration, strength
        self._band_timer = 0.0
        if self.on_glitch:
            self.on_glitch()

    def trigger_flash(self, color=(120, 12, 12), alpha=0.5):
        if isinstance(color, str) and color.startswith("#") and len(color) == 7:
            color = tuple(int(color[i:i + 2], 16) for i in (1, 3, 5))
        self.flash_color = color
        self.flash_alpha = max(self.flash_alpha, alpha)

    def update(self, dt):
        self.flash_alpha = max(0.0, self.flash_alpha - dt * 2.2)
        self.next_glitch -= dt
        if self.next_glitch <= 0:
            self.next_glitch = self.rng.uniform(7, 18)
            self.trigger_glitch(self.rng.uniform(0.12, 0.3), self.rng.uniform(0.5, 1.0))
        if self.glitch_t > 0:
            self.glitch_t -= dt
            self._band_timer -= dt
            if self._band_timer <= 0:
                self._band_timer = 0.045
                self._bands = [
                    (
                        self.rng.randrange(0, self.h - 70),
                        self.rng.randint(6, 60),
                        int(self.rng.choice((-1, 1)) * self.rng.randint(8, 60) * self.glitch_strength),
                    )
                    for _ in range(self.rng.randint(2, 5))
                ]
        self.next_track -= dt
        if self.next_track <= 0 and self.track_t < 0:
            self.track_t, self.next_track = 0.0, self.rng.uniform(10, 22)
        if self.track_t >= 0:
            self.track_t += dt / 1.6
            if self.track_t > 1:
                self.track_t = -1.0

    def apply(self, s):
        if self.glitch_t > 0:
            for y, bh, dx in self._bands:
                band = s.subsurface((0, y, self.w, bh)).copy()
                s.blit(band, (dx, y))
                s.blit(band, (dx - self.w if dx > 0 else dx + self.w, y))
                red, cyan = band.copy(), band
                red.fill((150, 25, 25), special_flags=pygame.BLEND_RGB_MULT)
                cyan.fill((25, 130, 130), special_flags=pygame.BLEND_RGB_MULT)
                s.blit(red, (dx + 9, y), special_flags=pygame.BLEND_RGB_ADD)
                s.blit(cyan, (dx - 9, y), special_flags=pygame.BLEND_RGB_ADD)
        if self.track_t >= 0 and self.quality < 2:
            y = int(self.track_t * (self.h + 40)) - 20
            if 0 <= y < self.h - 18:
                strip = s.subsurface((0, y, self.w, 18)).copy()
                s.blit(strip, (self.rng.randint(-5, 5), y))
                s.blit(self.bar, (0, y), special_flags=pygame.BLEND_RGB_ADD)

        i = self.rng.randrange(len(self.grain))
        if i == self._last_grain:
            i = (i + 1) % len(self.grain)
        self._last_grain = i
        s.blit(self.grain[i], (0, 0), special_flags=pygame.BLEND_RGB_ADD)
        if self.quality < 1:
            s.blit(self.scan, (0, 0), special_flags=pygame.BLEND_RGB_MULT)
        if self.quality < 2 and self.light < 0.995:
            v = int(255 * (0.8 + 0.2 * self.light))
            self.dim.fill((v, v, v))
            s.blit(self.dim, (0, 0), special_flags=pygame.BLEND_RGB_MULT)
        if self.flash_alpha > 0.01:
            self._flash_surf.fill((*self.flash_color, int(255 * min(1.0, self.flash_alpha))))
            s.blit(self._flash_surf, (0, 0))
