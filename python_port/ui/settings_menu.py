"""Settings: volumes, fullscreen, resolution. Changes apply live and persist on exit."""
import pygame

from engine import gfx
from engine.scene_manager import Scene
from ui.widgets import MenuButton, SliderRow, ToggleRow, ChoiceRow


class SettingsMenu(Scene):
    uses_backdrop = True

    def __init__(self, game):
        super().__init__(game)
        st, audio = game.settings, game.audio
        font, small = game.fonts.get("ui", 28), game.fonts.get("mono", 20)
        self.head = game.fonts.get("title", 54, bold=True)
        x, y0, dy = 100, 220, 62
        tick = lambda: audio.play("tick", 0.7)

        def vol(key):
            def setter(v):
                st[key] = v
                audio.apply_volumes()
            return (lambda: st[key]), setter

        test = lambda: audio.play("click", 0.8)
        g, s = vol("master_volume")
        rows = [SliderRow("MASTER VOLUME", x, y0, font, small, g, s, tick, test)]
        g, s = vol("music_volume")
        rows.append(SliderRow("MUSIC VOLUME", x, y0 + dy, font, small, g, s, tick, test))
        g, s = vol("sfx_volume")
        rows.append(SliderRow("EFFECTS VOLUME", x, y0 + 2 * dy, font, small, g, s, tick, test))

        def set_fs(v):
            st["fullscreen"] = v
            game.display.apply()

        def set_res(r):
            st["resolution"] = list(r)
            game.display.apply()

        rows.append(ToggleRow("FULLSCREEN", x, y0 + 3 * dy, font, small, lambda: st["fullscreen"], set_fs, test))
        rows.append(ChoiceRow("RESOLUTION", x, y0 + 4 * dy, font, small, game.display.available_resolutions(),
                              lambda: tuple(st["resolution"]), set_res, test))
        self.back = MenuButton("RETURN TO MAIN MENU", x, y0 + 5 * dy + 24, font, self._back)
        self.items = rows + [self.back]
        self.selected, self.time = 0, 0.0
        self.shade = gfx.horizontal_gradient((1280, 720), (0, 0, 0), 215, 120)

    def on_enter(self):
        self.time = 0.0

    def _back(self):
        self.game.settings.save()
        from ui.main_menu import MainMenu
        self.game.audio.play("back")
        self.game.scenes.change(lambda: MainMenu(self.game), out=0.4, inn=0.6)

    def _select(self, i):
        if i != self.selected:
            self.selected = i
            self.game.audio.play("hover", 0.6)

    def handle_event(self, e):
        if e.type == pygame.MOUSEMOTION:
            pos = self.game.to_internal(e.pos)
            for row in self.items:
                row.mouse_motion(pos)
            if not any(getattr(r, "dragging", False) for r in self.items):
                for i, r in enumerate(self.items):
                    if r.rect.collidepoint(pos):
                        self._select(i)
        elif e.type == pygame.MOUSEBUTTONDOWN and e.button == 1:
            pos = self.game.to_internal(e.pos)
            for i, r in enumerate(self.items):
                if r.rect.collidepoint(pos):
                    self._select(i)
                    if r is self.back:
                        self.back.flash = 1.0
                        self._back()
                    else:
                        r.mouse_down(pos)
        elif e.type == pygame.MOUSEBUTTONUP and e.button == 1:
            for r in self.items:
                r.mouse_up()
        elif e.type == pygame.KEYDOWN:
            if e.key == pygame.K_ESCAPE:
                self._back()
            elif e.key in (pygame.K_DOWN, pygame.K_s):
                self._select((self.selected + 1) % len(self.items))
            elif e.key in (pygame.K_UP, pygame.K_w):
                self._select((self.selected - 1) % len(self.items))
            else:
                item = self.items[self.selected]
                if item is self.back:
                    if e.key in (pygame.K_RETURN, pygame.K_SPACE):
                        self._back()
                else:
                    item.key(e.key)

    def update(self, dt):
        self.time += dt
        for i, r in enumerate(self.items):
            r.update(dt, i == self.selected)

    def draw(self, surface):
        surface.blit(self.shade, (0, 0))
        e = gfx.clamp(self.time / 0.6)
        head = gfx.render_spaced(self.head, "SETTINGS", (205, 197, 184), 10)
        head.set_alpha(int(255 * e))
        surface.blit(head, (100, 92))
        for i, r in enumerate(self.items):
            r.draw(surface, gfx.clamp((self.time - 0.15 - i * 0.07) / 0.45))
