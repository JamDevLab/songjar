import json
import os
import socket
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).parent.parent))
from downloads import Downloads, store
from login import Login
from server import Handler, make_server
from standin import Source


class ServerTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        music = Path(tmp.name) / "music"
        music.mkdir()
        self.music = music
        (music / "Ärzte - Lied #1?.m4a").write_bytes(b"audio")
        (music / "Untitled.mp3").write_bytes(b"mp3")
        (music / "notes.txt").write_text("private")
        (Path(tmp.name) / "secret.m4a").write_text("secret")
        data = Path(tmp.name) / "data"
        # Never started: queued jobs stay queued and nothing touches the network.
        self.data = data
        self.serve()

    def serve(self, login=None, source=True):
        self.source = Source(self.data) if source else None
        server = make_server("127.0.0.1", 0, self.music, self.data, Downloads(self.music, self.source), login)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{server.server_port}"

    def test_search(self):
        self.assertEqual(self.send("GET", "/api/search?q=%C3%84%20%26%20b")[1][0]["title"], "Ä & b")
        for query, status in (("", 400), ("?q=%20", 400), ("?q=" + "a" * 201, 400), ("?q=down", 502)):
            with self.subTest(query):
                self.assertEqual(self.send("GET", "/api/search" + query)[0], status)

    def test_lists_audio_with_metadata_from_filename(self):
        with urlopen(self.base + "/api/songs") as res:
            songs = json.load(res)
        self.assertEqual(
            [(s["artist"], s["title"]) for s in songs],
            [("", "Untitled"), ("Ärzte", "Lied #1?")],
        )

    def test_a_name_that_is_not_utf8_does_not_hide_the_other_songs(self):
        Path(os.fsdecode(os.fsencode(self.music) + b"/Bj\xf6rk.mp3")).write_bytes(b"x")
        self.assertEqual(len(self.send("GET", "/api/songs")[1]), 2)
        self.assertEqual(self.send("DELETE", "/api/songs/Untitled.mp3")[0], 200)

    def test_only_one_of_many_uploads_with_the_same_name_is_kept(self):
        parts = [self.music / f".upload-{number}" for number in range(8)]
        for round in range(50):
            start, saved = threading.Barrier(len(parts)), []

            def upload(part):
                part.write_text(part.name)
                start.wait()
                if store(part, self.music / f"{round}.mp3"):
                    saved.append(part.name)

            threads = [threading.Thread(target=upload, args=(part,)) for part in parts]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join()
            self.assertEqual([(self.music / f"{round}.mp3").read_text()], saved)

    def test_requests_that_never_finish_are_closed(self):
        with patch.object(Handler, "timeout", 0.3), socket.create_connection(("127.0.0.1", int(self.base.rpartition(":")[2])), timeout=5) as client:
            client.sendall(b"POST /api/login HTTP/1.1\r\nContent-Type: application/json\r\nContent-Length: 50\r\n\r\n{")
            self.assertEqual(client.recv(100), b"")

    def test_favorites_of_all_devices_come_together(self):
        def change(changes):
            return self.send("POST", "/api/favorites", json.dumps({"changes": changes}).encode())

        self.data.mkdir()
        self.assertEqual(change({}), (200, []))
        self.assertEqual(change({"Ärzte.mp3": True, "B.mp3": True}), (200, ["B.mp3", "Ärzte.mp3"]))
        self.assertEqual(change({"C.mp3": True, "B.mp3": False, "unknown.mp3": False}), (200, ["C.mp3", "Ärzte.mp3"]))
        self.serve(source=False)
        self.assertEqual(change({}), (200, ["C.mp3", "Ärzte.mp3"]))
        for wrong in ([], {"a": 1}, {"": True}, {"\udcf6.mp3": True}):
            with self.subTest(wrong):
                self.assertEqual(change(wrong)[0], 400)
        (self.data / "favorites.json").write_text("[broken")
        self.assertEqual(change({"D.mp3": True})[0], 500)
        self.assertEqual((self.data / "favorites.json").read_text(), "[broken")

    def test_changed_names_are_kept_without_renaming_the_file(self):
        def change(**song):
            return self.send("POST", "/api/names", json.dumps({"song": song}).encode())

        def names():
            return {song["id"]: (song["title"], song["artist"]) for song in self.send("GET", "/api/songs")[1]}

        self.data.mkdir()
        before = names()
        files = sorted(self.music.iterdir())
        song = next(iter(before))
        self.assertEqual(change(id=song, title=" Neuer Titel ", artist=""), (200, {}))
        self.assertEqual(names(), before | {song: ("Neuer Titel", "")})
        self.assertEqual(sorted(self.music.iterdir()), files)
        self.serve(source=False)
        # A song only a device has keeps its name for a later upload.
        self.assertEqual(change(id="Later.mp3", title="T", artist="A")[0], 200)
        (self.music / "Later.mp3").write_bytes(b"x")
        self.assertEqual(names()["Later.mp3"], ("T", "A"))
        for wrong in ({}, {"id": song, "title": 1, "artist": ""}, {"id": "../a.mp3", "title": "T", "artist": ""},
                      {"id": song, "title": " ", "artist": "A"}, {"id": song, "title": "T" * 201, "artist": ""},
                      {"id": song, "title": "\udcf6", "artist": ""}):
            with self.subTest(wrong):
                self.assertEqual(change(**wrong)[0], 400)
        (self.data / "names.json").write_text("[broken")
        self.assertEqual(names()[song], before[song])
        self.assertEqual(change(id=song, title="T", artist="")[0], 500)
        self.assertEqual((self.data / "names.json").read_text(), "[broken")

    def test_no_website_may_show_the_app_in_a_frame(self):
        with urlopen(self.base + "/") as res:
            self.assertEqual(res.headers["Content-Security-Policy"], "frame-ancestors 'none'")

    def test_song_url_with_special_characters_downloads(self):
        with urlopen(self.base + "/api/songs") as res:
            song = json.load(res)[1]
        with urlopen(self.base + song["url"]) as res:
            self.assertEqual(res.read(), b"audio")
            self.assertEqual(res.headers["Content-Type"], "audio/mp4")

    def test_other_files_are_not_served(self):
        for path in ("/music/notes.txt", "/music/..%2Fsecret.m4a", "/music/../secret.m4a", "/../server.py"):
            with self.subTest(path), self.assertRaises(HTTPError) as caught:
                urlopen(self.base + path)
            self.assertEqual(caught.exception.code, 404)
            caught.exception.close()

    def send(self, method, path, body=None, content_type="application/json"):
        request = Request(self.base + path, body, {"Content-Type": content_type}, method=method)
        try:
            with urlopen(request) as res:
                return res.status, json.load(res)
        except HTTPError as error:
            with error:
                return error.code, json.load(error)

    def test_queue_and_remove_a_download(self):
        status, job = self.send("POST", "/api/downloads", b'{"url": "Song https://example.com/abc?si=x"}')
        self.assertEqual((status, job["url"]), (202, "https://example.com/abc?si=x"))
        self.assertEqual(self.send("GET", "/api/downloads")[1]["jobs"][0]["state"], "queued")
        self.assertEqual(self.send("DELETE", "/api/downloads/" + job["id"])[0], 200)
        self.assertEqual(self.send("GET", "/api/downloads")[1]["jobs"], [])

    def test_refuses_bad_requests(self):
        good = b'{"url": "https://example.com/abc"}'
        self.assertEqual(self.send("POST", "/api/downloads", good, "text/plain")[0], 415)
        for body in (b"no json", b"[]", b'{"url": 5}', b'{"url": "http://192.168.1.1/"}'):
            with self.subTest(body):
                self.assertEqual(self.send("POST", "/api/downloads", body)[0], 400)
        self.assertEqual(self.send("POST", "/api/downloads", b" " * 10_001)[0], 413)

    def test_deletes_only_listed_songs(self):
        for name in ("notes.txt", "..%2Fsecret.m4a", "missing.mp3"):
            with self.subTest(name):
                self.assertEqual(self.send("DELETE", "/api/songs/" + name)[0], 404)
        self.assertEqual(self.send("DELETE", "/api/songs/Untitled.mp3")[0], 200)
        self.assertEqual([song["title"] for song in self.send("GET", "/api/songs")[1]], ["Lied #1?"])
        self.assertTrue((self.music / "notes.txt").exists() and (self.music.parent / "secret.m4a").exists())

    def test_takes_songs_from_a_device(self):
        self.assertEqual(self.send("PUT", "/api/songs/New%C2%A0-%20S%C3%B6ng%20%231.m4a", b"new")[0], 201)
        self.assertEqual((self.music / "New\u00a0- Söng #1.m4a").read_bytes(), b"new")
        # A song on the server is never replaced.
        self.assertEqual(self.send("PUT", "/api/songs/Untitled.mp3", b"other")[0], 409)
        self.assertEqual((self.music / "Untitled.mp3").read_bytes(), b"mp3")
        for name in ("", "..%2Fout.m4a", "..%5Cout.m4a", ".hidden.mp3", ".mp3", "page.html", "a%00.mp3", "a%0A.mp3", "a" * 252 + ".mp3"):
            with self.subTest(name):
                self.assertEqual(self.send("PUT", "/api/songs/" + name, b"x")[0], 400)
        self.assertEqual(self.send("PUT", "/api/songs/empty.mp3", b"")[0], 413)
        self.assertEqual(self.send("PUT", "/api/downloads", b"x")[0], 404)
        self.assertEqual(len(list(self.music.iterdir())), 4)

    def test_drops_an_incomplete_upload(self):
        with socket.create_connection(("127.0.0.1", int(self.base.rpartition(":")[2])), timeout=5) as client:
            client.sendall(b"PUT /api/songs/cut.mp3 HTTP/1.1\r\nHost: x\r\nContent-Length: 100\r\n\r\nabc")
            client.shutdown(socket.SHUT_WR)
            answer = client.makefile("rb")
            self.assertIn(b" 400 ", answer.readline())
            # The server tidies up after its answer and closes the connection last.
            answer.read()
        self.assertEqual(len(list(self.music.iterdir())), 3)

    def test_a_source_adds_its_own_addresses(self):
        self.assertEqual(self.send("POST", "/api/test-setting", b'{"on": true}')[0], 200)
        self.assertEqual(self.send("GET", "/api/downloads")[1]["setting"], True)
        self.assertEqual(self.send("POST", "/api/test-setting", b'{"on": "no"}')[0], 400)
        self.assertEqual(self.send("POST", "/api/test-now", b"", "text/plain")[0], 415)
        self.assertEqual(self.send("POST", "/api/test-now", b"{}")[0], 200)
        self.assertEqual(self.source.setting, "now")

        def fail(value):
            raise OSError("read-only")

        self.source.actions["/api/test-setting"] = ("on", bool, fail)
        self.assertEqual(self.send("POST", "/api/test-setting", b'{"on": true}')[0], 500)

    def test_a_source_brings_its_own_script(self):
        def fetch(path):
            with urlopen(self.base + path) as res:
                return res.read()

        before = fetch("/source.js"), fetch("/sw.js")
        self.data.mkdir()
        self.source.page = self.data / "source.js"
        self.source.page.write_text("export const own = 1;")
        self.assertEqual(fetch("/source.js"), b"export const own = 1;")
        self.assertNotEqual(fetch("/source.js"), before[0])
        # Devices have to notice when it changes.
        self.assertNotEqual(fetch("/sw.js"), before[1])

    def test_without_a_source_nothing_is_loaded(self):
        self.serve(source=False)
        self.check_nothing_is_loaded()
        self.assertEqual(self.send("POST", "/api/test-now", b"{}")[0], 404)

    def test_turned_off_the_source_is_not_asked(self):
        with patch.object(Source, "enabled", False), patch.object(Source, "search") as search:
            self.serve()
            self.check_nothing_is_loaded()
            search.assert_not_called()
            self.assertEqual(self.send("POST", "/api/test-now", b"{}")[0], 403)
        self.assertIsNone(self.source.setting)

    def check_nothing_is_loaded(self):
        self.assertFalse(self.send("GET", "/api/downloads")[1]["enabled"])
        self.assertEqual(self.send("GET", "/api/search?q=a")[0], 403)
        self.assertEqual(self.send("POST", "/api/downloads", b'{"url": "https://example.com/abc"}')[0], 403)
        self.assertEqual(self.send("GET", "/api/downloads")[1]["jobs"], [])
        # Songs of your own still work.
        self.assertEqual(len(self.send("GET", "/api/songs")[1]), 2)
        self.assertEqual(self.send("PUT", "/api/songs/own.mp3", b"x")[0], 201)

    def status(self, method, path, body=None, **headers):
        request = Request(self.base + path, body, {name.replace("_", "-"): value for name, value in headers.items()}, method=method)
        try:
            with urlopen(request) as res:
                return res.status, res.headers
        except HTTPError as error:
            with error:
                return error.code, error.headers

    def test_password_protects_everything_but_the_app(self):
        self.data.mkdir()
        self.serve(Login("gehéim", self.data))
        private = [("GET", "/api/songs"), ("GET", "/api/downloads"), ("GET", "/music/Untitled.mp3"), ("HEAD", "/music/Untitled.mp3"),
                   ("GET", "//music/Untitled.mp3"), ("GET", "/cover/Untitled.mp3"), ("DELETE", "/api/songs/Untitled.mp3"),
                   ("DELETE", "/"), ("POST", "/api/downloads"), ("POST", "/api/test-now"), ("POST", "/api/login/")]
        for method, path in private:
            with self.subTest(method + path):
                self.assertEqual(self.status(method, path, Cookie="songjar=wrong")[0], 401)
        for path in ("/", "/sw.js", "/manifest.webmanifest", "/icon-180.png"):
            with self.subTest(path):
                self.assertEqual(self.status("GET", path)[0], 200)

        json_type = {"Content_Type": "application/json"}
        self.assertEqual(self.status("POST", "/api/login", b'{"password": "falsch"}', **json_type)[0], 401)
        good = '{"password": "gehéim"}'.encode()
        status, headers = self.status("POST", "/api/login", good, X_Forwarded_Proto="https", **json_type)
        self.assertEqual(status, 200)
        self.assertRegex(headers["Set-Cookie"], "HttpOnly; SameSite=Strict; Secure$")
        cookie = headers["Set-Cookie"].partition(";")[0]
        self.assertEqual(self.status("GET", "/music/Untitled.mp3", Cookie="a=b; " + cookie)[0], 200)
        bearer = "Bearer gehéim".encode().decode("latin-1")
        self.assertEqual(self.status("GET", "/api/songs", Authorization=bearer)[0], 200)

        # The session outlives a restart, but not a new password.
        self.serve(Login("gehéim", self.data))
        status, headers = self.status("GET", "/api/songs", Cookie=cookie, X_Forwarded_Proto="https")
        self.assertEqual(status, 200)
        # Opening the app renews the session for as long as a browser allows.
        self.assertRegex(headers["Set-Cookie"], f"^{cookie}; .*Max-Age=34560000; .*Secure$")
        self.serve(Login("neu", self.data))
        status, headers = self.status("GET", "/api/songs", Cookie=cookie)
        self.assertEqual((status, headers["Set-Cookie"]), (401, None))
        self.assertEqual((self.data / "session-key").stat().st_mode & 0o777, 0o600)

    def test_service_worker_carries_a_version(self):
        with urlopen(self.base + "/sw.js") as res:
            self.assertRegex(res.read().decode(), r'VERSION = "[0-9a-f]{16}"')


if __name__ == "__main__":
    unittest.main()
