"""Download queue. The songs come from a source, an optional package in sources/.

The package has a class Source, created with the data folder. It offers:

enabled             whether the operator turned it on
page                its script for the app in place of public/source.js, or None
actions             more addresses for POST: {path: (field, type, function)}, with None as field if there is no value
status()            values for its script. "busy" keeps the app asking, "waiting" replaces the text of waiting downloads
find_link(text)     the link in a shared text, ValueError with the reason if it does not take it
search(query)       songs as dicts with title, artist, duration, url and cover
maintain()          regular work between two downloads, returns the seconds until the next time
download(task)      loads the songs behind task.link, see Task
"""

import importlib
import os
import queue
import re
import shutil
import signal
import subprocess
import threading
import uuid
from collections.abc import Callable
from pathlib import Path

MAX_JOBS = 100
STORING = threading.Lock()


def load_source(data: Path):
    # shortcut: only the first source is used, the app needs a choice before there can be a second one.
    for path in sorted((Path(__file__).parent / "sources").glob("*/__init__.py")):
        return importlib.import_module(f"sources.{path.parent.name}").Source(data)
    return None


def file_name(text: str) -> str:
    name = re.sub(r'[\x00-\x1f/\\:*?"<>|]+', " ", text)
    name = " ".join(name.split()).lstrip(".")
    # File systems allow 255 bytes per name.
    return name.encode()[:200].decode(errors="ignore").strip(" .") or "Untitled"


def store(file: Path, target: Path) -> bool:
    """Moves a finished song into the music folder, unless there is one with this name."""
    # Two uploads at the same time could both find the name free.
    with STORING:
        if target.exists():
            return False
        # Same file system, so the song appears in the list only when it is complete.
        file.replace(target)
        return True


class Cancelled(Exception):
    pass


class Task:
    """One download, as the source sees it. Files in its folder are deleted afterwards unless they were saved."""

    def __init__(self, downloads: "Downloads", job: dict):
        self.downloads = downloads
        self.job = job
        self.link = job["url"]
        self.folder = downloads.incoming / job["id"]

    @property
    def count(self) -> int:
        return self.job["saved"] + self.job["existing"]

    def update(self, **values):
        """Changes what the app shows: title, position, percent and step (search, prepare, load or save)."""
        self.job.update(values)

    def save(self, file: Path, name: str):
        """Moves a finished song into the music folder. The name has the format "Artist - Title"."""
        target = self.downloads.music / (file_name(name) + file.suffix)
        self.job["saved" if store(file, target) else "existing"] += 1
        self.job["files"].append(target.name)

    def run(self, command: list[str], env: dict, read_line: Callable[[str], None]) -> int:
        """Runs a program and returns its exit code. Removing the download in the app stops it."""
        downloads, job_id = self.downloads, self.job["id"]
        with downloads.lock:
            if self.job not in downloads.jobs:
                raise Cancelled
            process = subprocess.Popen(
                command, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace",
                start_new_session=True,
            )
            downloads.processes[job_id] = process
        try:
            for line in process.stdout:
                read_line(line.strip())
            process.wait()
        finally:
            with downloads.lock:
                downloads.processes.pop(job_id)
                kill(process)
            process.stdout.close()
            process.wait()
        return process.returncode


def kill(process: subprocess.Popen):
    # The whole group, the program may have started others.
    try:
        os.killpg(process.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass


class Downloads:
    def __init__(self, music: Path, source=None):
        self.source = source
        self.enabled = bool(source and source.enabled)
        self.music = music
        self.incoming = music / ".incoming"
        self.jobs: list[dict] = []
        self.processes: dict[str, subprocess.Popen] = {}
        self.waiting: queue.Queue[dict | None] = queue.Queue()
        self.lock = threading.Lock()

    def start(self):
        shutil.rmtree(self.incoming, ignore_errors=True)
        if self.enabled:
            threading.Thread(target=self._work, daemon=True).start()

    # Called by the web server

    def add(self, text: str) -> dict:
        link = self.source.find_link(text)
        if not os.access(self.music, os.W_OK):
            raise ValueError("The server cannot write to the music folder. Check the permissions of the folder.")
        job = {"id": uuid.uuid4().hex, "url": link, "title": "", "state": "queued", "step": "", "percent": 0,
               "position": "", "saved": 0, "existing": 0, "files": [], "error": ""}
        with self.lock:
            if len(self.jobs) >= MAX_JOBS:
                raise ValueError("The queue is full. Remove finished entries first.")
            self.jobs.append(job)
        self.waiting.put(job)
        return job

    def remove(self, job_id: str) -> bool:
        with self.lock:
            before = len(self.jobs)
            self.jobs = [job for job in self.jobs if job["id"] != job_id]
            process = self.processes.get(job_id)
            if process:
                kill(process)
            return len(self.jobs) < before

    def status(self) -> dict:
        with self.lock:
            jobs = [{**job, "files": list(job["files"])} for job in self.jobs]
        return {**(self.source.status() if self.source else {}), "enabled": self.enabled, "jobs": jobs}

    def wake(self):
        """Lets the source look for work now instead of at its next time."""
        self.waiting.put(None)

    # Worker thread. Maintenance never overlaps a download, so a source can replace its tools there.

    def _work(self):
        while True:
            pause = self.source.maintain()
            try:
                job = self.waiting.get(timeout=max(1, pause))
            except queue.Empty:
                continue
            if job:
                self._download(job)

    def _download(self, job: dict):
        task = Task(self, job)
        try:
            task.folder.mkdir(parents=True)
            job.update(state="running", step="prepare")
            self.source.download(task)
            if not task.count:
                raise RuntimeError("No song was loaded.")
            job.update(state="done", percent=100)
        except Cancelled:
            pass
        except Exception as error:
            job.update(state="failed", error=str(error))
            print(f"Download failed: {error}", flush=True)
        finally:
            shutil.rmtree(task.folder, ignore_errors=True)
