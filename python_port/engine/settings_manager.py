"""Persistent user settings (data/settings.json) with validation and atomic writes."""
import json
import os
import tempfile
from pathlib import Path

DEFAULTS = {
    "master_volume": 0.8,
    "music_volume": 0.7,
    "sfx_volume": 0.8,
    "fullscreen": False,
    "resolution": [1280, 720],
}


class SettingsManager:
    def __init__(self, path):
        self.path = Path(path)
        self.data = dict(DEFAULTS)
        self.load()

    @staticmethod
    def _validate(key, value, default):
        try:
            if key.endswith("_volume"):
                return max(0.0, min(1.0, float(value)))
            if key == "fullscreen":
                return bool(value)
            if key == "resolution":
                w, h = int(value[0]), int(value[1])
                return [w, h] if w >= 640 and h >= 360 else list(default)
        except (TypeError, ValueError, IndexError, KeyError):
            pass
        return list(default) if isinstance(default, list) else default

    def load(self):
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
            if not isinstance(raw, dict):
                raw = {}
        except (OSError, json.JSONDecodeError):
            raw = {}
        for key, default in DEFAULTS.items():
            self.data[key] = self._validate(key, raw.get(key, default), default)

    def save(self):
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            fd, tmp = tempfile.mkstemp(dir=str(self.path.parent), suffix=".tmp")
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(self.data, fh, indent=2)
            os.replace(tmp, self.path)
        except OSError as exc:
            print(f"[settings] could not save: {exc}")

    def __getitem__(self, key):
        return self.data[key]

    def __setitem__(self, key, value):
        self.data[key] = self._validate(key, value, DEFAULTS[key])
