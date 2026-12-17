"""Font loading. Drop title.ttf / ui.ttf into assets/fonts/ to override the system fallbacks
(a distressed serif for the title and an elegant face for the UI work best)."""
import pygame

SERIF = ["cinzel", "trajanpro", "bookmanoldstyle", "garamond", "palatinolinotype", "georgia",
         "dejavuserif", "liberationserif", "timesnewroman", "freeserif"]
SANS = ["optima", "gillsans", "segoeui", "dejavusans", "liberationsans", "arial"]


class FontLibrary:
    def __init__(self, fonts_dir):
        self.dir = fonts_dir
        self._cache, self._paths = {}, {}

    def _find(self, role, bold, italic):
        key = (role, bold, italic)
        if key not in self._paths:
            path = None
            for ext in (".ttf", ".otf"):
                p = self.dir / ((("title" if role == "title" else "ui")) + ext)
                if p.is_file():
                    path = str(p)
                    break
            if path is None:
                names = SANS if role == "mono" else SERIF
                path = pygame.font.match_font(",".join(names), bold=bold, italic=italic)
            self._paths[key] = path
        return self._paths[key]

    def get(self, role, size, bold=False, italic=False):
        key = (role, size, bold, italic)
        if key not in self._cache:
            path = self._find(role, bold, italic)
            self._cache[key] = pygame.font.Font(path, size)
        return self._cache[key]
