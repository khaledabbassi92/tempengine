"""Top-level application: window, main loop, global services and per-frame orchestration."""
import time

import pygame

from engine.config import (ASSETS_DIR, DATA_DIR, SAVES_DIR, INTERNAL_W as W, INTERNAL_H as H,
                           FPS, GAME_TITLE)
from engine.settings_manager import SettingsManager
from engine.renderer import Display, PostFX
from engine.audio_manager import AudioManager
from engine.save_manager import SaveManager
from engine.transition_manager import TransitionManager
from engine.scene_manager import SceneManager
from engine import gfx
from ui.fonts import FontLibrary


class Game:
    def __init__(self):
        pygame.mixer.pre_init(22050, -16, 2, 512)
        pygame.init()
        pygame.display.set_caption(GAME_TITLE.title())
        self.settings = SettingsManager(DATA_DIR / "settings.json")
        self.display = Display(self.settings)
        self.fonts = FontLibrary(ASSETS_DIR / "fonts")
        self.audio = AudioManager(self.settings)
        self.saves = SaveManager(SAVES_DIR)
        self.transitions = TransitionManager((W, H))
        self.postfx = PostFX((W, H))
        self.postfx.on_glitch = lambda: self.audio.play("static", 0.3)
        self.scenes = SceneManager(self)
        self.backdrop = None
        self.clock = pygame.time.Clock()
        self.running = True
        self._frame_times = []

    # ------------------------------------------------------------------ helpers
    def to_internal(self, pos):
        return self.display.to_internal(pos)

    @property
    def mouse(self):
        return self.display.to_internal(pygame.mouse.get_pos())

    def toggle_fullscreen(self):
        self.settings["fullscreen"] = not self.settings["fullscreen"]
        self.display.apply()

    def begin_quit(self):
        self.audio.fade_out_all(1200)
        self.transitions.start(lambda: setattr(self, "running", False), out=1.2, inn=0.01, hold=0.0)

    # ------------------------------------------------------------------ boot
    def _boot_frame(self, label, progress):
        c = self.display.canvas
        c.fill((0, 0, 0))
        f = self.fonts.get("title", 44, bold=True)
        s = gfx.render_spaced(f, "HOLLOW WARD", (70, 66, 62), 10)
        c.blit(s, (W // 2 - s.get_width() // 2, H // 2 - 50))
        pygame.draw.line(c, (40, 12, 12), (W // 2 - 160, H // 2 + 20), (W // 2 + 160, H // 2 + 20), 1)
        pygame.draw.line(c, (140, 24, 24), (W // 2 - 160, H // 2 + 20), (W // 2 - 160 + int(320 * progress), H // 2 + 20), 1)
        t = gfx.render_spaced(self.fonts.get("mono", 14), label.upper(), (84, 80, 76), 3)
        c.blit(t, (W // 2 - t.get_width() // 2, H // 2 + 36))
        self.display.present()
        for e in pygame.event.get():
            if e.type == pygame.QUIT:
                raise SystemExit

    def boot(self):
        first_run = not (ASSETS_DIR / "audio" / "_generated").exists()
        for name, i, n in self.audio.preload():
            label = ("synthesising the silence" if first_run else "listening") + (f" - {name}" if name else "")
            self._boot_frame(label, 0.7 * i / n)
        self._boot_frame("building the ward", 0.75)
        from ui.menu_background import AtmosphereBackdrop
        self.backdrop = AtmosphereBackdrop(self)
        self._boot_frame("waking something up", 1.0)
        from ui.main_menu import MainMenu
        self.scenes.set_initial(MainMenu(self))
        self.transitions.fade_in_from_black(2.4)

    # ------------------------------------------------------------------ frame
    def handle_event(self, e):
        if e.type == pygame.QUIT:
            self.running = False
        elif e.type in (pygame.VIDEORESIZE, getattr(pygame, "WINDOWSIZECHANGED", -1)):
            self.display.update_viewport()
        elif e.type == pygame.KEYDOWN and e.key == pygame.K_F11:
            self.toggle_fullscreen()
        elif not self.transitions.blocking:
            self.scenes.handle_event(e)

    def tick(self, dt):
        """Update + draw one frame (separate from run() so it can be driven headless)."""
        scene = self.scenes.current
        self.audio.update(dt)
        self.transitions.update(dt)
        self.scenes.update(dt)
        c = self.display.canvas
        if scene and scene.uses_backdrop:
            self.backdrop.update(dt, self.mouse)
            self.postfx.light = self.backdrop.light_level
            self.backdrop.draw(c)
        else:
            self.postfx.light = 1.0
            c.fill((0, 0, 0))
        self.scenes.draw(c)
        self.postfx.update(dt)
        self.postfx.apply(c)
        self.transitions.draw(c)
        self.display.present()

    def _adapt_quality(self, frame_dt):
        """Drop expensive effects if the machine can't hold ~45 fps."""
        self._frame_times.append(frame_dt)
        if len(self._frame_times) >= 150:
            avg = sum(self._frame_times) / len(self._frame_times)
            self._frame_times.clear()
            q = self.postfx.quality
            if avg > 0.024 and q < 2:
                q += 1
            self.postfx.quality = q
            if self.backdrop:
                self.backdrop.quality = q

    def run(self):
        self.boot()
        while self.running:
            dt = min(self.clock.tick(FPS) / 1000.0, 0.05)
            for e in pygame.event.get():
                self.handle_event(e)
            self.tick(dt)
            self._adapt_quality(dt)

    def shutdown(self):
        self.settings.save()
        pygame.quit()
