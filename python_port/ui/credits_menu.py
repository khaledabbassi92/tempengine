"""Credits screen."""
import pygame

from engine import gfx
from engine.scene_manager import Scene
from ui.widgets import MenuButton

LINES = [
    ("HOLLOW WARD", "title"),
    ("a psychological horror visual novel", "sub"),
    ("", ""),
    ("Design, code and direction", "role"),
    ("Your name here", "name"),
    ("", ""),
    ("Engine", "role"),
    ("Python 3  -  Pygame", "name"),
    ("", ""),
    ("Placeholder art and audio", "role"),
    ("Generated procedurally at runtime", "name"),
    ("Replace via assets/ - see README", "sub"),
]


class CreditsMenu(Scene):
    uses_backdrop = True

    def __init__(self, game):
        super().__init__(game)
        f = game.fonts
        self.fonts = {"title": f.get("title", 60, bold=True), "sub": f.get("ui", 22, italic=True),
                      "role": f.get("mono", 16), "name": f.get("ui", 30)}
        self.back = MenuButton("RETURN", 100, 620, f.get("ui", 28), self._back)
        self.time = 0.0
        self.shade = gfx.horizontal_gradient((1280, 720), (0, 0, 0), 215, 120)

    def _back(self):
        from ui.main_menu import MainMenu
        self.game.audio.play("back")
        self.game.scenes.change(lambda: MainMenu(self.game), out=0.4, inn=0.6)

    def handle_event(self, e):
        if e.type == pygame.KEYDOWN and e.key in (pygame.K_ESCAPE, pygame.K_RETURN, pygame.K_SPACE):
            self._back()
        elif e.type == pygame.MOUSEBUTTONDOWN and e.button == 1:
            if self.back.rect.collidepoint(self.game.to_internal(e.pos)):
                self.back.flash = 1.0
                self.game.audio.play("click")
                self._back()

    def update(self, dt):
        self.time += dt
        self.back.update(dt, True)

    def draw(self, surface):
        surface.blit(self.shade, (0, 0))
        y = 90
        for i, (text, kind) in enumerate(LINES):
            if not text:
                y += 22
                continue
            col = {"title": (205, 197, 184), "sub": (120, 112, 104), "role": (130, 40, 40), "name": (200, 192, 180)}[kind]
            s = gfx.render_spaced(self.fonts[kind], text, col, 8 if kind in ("title", "role") else 3)
            s.set_alpha(int(255 * gfx.clamp((self.time - 0.2 - i * 0.12) / 0.6)))
            surface.blit(s, (100, y))
            y += s.get_height() + 6
        self.back.draw(surface, gfx.clamp((self.time - 1.5) / 0.5))
