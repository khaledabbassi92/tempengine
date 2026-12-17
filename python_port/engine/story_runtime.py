"""Data-driven branching story runtime. Stories are editable JSON files."""
import json
from pathlib import Path


class StoryError(ValueError):
    pass


def condition_ok(condition, state):
    if not condition:
        return True
    if "all" in condition:
        return all(condition_ok(c, state) for c in condition["all"])
    if "any" in condition:
        return any(condition_ok(c, state) for c in condition["any"])
    if "not" in condition:
        return not condition_ok(condition["not"], state)
    if "var" in condition:
        actual = state["variables"].get(condition["var"], 0)
        expected, op = condition.get("value"), condition.get("op", "==")
        return {"==": lambda: actual == expected, "!=": lambda: actual != expected,
                ">": lambda: actual > expected, ">=": lambda: actual >= expected,
                "<": lambda: actual < expected, "<=": lambda: actual <= expected,
                "in": lambda: actual in expected}.get(op, lambda: False)()
    if "has_item" in condition:
        return condition["has_item"] in state["inventory"]
    if "has_flag" in condition:
        return condition["has_flag"] in state["flags"]
    return False


class Story:
    def __init__(self, path):
        self.path = Path(path)
        try:
            self.data = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise StoryError(f"Cannot load story {self.path}: {exc}") from exc
        self.validate()

    def validate(self):
        scenes, start = self.data.get("scenes"), self.data.get("start")
        if not isinstance(scenes, dict) or not scenes or start not in scenes:
            raise StoryError("Story needs a scenes object and a valid start scene")
        for sid, scene in scenes.items():
            if not isinstance(scene, dict):
                raise StoryError(f"Scene '{sid}' must be an object")
            if scene.get("ending"):
                continue
            choices = scene.get("choices", [])
            if not choices:
                raise StoryError(f"Scene '{sid}' needs choices or ending=true")
            for choice in choices:
                if not choice.get("text") or choice.get("goto") not in scenes:
                    raise StoryError(f"Scene '{sid}' has an invalid choice or destination")

    def new_state(self):
        return {"scene": self.data["start"], "variables": {"fear": 0, "trust": 0, "demon": 1},
                "inventory": [], "flags": [], "history": [], "ending": None, "visits": {}}

    def available_choices(self, state):
        return [c for c in self.data["scenes"][state["scene"]].get("choices", [])
                if condition_ok(c.get("show_if"), state)]

    def enter(self, state):
        scene = self.data["scenes"][state["scene"]]
        state["visits"][state["scene"]] = state["visits"].get(state["scene"], 0) + 1
        actions = scene.get("on_enter", {})
        for key, value in actions.get("set", {}).items():
            state["variables"][key] = value
        for key, value in actions.get("add", {}).items():
            state["variables"][key] = state["variables"].get(key, 0) + value
        state["flags"] = list(dict.fromkeys(state["flags"] + actions.get("flags", [])))
        if scene.get("ending"):
            state["ending"] = scene["ending"]

    def choose(self, state, index):
        choices = self.available_choices(state)
        if index < 0 or index >= len(choices):
            raise StoryError("Choice is not available")
        choice = choices[index]
        state["history"].append({"scene": state["scene"], "choice": choice["text"]})
        for key, value in choice.get("set", {}).items():
            current = state["variables"].get(key, 0)
            state["variables"][key] = current + value["add"] if isinstance(value, dict) else value
        for item in choice.get("give", []):
            if item not in state["inventory"]:
                state["inventory"].append(item)
        for item in choice.get("remove", []):
            if item in state["inventory"]:
                state["inventory"].remove(item)
        state["flags"] = list(dict.fromkeys(state["flags"] + choice.get("flags", [])))
        state["scene"] = choice["goto"]
        self.enter(state)
        return self.data["scenes"][state["scene"]]

    def current(self, state):
        return self.data["scenes"][state["scene"]]

    def demon_level(self, state):
        return max(0, min(5, int(state["variables"].get("demon", 1))))
