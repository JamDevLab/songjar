"""Titles and artists changed in the app. The files keep their names, because devices recognize songs by them."""

import json
import threading
from pathlib import Path

from favorites import write


class Names:
    def __init__(self, data: Path):
        self.path = data / "names.json"
        self.lock = threading.Lock()

    def read(self) -> dict[str, dict]:
        return json.loads(self.path.read_text()) if self.path.exists() else {}

    def change(self, song: str, title: str, artist: str):
        with self.lock:
            write(self.path, self.read() | {song: {"title": title, "artist": artist}})

    def apply(self, songs: list[dict]) -> list[dict]:
        try:
            names = self.read()
        except (OSError, ValueError) as error:
            # The songs matter more than their changed names.
            print(f"Reading the changed names failed: {error}", flush=True)
            names = {}
        return [song | names.get(song["id"], {}) for song in songs]
