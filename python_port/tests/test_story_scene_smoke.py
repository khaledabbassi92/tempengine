import os
import tempfile
import unittest

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")
os.environ.setdefault("SDL_AUDIODRIVER", "dummy")

import pygame

from engine.save_manager import SaveManager
from ui.story_scene import StoryScene


class Fonts:
    def get(self, _name, size, bold=False):
        return pygame.font.SysFont("Arial", size, bold=bold)


class Audio:
    def fade_out_all(self, *_args, **_kwargs): pass
    def play_loop(self, *_args, **_kwargs): pass
    def play(self, *_args, **_kwargs): pass


class PostFX:
    def trigger_glitch(self, *_args, **_kwargs): pass


class FakeGame:
    def __init__(self, save_dir):
        self.fonts = Fonts()
        self.audio = Audio()
        self.postfx = PostFX()
        self.saves = SaveManager(save_dir)
        self.scenes = type("Scenes", (), {"change": lambda *_a, **_k: None})()

    def to_internal(self, pos):
        return pos


class StorySceneSmokeTests(unittest.TestCase):
    def test_scene_initializes_draws_and_advances(self):
        pygame.init()
        pygame.display.set_mode((1280, 720))
        with tempfile.TemporaryDirectory() as directory:
            game = FakeGame(directory)
            scene = StoryScene(game)
            scene.on_enter()
            canvas = pygame.Surface((1280, 720))
            scene.draw(canvas)
            scene.update(0.6)
            scene._choose(0)
            scene.update(0.6)
            scene.draw(canvas)
            self.assertEqual(scene.state["scene"], "station")
            self.assertTrue(game.saves.has_save())
        pygame.quit()


if __name__ == "__main__":
    unittest.main()
