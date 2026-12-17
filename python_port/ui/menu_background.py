"""Living backdrop for the menus: a procedurally painted abandoned hospital corridor.

PLACEHOLDER ART: the corridor is drawn in code (one-point perspective) so the game ships with a
real atmosphere before final artwork exists.  Layers, back to front:

  corridor (cached) -> drifting fog -> dust motes -> darkness mask with a mouse-driven
  'flashlight' and the flickering ceiling lamp -> glow of the far door -> the Watcher
  (a silhouette that only relocates while the lamp is dead) -> lamp glow.
"""
import math
import random

import pygame

from engine.config import ASSETS_DIR, INTERNAL_W as W, INTERNAL_H as H
from engine import gfx

MX, MY = 40, 24                      # scene is painted larger than the screen (parallax margin)
SW, SH = W + 2 * MX, H + 2 * MY
F = 880.0                            # focal length
VPX, VPY = SW * 0.60, SH * 0.46      # vanishing point (scene coords)
CW, CEIL, FLOOR, MID = 1.7, 1.35, 1.55, 0.45   # half-width, ceiling/floor heights, dado line
Z_NEAR, Z_FAR, SLICES = 0.7, 30.0, 110
LAMP_Z = 8.85


def P(x, y, z):
    return VPX + x * F / z, VPY + y * F / z


class FlickerLight:
    """steady -> burst of stutters -> (sometimes) dead for a few seconds -> re-ignite."""

    def __init__(self, rng):
        self.rng, self.level, self.state = rng, 1.0, "steady"
        self.timer, self.pattern, self.t = rng.uniform(4, 7), [], 0.0
        self.then_dead = False
        self.went_dark = self.burst_started = False

    def _burst(self, then_dead):
        r = self.rng
        on, segs = r.random() < 0.5, []
        for _ in range(r.randint(4, 9)):
            segs.append((1.0 if on else r.uniform(0.02, 0.25), r.uniform(0.03, 0.22)))
            on = not on
        self.state, self.then_dead, self.burst_started = "burst", then_dead, True
        self.pattern = segs
        self.level, self.timer = self.pattern.pop(0)

    def update(self, dt):
        self.went_dark = self.burst_started = False
        self.t += dt
        self.timer -= dt
        if self.state == "steady":
            self.level = 0.92 + 0.05 * math.sin(self.t * 3.1) + 0.03 * math.sin(self.t * 11.7)
            if self.timer <= 0:
                self._burst(self.rng.random() < 0.65)
        elif self.state == "burst":
            if self.timer <= 0:
                if self.pattern:
                    self.level, self.timer = self.pattern.pop(0)
                elif self.then_dead:
                    self.state, self.level, self.went_dark = "dead", 0.02, True
                    self.timer = self.rng.uniform(1.6, 3.6)
                else:
                    self.state, self.timer = "steady", self.rng.uniform(7, 16)
        else:  # dead
            self.level = 0.02 + (0.03 if self.rng.random() < 0.04 else 0.0)
            if self.timer <= 0:
                self._burst(False)


class Watcher:
    """The thing at the end of the corridor. It never moves while you can see the lamp."""
    PATH = [(0.05, 27.5), (0.45, 22.0), (-CW + 0.3, 18.1), (CW - 0.3, 14.4), (-0.2, 11.0), (CW - 0.3, 7.1)]

    def __init__(self, rng):
        self.rng, self.idx, self.hidden, self.alpha = rng, 0, False, 0.0
        self.sprite = self._make_sprite()
        self._cache = {}

    @staticmethod
    def _make_sprite():
        s = pygame.Surface((72, 200), pygame.SRCALPHA)
        c = (4, 5, 7, 255)
        pygame.draw.ellipse(s, c, (29, 8, 20, 26))
        pygame.draw.rect(s, c, (33, 32, 8, 9))
        pygame.draw.polygon(s, c, [(14, 42), (33, 38), (41, 38), (58, 42), (54, 100), (18, 100)])
        pygame.draw.polygon(s, c, [(14, 42), (8, 46), (2, 110), (2, 152), (7, 154), (11, 112), (19, 58)])
        pygame.draw.polygon(s, c, [(58, 42), (64, 46), (70, 110), (70, 152), (65, 154), (61, 112), (53, 58)])
        pygame.draw.polygon(s, c, [(20, 98), (35, 98), (33, 198), (23, 198)])
        pygame.draw.polygon(s, c, [(37, 98), (52, 98), (50, 198), (40, 198)])
        for dx in (-5, 0, 5):  # long lank hair
            pygame.draw.line(s, c, (33 + dx, 12), (28 + dx * 2, 48), 1)
        return s

    def relocate(self):
        r = self.rng.random()
        if self.hidden:
            self.hidden = r < 0.35
        elif r < 0.55 and self.idx < len(self.PATH) - 1:
            self.idx += 1
        elif r < 0.68 and self.idx > 0:
            self.idx -= 1
        elif r < 0.84:
            self.hidden = True
        if self.idx == len(self.PATH) - 1 and r > 0.7:
            self.idx = 0
        self.alpha = 0.0

    def update(self, dt, lamp_on):
        target = 0.0 if self.hidden else 1.0
        self.alpha = gfx.approach(self.alpha, target, 1.1 if lamp_on else 4.0, dt)

    def draw(self, surface, ox, oy):
        if self.alpha < 0.03:
            return
        x, z = self.PATH[self.idx]
        sx, sy = P(x, FLOOR, z)
        h = int(1.78 * F / z)
        if h < 8:
            return
        spr = self._cache.get(self.idx)
        if spr is None:
            spr = self._cache[self.idx] = pygame.transform.smoothscale(self.sprite, (int(h * 0.36), h))
        spr.set_alpha(int(215 * self.alpha))
        surface.blit(spr, (sx - MX + ox - spr.get_width() / 2, sy - MY + oy - h))


class AtmosphereBackdrop:
    def __init__(self, game):
        self.audio, self.postfx = game.audio, game.postfx
        self.rng = random.Random(1313)
        self.quality = 0
        self.t = 0.0
        self.scene = self._build_scene()
        self.fog = [self._fog_layer(10, 4, (95, 118, 118), 0.62, 16.0),
                    self._fog_layer(7, 3, (80, 80, 105), 0.55, -9.0)]
        self.light = FlickerLight(self.rng)
        self.watcher = Watcher(self.rng)
        self._dark_base = gfx.vignette((W, H), 150, 240, center=(0.58, 0.5), power=1.5)
        self._lantern = gfx.alpha_levels(gfx.radial_gradient(270, (255, 255, 255), 200, 1.1), 8)[-1]
        self._lamp_holes = gfx.alpha_levels(gfx.radial_gradient(330, (255, 255, 255), 130, 1.2), 12)
        self._door_hole = gfx.radial_gradient(170, (255, 255, 255), 95, 1.2)
        door = gfx.glow_sprite(190, (125, 165, 148), 1.8)
        self._door_glow = gfx.brightness_levels(door, 8)
        lamp = gfx.glow_sprite(250, (150, 170, 150), 2.2)
        self._lamp_glow = gfx.brightness_levels(lamp, 12)
        pool = pygame.transform.smoothscale(gfx.glow_sprite(250, (110, 130, 112), 2.0), (560, 170))
        self._lamp_pool = gfx.brightness_levels(pool, 12)
        self._dust_sprites = [gfx.brightness_levels(gfx.glow_sprite(r, (230, 225, 210), 2.0), 6) for r in (2, 3, 5)]
        r = self.rng
        self.dust = [[r.uniform(0, W), r.uniform(0, H), r.uniform(-7, 7), r.uniform(-8, -1),
                      r.choice((0, 0, 1, 1, 2)), r.uniform(0, 6.28), r.uniform(0.4, 1.4)] for _ in range(70)]
        self.mouse = [W * 0.6, H * 0.5]
        self.offset = [0.0, 0.0]
        self._frames = 0

    @property
    def light_level(self):
        return self.light.level

    # ------------------------------------------------------------------ scene painting
    def _build_scene(self):
        menu_art = ASSETS_DIR / "images" / "main_menu.jpg"
        if menu_art.is_file():
            try:
                loaded = pygame.image.load(str(menu_art)).convert()
                return pygame.transform.smoothscale(loaded, (SW, SH))
            except pygame.error:
                pass

        rng = random.Random(99)
        s = pygame.Surface((SW, SH))
        s.fill((6, 8, 8))
        zs = [Z_NEAR * (Z_FAR / Z_NEAR) ** (i / SLICES) for i in range(SLICES + 1)]

        def shade(base, z):
            k = max(0.22, math.exp(-z / 17.0))
            far = min(1.0, z / Z_FAR) ** 1.6 * 0.55
            return tuple(int(c * k * (1 - far) + f * far) for c, f in zip(base, (10, 16, 15)))

        def poly(col, pts):
            pygame.draw.polygon(s, col, pts)

        for i in range(SLICES):
            za, zb = zs[i], zs[i + 1]
            zm = (za + zb) / 2
            poly(shade((52, 48, 42), zm), [P(-CW, FLOOR, za), P(CW, FLOOR, za), P(CW, FLOOR, zb), P(-CW, FLOOR, zb)])
            poly(shade((60, 62, 58), zm), [P(-CW, -CEIL, za), P(CW, -CEIL, za), P(CW, -CEIL, zb), P(-CW, -CEIL, zb)])
            for side, dim in ((-1, 1.0), (1, 0.82)):
                x = side * CW
                up = shade(tuple(int(c * dim) for c in (70, 76, 70)), zm)
                lo = shade(tuple(int(c * dim) for c in (48, 66, 60)), zm)
                poly(up, [P(x, -CEIL, za), P(x, MID, za), P(x, MID, zb), P(x, -CEIL, zb)])
                poly(lo, [P(x, MID, za), P(x, FLOOR, za), P(x, FLOOR, zb), P(x, MID, zb)])

        # seams, tiles, dado trim
        for side in (-1, 1):
            x = side * CW
            pygame.draw.line(s, (26, 32, 30), P(x, MID, Z_NEAR), P(x, MID, Z_FAR), 3)
            z = 1.5
            while z < Z_FAR:
                pygame.draw.line(s, shade((24, 28, 26), z), P(x, -CEIL, z), P(x, FLOOR, z), 2)
                z += 2.5
        z = 0.9
        while z < Z_FAR:
            pygame.draw.line(s, shade((30, 28, 25), z), P(-CW, FLOOR, z), P(CW, FLOOR, z), 1)
            z += 0.9
        for fx in (-1.1, -0.55, 0.0, 0.55, 1.1):
            pygame.draw.line(s, (24, 22, 20), P(fx, FLOOR, Z_NEAR), P(fx, FLOOR, Z_FAR), 1)

        # far end: a pale doorway with something beyond
        poly((10, 14, 13), [P(-CW, -CEIL, Z_FAR), P(CW, -CEIL, Z_FAR), P(CW, FLOOR, Z_FAR), P(-CW, FLOOR, Z_FAR)])
        poly((150, 185, 165), [P(-0.55, -0.95, Z_FAR), P(0.55, -0.95, Z_FAR), P(0.55, FLOOR, Z_FAR), P(-0.55, FLOOR, Z_FAR)])

        # doors
        doors = [(-1, 4.0, 5.2, "ajar"), (1, 6.5, 7.7, "closed"), (-1, 10.5, 11.7, "face"),
                 (1, 13.8, 15.0, "open"), (-1, 17.5, 18.7, "ajar"), (1, 21.0, 22.2, "closed"),
                 (-1, 25.0, 26.2, "closed")]
        for side, za, zb, state in doors:
            x, zm = side * CW, (za + zb) / 2
            top = -0.95

            def quad(pad, col, y0=top, y1=FLOOR, a=za, b=zb):
                poly(col, [P(x, y0 - pad, a - pad * .6), P(x, y1, a - pad * .6), P(x, y1, b + pad * .6), P(x, y0 - pad, b + pad * .6)])

            quad(0.08, shade((96, 102, 94), zm))
            if state in ("closed", "face"):
                quad(0, shade((42, 52, 48), zm))
                quad(0, shade((3, 6, 7), zm), -0.8, -0.3, za + 0.3, zb - 0.3)
                if state == "face":   # something pale behind the glass; only the flashlight finds it
                    xa, xb = P(x, 0, zb - 0.3)[0], P(x, 0, za + 0.3)[0]
                    cx, cy = (xa + xb) / 2, P(x, -0.55, zm)[1]
                    layer = pygame.Surface((SW, SH), pygame.SRCALPHA)
                    w = abs(xb - xa) * 0.42
                    pygame.draw.ellipse(layer, (110, 125, 118, 70), (cx - w, cy - w * 1.5, w * 2, w * 3))
                    pygame.draw.ellipse(layer, (0, 0, 0, 160), (cx - w * .6, cy - w * .7, w * .4, w * .3))
                    pygame.draw.ellipse(layer, (0, 0, 0, 160), (cx + w * .2, cy - w * .7, w * .4, w * .3))
                    s.blit(layer, (0, 0))
            else:
                quad(0, (2, 3, 3))
                if state == "ajar":
                    quad(0, shade((38, 46, 42), zm), top, FLOOR, za, za + 0.22)
        # ceiling fixtures (index 1 is the animated lamp; 3 hums half-dead)
        for k, zc in enumerate((3.0, LAMP_Z - 0.45, 13.5, 18.5, 23.5, 28.5)):
            col = (170, 185, 170) if k == 1 else (90, 100, 90) if k == 3 else (24, 26, 24)
            poly(shade(col, zc), [P(-0.28, -CEIL, zc), P(0.28, -CEIL, zc), P(0.28, -CEIL, zc + 0.9), P(-0.28, -CEIL, zc + 0.9)])
        # floor debris + a dark stain
        for _ in range(16):
            x, z = rng.uniform(-1.4, 1.4), rng.uniform(2.0, 22.0)
            a, b = rng.uniform(0.15, 0.3), rng.uniform(0.2, 0.35)
            poly(shade((92, 90, 80), z), [P(x, FLOOR, z), P(x + a, FLOOR, z + 0.05), P(x + a * 1.1, FLOOR, z + b), P(x - 0.03, FLOOR, z + b * .9)])
        pts = [P(0.3 + 0.55 * math.cos(a / 10 * math.pi * 2), FLOOR, 12.0 + 0.9 * math.sin(a / 10 * math.pi * 2)) for a in range(20)]
        poly((30, 8, 8), pts)

        # wheelchair facing the wall (screen-space, profile view)
        wx, wy = P(-CW + 0.8, FLOOR, 9.6)
        u, dark = F / 9.6, (9, 11, 11)
        pygame.draw.circle(s, dark, (wx, wy - 0.36 * u), int(0.36 * u), max(2, int(u * 0.045)))
        pygame.draw.line(s, dark, (wx - 0.5 * u, wy - 0.6 * u), (wx + 0.35 * u, wy - 0.6 * u), 5)
        pygame.draw.line(s, dark, (wx - 0.5 * u, wy - 0.6 * u), (wx - 0.55 * u, wy - 1.1 * u), 5)
        pygame.draw.line(s, dark, (wx - 0.55 * u, wy - 1.1 * u), (wx - 0.72 * u, wy - 1.1 * u), 4)
        pygame.draw.line(s, dark, (wx + 0.35 * u, wy - 0.6 * u), (wx + 0.5 * u, wy - 0.15 * u), 4)
        pygame.draw.circle(s, dark, (wx + 0.46 * u, wy - 0.08 * u), int(0.08 * u))

        # drips, smeared handprint
        layer = pygame.Surface((SW, SH), pygame.SRCALPHA)
        for k in range(9):
            a = P(CW, -CEIL, 11.0 + k * 0.045)
            pygame.draw.line(layer, (55, 10, 10, rng.randint(50, 110)), a, (a[0], a[1] + rng.randint(40, 150)), rng.choice((1, 2, 3)))
        hx, hy = P(-CW, -0.15, 15.6)
        hw = abs(P(-CW, 0, 15.2)[0] - P(-CW, 0, 16.0)[0]) * 0.5
        pygame.draw.ellipse(layer, (70, 12, 12, 85), (hx - hw, hy, hw * 2, hw * 2.4))
        for k in range(4):
            fx = hx - hw * 0.9 + k * hw * 0.62
            pygame.draw.line(layer, (70, 12, 12, 85), (fx, hy), (fx + rng.randint(-2, 2), hy - hw * 1.6), max(2, int(hw * .28)))
        pygame.draw.line(layer, (70, 12, 12, 70), (hx, hy + hw * 2), (hx + hw * .5, hy + hw * 5), max(2, int(hw * .4)))
        s.blit(layer, (0, 0))

        # grime: soft mould blotches + speckle
        small = pygame.Surface((84, 48), pygame.SRCALPHA)
        for _ in range(55):
            pygame.draw.circle(small, (0, 0, 0, rng.randint(14, 42)), (rng.randrange(84), rng.randrange(48)), rng.randint(2, 7))
        s.blit(pygame.transform.smoothscale(small, (SW, SH)), (0, 0))
        spec = pygame.Surface((SW, SH), pygame.SRCALPHA)
        for _ in range(9000):
            x, y = rng.randrange(SW), rng.randrange(SH)
            col = (0, 0, 0, rng.randint(25, 80)) if rng.random() < 0.7 else (210, 220, 210, rng.randint(8, 24))
            pygame.draw.rect(spec, col, (x, y, rng.randint(1, 3), rng.randint(1, 2)))
        s.blit(spec, (0, 0))
        s.fill((215, 245, 232), special_flags=pygame.BLEND_RGB_MULT)   # cold green-teal grade
        return s.convert()

    def _fog_layer(self, cx, cy, tint, strength, speed):
        rng = random.Random(int(abs(speed) * 7))
        grid = [[rng.random() ** 1.5 for _ in range(cy)] for _ in range(cx - 1)]
        small = pygame.Surface((cx, cy), 0, 32)
        for x in range(cx):
            for y in range(cy):
                wy = 0.3 + 0.7 * gfx.smoothstep(y / max(1, cy - 1))   # thicker near the floor
                v = grid[x % (cx - 1)][y] * strength * wy
                small.set_at((x, y), tuple(int(c * v) for c in tint))
        return {"tex": pygame.transform.smoothscale(small, (1600, H)).convert(), "speed": speed, "off": 0.0}

    # ------------------------------------------------------------------ simulation
    def update(self, dt, mouse):
        self.t += dt
        self.mouse[0] = gfx.approach(self.mouse[0], mouse[0], 9, dt)
        self.mouse[1] = gfx.approach(self.mouse[1], mouse[1], 9, dt)
        tx = -(mouse[0] - W / 2) / W * 22 + 4 * math.sin(self.t * 0.37)
        ty = -(mouse[1] - H / 2) / H * 12 + 2.5 * math.sin(self.t * 0.53 + 1)
        self.offset[0] = gfx.approach(self.offset[0], tx, 3, dt)
        self.offset[1] = gfx.approach(self.offset[1], ty, 3, dt)

        self.light.update(dt)
        if self.light.burst_started:
            self.audio.play("buzz", 0.45, pan=0.25)
        if self.light.went_dark:
            self.watcher.relocate()
            if self.watcher.rng.random() < 0.45:   # sometimes you *hear* it
                self.audio.play("whisper", 0.35, pan=random_pan(self.watcher.rng))
        self.watcher.update(dt, self.light.level > 0.5)

        for f in self.fog:
            f["off"] = (f["off"] + f["speed"] * dt) % 1600
        for d in self.dust:
            d[0] = (d[0] + d[2] * dt + math.sin(self.t * 0.6 + d[5]) * 4 * dt) % W
            d[1] = (d[1] + d[3] * dt) % H

    # ------------------------------------------------------------------ drawing
    def draw(self, surface):
        ox, oy = self.offset
        self._frames += 1
        surface.blit(self.scene, (-MX + ox, -MY + oy))

        for f in self.fog[: (2 if self.quality == 0 else 1 if self.quality == 1 else 0)]:
            x = -int(f["off"])
            surface.blit(f["tex"], (x, 0), special_flags=pygame.BLEND_RGB_ADD)
            if x + 1600 < W:
                surface.blit(f["tex"], (x + 1600, 0), special_flags=pygame.BLEND_RGB_ADD)

        n_levels = 6
        for d in self.dust[: 70 if self.quality < 2 else 25]:
            tw = 0.5 + 0.5 * math.sin(self.t * d[6] + d[5])
            lvl = int(tw * (n_levels - 1))
            spr = self._dust_sprites[d[4]][lvl]
            surface.blit(spr, (d[0] - spr.get_width() / 2, d[1] - spr.get_height() / 2), special_flags=pygame.BLEND_RGB_ADD)

        # darkness with holes: mouse flashlight + the corridor lamp + a faint far-door halo
        dark = self._dark_base.copy()
        pulse = 1 + 0.03 * math.sin(self.t * 2.3)
        lr = int(270 * pulse)
        lan = self._lantern if lr == 270 else pygame.transform.smoothscale(self._lantern, (lr * 2, lr * 2))
        dark.blit(lan, (self.mouse[0] - lr, self.mouse[1] - lr), special_flags=pygame.BLEND_RGBA_SUB)
        lamp = self.light.level
        lamp_pos = self._to_screen(P(0, -0.2, LAMP_Z))
        lvl = int(gfx.clamp(lamp) * (len(self._lamp_holes) - 1))
        if lvl:
            hole = self._lamp_holes[lvl]
            dark.blit(hole, (lamp_pos[0] - 330, lamp_pos[1] - 330), special_flags=pygame.BLEND_RGBA_SUB)
        far = self._to_screen(P(0, 0.2, Z_FAR))
        dark.blit(self._door_hole, (far[0] - 170, far[1] - 170), special_flags=pygame.BLEND_RGBA_SUB)
        surface.blit(dark, (0, 0))

        # additive glows (unaffected by the darkness mask)
        flick = 0.85 + 0.15 * math.sin(self.t * 5.0)
        g = self._door_glow[int(gfx.clamp(0.55 + 0.45 * lamp ** 0.3) * flick * 7)]
        surface.blit(g, (far[0] - 190, far[1] - 190), special_flags=pygame.BLEND_RGB_ADD)
        self.watcher.draw(surface, ox, oy)
        li = int(gfx.clamp(lamp) * 11)
        if li:
            ceil_pos = self._to_screen(P(0, -CEIL, LAMP_Z))
            floor_pos = self._to_screen(P(0, FLOOR, LAMP_Z))
            surface.blit(self._lamp_glow[li], (ceil_pos[0] - 250, ceil_pos[1] - 250), special_flags=pygame.BLEND_RGB_ADD)
            surface.blit(self._lamp_pool[li], (floor_pos[0] - 280, floor_pos[1] - 85), special_flags=pygame.BLEND_RGB_ADD)

    def _to_screen(self, p):
        return p[0] - MX + self.offset[0], p[1] - MY + self.offset[1]


def random_pan(rng):
    return rng.uniform(-0.9, 0.9)
