import copy
import unittest
from pathlib import Path

from engine.story_runtime import Story


ROOT = Path(__file__).resolve().parents[1]


class DemoStoryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.story = Story(ROOT / "data" / "the_demon.json")

    def test_all_destinations_exist(self):
        scenes = self.story.data["scenes"]
        for scene_id, scene in scenes.items():
            for choice in scene.get("choices", []):
                self.assertIn(choice["goto"], scenes, scene_id)

    def test_all_four_endings_are_reachable(self):
        initial = self.story.new_state()
        self.story.enter(initial)
        queue = [initial]
        visited = set()
        endings = set()
        while queue and len(visited) < 20000:
            state = queue.pop(0)
            key = (state["scene"], tuple(sorted(state["inventory"])),
                   tuple(sorted(state["flags"])),
                   tuple(sorted(state["variables"].items())))
            if key in visited:
                continue
            visited.add(key)
            scene = self.story.current(state)
            if scene.get("ending"):
                endings.add(state["scene"])
                continue
            for index in range(len(self.story.available_choices(state))):
                next_state = copy.deepcopy(state)
                self.story.choose(next_state, index)
                queue.append(next_state)
        self.assertEqual(endings, {"ending_sealed", "ending_bargain", "ending_cycle", "ending_escape"})


if __name__ == "__main__":
    unittest.main()
