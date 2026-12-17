import json
import tempfile
import unittest
from pathlib import Path

from engine.story_runtime import Story, StoryError


class StoryRuntimeTests(unittest.TestCase):
    def make_story(self):
        temp = tempfile.TemporaryDirectory()
        path = Path(temp.name) / "story.json"
        path.write_text(json.dumps({"start": "a", "scenes": {
            "a": {"choices": [{"text": "Take key", "goto": "b", "give": ["key"],
                               "set": {"fear": {"add": 1}}, "flags": ["brave"]}]},
            "b": {"choices": [{"text": "Finish", "goto": "end", "show_if": {"has_item": "key"}}]},
            "end": {"ending": {"title": "Done"}}
        }}), encoding="utf-8")
        return temp, Story(path)

    def test_inventory_variables_flags_and_ending(self):
        temp, story = self.make_story()
        try:
            state = story.new_state()
            story.choose(state, 0)
            self.assertIn("key", state["inventory"])
            self.assertEqual(state["variables"]["fear"], 1)
            self.assertIn("brave", state["flags"])
            self.assertEqual(len(story.available_choices(state)), 1)
            story.choose(state, 0)
            self.assertEqual(state["ending"]["title"], "Done")
        finally:
            temp.cleanup()

    def test_invalid_destination_rejected(self):
        temp = tempfile.TemporaryDirectory()
        path = Path(temp.name) / "bad.json"
        path.write_text(json.dumps({"start": "a", "scenes": {
            "a": {"choices": [{"text": "bad", "goto": "missing"}]}
        }}), encoding="utf-8")
        try:
            with self.assertRaises(StoryError):
                Story(path)
        finally:
            temp.cleanup()


if __name__ == "__main__":
    unittest.main()
