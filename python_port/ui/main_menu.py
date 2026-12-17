"""Main menu scene: title card, five buttons, mouse + keyboard navigation."""
import random

import pygame

from engine import gfx
from engine.config import GAME_TITLE, GAME_TAGLINE, BUILD_LABEL, INTERNAL_H as H
from engine.scene_manager import Scene
from ui.title_card import TitleCard
from ui.widgets import MenuButton


class MainMenu(Scene):
    uses_backdrop = True

    def __init__(self, game):
        super().__init__(game)
        fonts = game.fonts
        self.title = TitleCard(fonts, GAME_TITLE, GAME_TAGLINE, (92, 92))
        font = fonts.get("ui", 34)
        entries = [("NEW GAME", self._new_game, True),
                   ("CONTINUE", self._continue, game.saves.has_save()),
                   ("SETTINGS", self._settings, True),
                   ("CREDITS", self._credits, True),
                   ("EXIT", self._quit, True)]
        self.buttons = [MenuButton(label, 100, 312 + i * 62, font, action, enabled)
                        for i, (label, action, enabled) in enumerate(entries)]
        self.selected = 0
        self.time = 0.0
        self.shade = gfx.horizontal_gradient((980, 720), (0, 0, 0), 210, 0)
        self.small = fonts.get("mono", 14)

    def on_enter(self):
        self.time = 0.0
        self.game.audio.start_menu_ambience()

    # ---------------------------------------------------------------- actions
    def _new_game(self):
        from ui.story_scene import StoryScene
        self.game.audio.fade_out_all(900)
        self.game.scenes.change(lambda: StoryScene(self.game), out=1.0, inn=1.2, glitch=True)

    def _continue(self):
        from ui.story_scene import StoryScene
        self.game.audio.fade_out_all(900)
        self.game.scenes.change(lambda: StoryScene(self.game, loaded=True), out=1.0, inn=1.2)

    def _settings(self):
        from ui.settings_menu import SettingsMenu
        self.game.scenes.change(lambda: SettingsMenu(self.game))

    def _credits(self):
        from ui.credits_menu import CreditsMenu
        self.game.scenes.change(lambda: CreditsMenu(self.game))

    def _quit(self):
        self.game.begin_quit()

    # ---------------------------------------------------------------- input
    def _select(self, i):
        if i != self.selected:
            self.selected = i
            self.game.audio.play("hover", 0.8)

    def _activate(self, i):
        b = self.buttons[i]
        if not b.enabled:
            self.game.audio.play("deny", 0.8)
            return
        b.flash = 1.0
        self.title.poke()
        self.game.audio.play("click")
        b.action()

    def handle_event(self, e):
        if e.type == pygame.MOUSEMOTION:
            pos = self.game.to_internal(e.pos)
            for i, b in enumerate(self.buttons):
                if b.rect.collidepoint(pos):
                    self._select(i)
        elif e.type == pygame.MOUSEBUTTONDOWN and e.button == 1:
            pos = self.game.to_internal(e.pos)
            for i, b in enumerate(self.buttons):
                if b.rect.collidepoint(pos):
                    self._select(i)
                    self._activate(i)
        elif e.type == pygame.KEYDOWN:
            if e.key in (pygame.K_DOWN, pygame.K_s):
                self._select((self.selected + 1) % len(self.buttons))
            elif e.key in (pygame.K_UP, pygame.K_w):
                self._select((self.selected - 1) % len(self.buttons))
            elif e.key in (pygame.K_RETURN, pygame.K_SPACE, pygame.K_KP_ENTER):
                self._activate(self.selected)

    def update(self, dt):
        self.time += dt
        self.title.update(dt)
        for i, b in enumerate(self.buttons):
            b.update(dt, i == self.selected)

    def draw(self, surface):
        surface.blit(self.shade, (0, 0))
        self.title.draw(surface, gfx.clamp((self.time - 0.4) / 1.6))
        for i, b in enumerate(self.buttons):
            b.draw(surface, gfx.clamp((self.time - 1.0 - i * 0.14) / 0.6))
        foot = gfx.clamp((self.time - 2.5) / 1.5)
        for text, pos in ((BUILD_LABEL, (100, H - 34)),):
            s = gfx.render_spaced(self.small, text, (84, 80, 76), 2)
            s.set_alpha(int(255 * foot))
            surface.blit(s, pos)
