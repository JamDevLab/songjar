"""A source for the tests, see downloads.py. It creates its songs itself."""

import os
import subprocess
import time


class Source:
    enabled = True
    page = None

    def __init__(self, data):
        self.data = data
        self.setting = None
        self.actions = {"/api/test-setting": ("on", bool, self.set), "/api/test-now": (None, None, lambda: self.set("now"))}

    def set(self, value):
        self.setting = value

    def status(self):
        return {"setting": self.setting}

    def find_link(self, text):
        if "https://example.com/" not in text:
            raise ValueError("Unknown link.")
        return text[text.index("https://"):]

    # The first letters decide, so a test can ask for each case.
    def search(self, query):
        if query.startswith("down"):
            raise OSError("no network")
        if query.startswith("none"):
            return []
        titles = {"song": query} if not query.startswith("both") else {"Four": "Four", "Five": "Five"}
        return [{"title": title, "artist": "Shared", "duration": "3:52", "url": f"https://example.com/{page}", "cover": "/icon-180.png"}
                for page, title in titles.items()]

    def maintain(self):
        return 3600

    def download(self, task):
        if (self.data / "broken").exists():
            raise RuntimeError("broken")
        page = task.link.rpartition("/")[2]
        name = f"Shared - {page}" if page in ("Four", "Five") else "Shared - Three"
        task.update(title=name, step="load", percent=50)
        time.sleep(3)
        song = task.folder / "x.m4a"
        task.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "sine=duration=2", "-f", "lavfi", "-i", "color=orange:s=320x180:r=1:d=1",
                  "-map", "0", "-map", "1", "-c:v", "mjpeg", "-disposition:v", "attached_pic", str(song)], dict(os.environ), print)
        task.save(song, name)
