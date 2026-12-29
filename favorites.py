"""The favorites all devices with syncing turned on share."""

import json
import threading
from pathlib import Path


def write(path: Path, value):
    """Replaces the file in one step, so a full disk or a power cut cannot leave half of it."""
    part = path.with_suffix(".part")
    part.write_text(json.dumps(value))
    part.replace(path)


class Favorites:
    def __init__(self, data: Path):
        self.path = data / "favorites.json"
        self.lock = threading.Lock()

    def change(self, changes: dict[str, bool]) -> list[str]:
        """Adds and removes single songs, so devices do not undo each other's changes. Returns all favorites."""
        with self.lock:
            before = set(json.loads(self.path.read_text())) if self.path.exists() else set()
            after = (before | {name for name, on in changes.items() if on}) - {name for name, on in changes.items() if not on}
            if after != before:
                write(self.path, sorted(after))
            return sorted(after)
