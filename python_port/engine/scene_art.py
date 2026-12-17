"""Data-driven procedural horror scene art, cursor flashlight, particles, and animated entities."""

import math
import random
import pygame
from engine.config import ASSETS_DIR, INTERNAL_W as W, INTERNAL_H as H
from engine import gfx


class SceneArtEngine:
    def __init__(self):
        self.time = 0.0
        self.mouse = [W * 0.5, H * 0.45]
        self.smooth_mouse = [W * 0.5, H * 0.45]
        self.cam = [0.0, 0.0]
        self.shake = 0.0
        self.blink_timer = 4.0
        self.is_blinking = False
        self.blink_dur = 0.0

        self.cache = {}
        self.secrets = {}
        self.particles = []
        self.particle_mode = "dust"
        self.secret_alpha = 0.0

        self._dark_base = gfx.vignette((W, H), 80, 238, center=(0.5, 0.48), power=1.55)
        self._flashlight = gfx.radial_gradient(250, (255, 255, 255), 220, 1.35)
        self._red_glow = gfx.glow_sprite(260, (190, 25, 22), 1.8)
        self._amber_glow = gfx.glow_sprite(220, (215, 155, 75), 1.8)
        self._teal_glow = gfx.glow_sprite(220, (110, 165, 150), 1.8)

    def add_shake(self, amount):
        self.shake = max(self.shake, amount)

    def set_pointer(self, x, y):
        self.mouse[0] = gfx.clamp(x, 0, W)
        self.mouse[1] = gfx.clamp(y, 0, H)

    def _resolve_env(self, scene_id, scene):
        pres = scene.get("presentation") or {}
        if pres.get("environment"):
            return pres["environment"]
        bg = scene.get("background", "")
        if bg:
            return bg.rsplit(".", 1)[0].lower()
        return scene_id.lower()

    def reset_for_scene(self, scene_id, scene, story_id):
        pres = scene.get("presentation") or {}
        env = self._resolve_env(scene_id, scene)
        mode = pres.get("particles")
        if not mode:
            if "courtyard" in env or "gate" in env:
                mode = "upward_rain"
            elif any(k in env for k in ("chapel", "crypt", "door")):
                mode = "embers"
            elif "woods" in env or "tunnel" in env:
                mode = "spores"
            elif "ending" in env:
                mode = "ash"
            else:
                mode = "dust"
        self.particle_mode = mode
        self._init_particles(mode)
        self.secret_alpha = 0.0
        self.blink_timer = random.uniform(3.0, 6.5)

        key = f"{story_id}:{env}"
        if key not in self.cache:
            path = ASSETS_DIR / "stories" / story_id / scene.get("background", "")
            try:
                if scene.get("background") and path.is_file():
                    self.cache[key] = pygame.transform.smoothscale(pygame.image.load(str(path)).convert(), (W + 128, H + 128))
                    self.secrets[key] = None
                else:
                    raise OSError("use procedural art")
            except (pygame.error, OSError):
                base, sec = self._build_environment(env, pres)
                self.cache[key] = base
                self.secrets[key] = sec

    def _init_particles(self, mode):
        self.particles = []
        if mode == "none":
            return
        count = 110 if mode == "upward_rain" else 55
        for _ in range(count):
            vx = random.uniform(-18, -8) if mode == "upward_rain" else random.uniform(-8, 8)
            vy = (
                -random.uniform(320, 580) if mode == "upward_rain"
                else -random.uniform(14, 40) if mode == "embers"
                else random.uniform(8, 22) if mode == "ash"
                else random.uniform(-6, 6)
            )
            self.particles.append([random.uniform(0, W), random.uniform(0, H), vx, vy, random.uniform(1.0, 3.0), random.uniform(0, 6.28)])

    def _build_environment(self, env, pres):
        sw, sh = W + 128, H + 128
        surf = pygame.Surface((sw, sh))
        sec = pygame.Surface((sw, sh), pygame.SRCALPHA)
        rng = random.Random(sum(map(ord, env)) + 99)

        surf.fill((7, 10, 11))
        # Perspective room frame
        vpx, vpy = int(sw * 0.54), int(sh * 0.45)
        bw, bh = 320, 210
        x0, y0, x1, y1 = vpx - bw // 2, vpy - bh // 2, vpx + bw // 2, vpy + bh // 2
        if "courtyard" in env or "woods" in env or "roof" in env:
            pygame.draw.rect(surf, (6, 10, 13), (0, 0, sw, int(sh * 0.65)))
            pygame.draw.rect(surf, (10, 12, 14), (0, int(sh * 0.65), sw, sh))
            for i in range(20):
                tx = int((i / 19) * sw)
                th = rng.randint(150, 280)
                pygame.draw.polygon(surf, (4, 6, 7), [(tx - 16, int(sh * 0.65)), (tx + rng.randint(-15, 15), int(sh * 0.65) - th), (tx + 18, int(sh * 0.65))])
            pygame.draw.circle(sec, (205, 35, 35, 210), (int(sw * 0.76), int(sh * 0.46)), 3)
            pygame.draw.circle(sec, (205, 35, 35, 210), (int(sw * 0.76) + 14, int(sh * 0.46)), 3)
        else:
            pygame.draw.polygon(surf, (18, 25, 24), [(0, 0), (x0, y0), (x0, y1), (0, sh)])
            pygame.draw.polygon(surf, (16, 22, 21), [(sw, 0), (x1, y0), (x1, y1), (sw, sh)])
            pygame.draw.polygon(surf, (15, 14, 13), [(0, sh), (sw, sh), (x1, y1), (x0, y1)])
            pygame.draw.rect(surf, (12, 17, 17), (x0, y0, bw, bh))
            pygame.draw.rect(surf, (34, 46, 44), (x0, y0, bw, bh), 2)
            for p in ((0, 0, x0, y0), (sw, 0, x1, y0), (0, sh, x0, y1), (sw, sh, x1, y1)):
                pygame.draw.line(surf, (34, 46, 44), p[:2], p[2:], 2)
            # Far doorway / mirror / stone door feature
            pygame.draw.rect(surf, (22, 28, 27), (vpx - 75, vpy - 70, 150, 175))
            pygame.draw.ellipse(sec, (185, 200, 195, 110), (vpx - 22, vpy - 28, 44, 60))
            pygame.draw.circle(sec, (190, 28, 28, 220), (vpx - 9, vpy - 6), 3)
            pygame.draw.circle(sec, (190, 28, 28, 220), (vpx + 9, vpy - 6), 3)

        for _ in range(180):
            gx, gy = rng.randrange(sw), rng.randrange(sh)
            pygame.draw.rect(surf, (0, 0, 0), (gx, gy, rng.randint(1, 4), rng.randint(1, 3)))
        return surf, sec

    def update(self, dt, threat, scene):
        self.time += dt
        self.smooth_mouse[0] = gfx.approach(self.smooth_mouse[0], self.mouse[0], 8, dt)
        self.smooth_mouse[1] = gfx.approach(self.smooth_mouse[1], self.mouse[1], 8, dt)

        pres = scene.get("presentation") or {}
        cam = pres.get("camera") or {}
        drift = cam.get("drift", 1.0)
        tx = -(self.smooth_mouse[0] - W / 2) / W * 32 * drift + math.sin(self.time * 0.42) * 6 * drift
        ty = -(self.smooth_mouse[1] - H / 2) / H * 18 * drift + math.cos(self.time * 0.57) * 4 * drift
        self.cam[0] = gfx.approach(self.cam[0], tx, 4, dt)
        self.cam[1] = gfx.approach(self.cam[1], ty, 4, dt)

        base_shake = cam.get("shake", 0.0) + (max(0, threat - 3) * 0.9)
        self.shake = max(base_shake, self.shake - dt * 6.0)

        self.blink_timer -= dt
        if self.blink_timer <= 0 and not self.is_blinking:
            self.is_blinking = True
            self.blink_dur = 0.14
            self.blink_timer = random.uniform(3.5, 8.0)
        if self.is_blinking:
            self.blink_dur -= dt
            if self.blink_dur <= 0:
                self.is_blinking = False

        for pt in self.particles:
            pt[0] = (pt[0] + (pt[2] + math.sin(self.time + pt[5]) * 7) * dt) % W
            pt[1] = (pt[1] + pt[3] * dt) % H

        dist = math.hypot(self.smooth_mouse[0] - W * 0.5, self.smooth_mouse[1] - H * 0.42)
        if pres.get("hiddenDetail") and dist < 220:
            self.secret_alpha = gfx.approach(self.secret_alpha, 1.0, 5.0, dt)
        else:
            self.secret_alpha = gfx.approach(self.secret_alpha, 0.0, 3.0, dt)

    def draw(self, surface, scene, story_id, threat, apparition_alpha, small_font):
        pres = scene.get("presentation") or {}
        env = self._resolve_env(scene.get("_id", "scene"), scene)
        key = f"{story_id}:{env}"
        base = self.cache.get(key)
        sec = self.secrets.get(key)

        sx = (random.uniform(-1, 1) * self.shake) if self.shake > 0.05 else 0.0
        sy = (random.uniform(-1, 1) * self.shake) if self.shake > 0.05 else 0.0
        ox, oy = int(-64 + self.cam[0] + sx), int(-64 + self.cam[1] + sy)

        surface.fill((3, 4, 5))
        if base:
            surface.blit(base, (ox, oy))
        if sec:
            surface.blit(sec, (ox, oy))

        # Character / Apparition silhouette
        char_fx = pres.get("characterFx")
        if scene.get("character") or char_fx or apparition_alpha > 0.02:
            alpha = 230 if (scene.get("character") or char_fx) else int(180 * min(1.0, apparition_alpha * 1.4))
            ghost = pygame.Surface((W, H), pygame.SRCALPHA)
            cx = int((W * 0.72 if (scene.get("character") or char_fx) else (W * 0.8 if int(self.time * 1.5) % 2 == 0 else W * 0.2)) + math.sin(self.time * 1.3) * 4)
            pygame.draw.ellipse(ghost, (4, 5, 7, alpha), (cx - 28, 130, 56, 80))
            pygame.draw.polygon(ghost, (3, 4, 5, alpha), [(cx - 42, 210), (cx + 42, 210), (cx + 68, 560), (cx - 68, 560)])
            if threat >= 2 or scene.get("character"):
                pygame.draw.circle(ghost, (185, 22, 22, alpha), (cx - 10, 165), 3)
                pygame.draw.circle(ghost, (185, 22, 22, alpha), (cx + 10, 165), 3)
            surface.blit(ghost, (0, 0))

        # Particles
        if self.particle_mode != "none":
            for pt in self.particles:
                if self.particle_mode == "upward_rain":
                    pygame.draw.line(surface, (150, 175, 185), (int(pt[0]), int(pt[1])), (int(pt[0] + 1), int(pt[1] + 16)), 1)
                elif self.particle_mode == "embers":
                    pygame.draw.circle(surface, (215, 70, 38), (int(pt[0]), int(pt[1])), max(1, int(pt[4])))
                else:
                    pygame.draw.circle(surface, (190, 195, 185), (int(pt[0]), int(pt[1])), max(1, int(pt[4] * 0.8)))

        # Darkness + cursor flashlight cutout
        dark = self._dark_base.copy()
        radius = (pres.get("lighting") or {}).get("flashlightRadius", 250)
        dark.blit(self._flashlight, (int(self.smooth_mouse[0] - radius), int(self.smooth_mouse[1] - radius)), special_flags=pygame.BLEND_RGBA_SUB)
        surface.blit(dark, (0, 0))

        # Lighting accents
        lmode = (pres.get("lighting") or {}).get("mode", "flicker_lamp")
        if lmode == "emergency_strobe" and math.sin(self.time * 4.0) > 0.2:
            surface.blit(self._red_glow, (W // 2 - 260, H // 3 - 260), special_flags=pygame.BLEND_RGB_ADD)
        elif lmode == "candlelight":
            surface.blit(self._amber_glow, (W // 2 - 220, H // 2 - 220), special_flags=pygame.BLEND_RGB_ADD)
        elif lmode in ("uv_scan", "flicker_lamp"):
            surface.blit(self._teal_glow, (W // 2 - 220, H // 3 - 220), special_flags=pygame.BLEND_RGB_ADD)

        if pres.get("hiddenDetail") and self.secret_alpha > 0.1:
            lbl = small_font.render(pres["hiddenDetail"], True, (200, 185, 170))
            lbl.set_alpha(int(210 * self.secret_alpha))
            surface.blit(lbl, (int(self.smooth_mouse[0] - lbl.get_width() // 2), int(gfx.clamp(self.smooth_mouse[1] - 38, 88, H - 120))))
