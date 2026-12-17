"""Stand-in for the narrative engine (Phase 2). Types out the example opening scene so NEW GAME
already feels like something, then returns to the menu on ESC."""
import pygame

from engine import gfx
from engine.scene_manager import Scene

OPENING = ("You wake up on a cold hospital floor. Somewhere down the corridor, "
           "something is dragging its feet.")


class StoryPlaceholder(Scene):
    uses_backdrop = False

    def __init__(self, game, loaded=False):
        super().__init__(game)
        self.font = game.fonts.get("ui", 32)
        self.small = game.fonts.get("mono", 16)
        self.loaded, self.time = loaded, 0.0

    def handle_event(self, e):
        if e.type == pygame.KEYDOWN and e.key == pygame.K_ESCAPE:
            self._back()
        elif e.type == pygame.MOUSEBUTTONDOWN and self.time > 14:
            self._back()

    def _back(self):
        from ui.main_menu import MainMenu
        self.game.scenes.change(lambda: MainMenu(self.game), out=0.8, inn=1.4)

    def update(self, dt):
        self.time += dt

    def draw(self, surface):
        surface.fill((0, 0, 0))
        chars = int(max(0.0, self.time - 1.5) * 22)
        lines = gfx.wrap_text(self.font, OPENING[:chars], 820)
        y = 250
        for line in lines:
            s = self.font.render(line, True, (200, 192, 180))
            surface.blit(s, (640 - 410, y))
            y += 46
        if self.time > 7:
            msg = "PHASE 1 BUILD - the dialogue and branching engine arrives in Phase 2.   ESC returns to the menu."
            s = gfx.render_spaced(self.small, msg, (110, 40, 40), 2)
            s.set_alpha(int(255 * gfx.clamp((self.time - 7) / 1.5)))
            surface.blit(s, (640 - s.get_width() // 2, 560))
