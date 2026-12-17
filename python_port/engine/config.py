"""Global constants. Gameplay/story data never lives here."""
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT_DIR / "assets"
DATA_DIR = ROOT_DIR / "data"
SAVES_DIR = ROOT_DIR / "saves"

# The game always renders to this logical canvas and is scaled (letterboxed) to the window.
INTERNAL_W, INTERNAL_H = 1280, 720
FPS = 60

GAME_TITLE = "HOLLOW WARD"
GAME_TAGLINE = "something is still awake"
BUILD_LABEL = "BUILD 0.2  -  STORY ENGINE  -  THE DEMON"

RESOLUTIONS = [(1024, 576), (1280, 720), (1366, 768), (1600, 900),
               (1920, 1080), (2560, 1440), (3840, 2160)]
