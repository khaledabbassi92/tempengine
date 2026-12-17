"""Atomic JSON save slots for story progress."""
import json
import os
import tempfile
from pathlib import Path


class SaveManager:
    def __init__(self, directory):
        self.directory = Path(directory)

    def _path(self, slot=1):
        return self.directory / f"slot_{int(slot)}.json"

    def has_save(self):
        return self.directory.is_dir() and any(self.directory.glob("slot_*.json"))

    def save(self, state, story_id="the_demon", slot=1):
        self.directory.mkdir(parents=True, exist_ok=True)
        fd, temp = tempfile.mkstemp(dir=str(self.directory), suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump({"story": story_id, "state": state}, handle, indent=2)
            os.replace(temp, self._path(slot))
        except Exception:
            try:
                os.unlink(temp)
            except OSError:
                pass
            raise

    def load(self, slot=1):
        try:
            payload = json.loads(self._path(slot).read_text(encoding="utf-8"))
            return payload if isinstance(payload.get("state"), dict) else None
        except (OSError, ValueError, TypeError):
            return None
