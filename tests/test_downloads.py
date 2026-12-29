import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from downloads import Downloads, file_name

SCRIPT = """
import pathlib, sys, time
print("started", flush=True)
if sys.argv[2] == "slow":
    time.sleep(60)
for name in ("One", "Two"):
    pathlib.Path(sys.argv[1], name + ".m4a").write_text("new")
    print(name)
"""


class Source:
    enabled = True
    mode = "ok"
    maintained = 0

    def find_link(self, text):
        return text

    def status(self):
        return {"extra": self.mode}

    def maintain(self):
        self.maintained += 1
        return 3600

    def download(self, task):
        if self.mode == "empty":
            return

        def read(line):
            if line == "started":
                task.update(title=self.mode)
            else:
                task.save(task.folder / f"{line}.m4a", f"Band - {line}")

        task.run([sys.executable, "-c", SCRIPT, str(task.folder), self.mode], dict(os.environ), read)
        if self.mode == "partial":
            raise RuntimeError("Song unavailable")


class NameTest(unittest.TestCase):
    def test_names_are_safe_file_names(self):
        name = file_name("../../ä" + "ü" * 300)
        self.assertNotIn("/", name)
        self.assertFalse(name.startswith("."))
        self.assertLessEqual(len(name.encode()), 200)
        self.assertEqual(file_name(" .. "), "Untitled")


class QueueTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.music = Path(tmp.name)
        self.source = Source()
        self.downloads = Downloads(self.music, self.source)

    def wait_for(self, condition):
        deadline = time.time() + 10
        while not condition():
            self.assertLess(time.time(), deadline, self.downloads.status())
            time.sleep(0.02)

    def finish(self, mode="ok"):
        self.source.mode = mode
        self.downloads.start()
        job = self.downloads.add("link")
        self.wait_for(lambda: job["state"] in ("done", "failed"))
        return job

    def test_saves_songs_and_keeps_existing_ones(self):
        (self.music / "Band - One.m4a").write_text("mine")
        job = self.finish()
        self.assertEqual((job["state"], job["saved"], job["existing"]), ("done", 1, 1))
        self.assertEqual((self.music / "Band - One.m4a").read_text(), "mine")
        self.assertEqual((self.music / "Band - Two.m4a").read_text(), "new")
        self.assertEqual(job["files"], ["Band - One.m4a", "Band - Two.m4a"])
        self.wait_for(lambda: not list((self.music / ".incoming").iterdir()))

    def test_reports_the_error_but_keeps_finished_songs(self):
        job = self.finish("partial")
        self.assertEqual((job["state"], job["saved"], job["error"]), ("failed", 2, "Song unavailable"))

    def test_a_download_without_songs_failed(self):
        self.assertEqual(self.finish("empty")["error"], "No song was loaded.")

    def test_removing_a_running_job_stops_it_and_the_next_one_runs(self):
        self.source.mode = "slow"
        self.downloads.start()
        job = self.downloads.add("link")
        self.wait_for(lambda: job["title"] == "slow")
        self.source.mode = "ok"
        self.assertTrue(self.downloads.remove(job["id"]))
        following = self.downloads.add("link")
        self.wait_for(lambda: following["state"] == "done")
        status = self.downloads.status()
        self.assertEqual([entry["id"] for entry in status["jobs"]], [following["id"]])
        self.assertEqual((status["enabled"], status["extra"]), (True, "ok"))

    def test_waking_runs_the_maintenance(self):
        self.downloads.start()
        self.wait_for(lambda: self.source.maintained == 1)
        self.downloads.wake()
        self.wait_for(lambda: self.source.maintained == 2)

    def test_without_a_source_nothing_starts(self):
        downloads = Downloads(self.music)
        downloads.start()
        self.assertEqual(downloads.status(), {"enabled": False, "jobs": []})


if __name__ == "__main__":
    unittest.main()
