"""Serves the PWA, the songs in the music folder and the download queue."""

import hashlib
import json
import os
import uuid
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlsplit

from covers import cover_for
from downloads import Downloads, load_source, store
from favorites import Favorites
from login import Login
from names import Names

PUBLIC = Path(__file__).parent / "public"
MAX_BODY = 10_000
MAX_QUERY = 200
MAX_SONG = 500_000_000
MAX_NAME = 200
# What each address expects.
FIELDS = {
    "/api/downloads": ("url", str), "/api/login": ("password", str),
    "/api/favorites": ("changes", dict), "/api/names": ("song", dict),
}
# Unfinished uploads start with this.
PART = ".upload-"
PRIVATE = ("api", "music", "cover")
AUDIO_TYPES = {".m4a": "audio/mp4", ".mp3": "audio/mpeg"}


def is_readable(name: str) -> bool:
    """False for names from old systems that are not UTF-8. They fit neither into an address nor into JSON."""
    try:
        return bool(name.encode())
    except UnicodeEncodeError:
        return False


def list_songs(music: Path) -> list[dict]:
    songs = []
    for path in sorted(music.iterdir()):
        if path.is_file() and path.suffix.lower() in AUDIO_TYPES and is_readable(path.name):
            artist, dash, title = path.stem.partition(" - ")
            songs.append(
                {
                    "id": path.name,
                    "title": title if dash else path.stem,
                    "artist": artist if dash else "",
                    "size": path.stat().st_size,
                    "url": "/music/" + quote(path.name),
                    "cover": "/cover/" + quote(path.name),
                }
            )
    return songs


def is_song_name(name: str) -> bool:
    """Accepts only plain file names, so an upload cannot leave the music folder or hide in it."""
    return (
        is_readable(name) and len(name.encode()) <= 255 and min(name, default="\0") >= " " and not name.startswith(".")
        and not set(name) & set("/\\") and Path(name).suffix.lower() in AUDIO_TYPES
    )


def service_worker(source_page: Path | None = None) -> bytes:
    """Puts a hash of all app files into sw.js. Any change makes browsers install the new version."""
    digest = hashlib.sha256()
    for path in sorted(PUBLIC.iterdir()):
        digest.update(path.name.encode() + path.read_bytes())
    if source_page:
        digest.update(source_page.read_bytes())
    return (PUBLIC / "sw.js").read_bytes().replace(b"__VERSION__", digest.hexdigest()[:16].encode())


class Handler(SimpleHTTPRequestHandler):
    # Requests that never finish must not pile up.
    timeout = 60
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".webmanifest": "application/manifest+json",
        **AUDIO_TYPES,
    }

    def __init__(self, *args, music: Path, data: Path, downloads: Downloads, favorites: Favorites, names: Names,
                 login: Login | None, **kwargs):
        self.music = music
        self.data = data
        self.downloads = downloads
        self.source = downloads.source
        self.favorites = favorites
        self.names = names
        self.login = login
        super().__init__(*args, directory=str(PUBLIC), **kwargs)

    def parse_request(self) -> bool:
        # Checked here and not per method, so no method can be forgotten.
        if not super().parse_request():
            return False
        if self.command in ("GET", "HEAD"):
            # A phone may pause for longer while it loads a song.
            self.connection.settimeout(None)
        path = urlsplit(self.path).path
        # The app itself stays open: without a login it could neither be installed nor ask for the password.
        is_app = self.command in ("GET", "HEAD") and path.removeprefix("/").partition("/")[0] not in PRIVATE
        if not self.login or is_app or (self.command, path) == ("POST", "/api/login") or self.login.allows(self.headers):
            return True
        self.send_json(401, {"error": "The server asks for a password."})
        return False

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/songs":
            # The app asks for this whenever it opens, so whoever uses it stays logged in.
            self.send_body(200, "application/json", json.dumps(self.names.apply(list_songs(self.music))).encode(), self.session())
        elif path == "/api/downloads":
            self.send_json(200, self.downloads.status())
        elif path == "/api/search" and not self.downloads.enabled:
            self.refuse_loading()
        elif path == "/api/search":
            self.search(parse_qs(urlsplit(self.path).query).get("q", [""])[0].strip())
        elif path == "/sw.js":
            self.send_body(200, "text/javascript", service_worker(self.source and self.source.page))
        else:
            super().do_GET()

    def do_POST(self):
        path = urlsplit(self.path).path
        actions = self.source.actions if self.source else {}
        if path not in FIELDS and path not in actions:
            return self.send_json(404, {"error": "Not found."})
        # Other websites cannot send this type without permission, so they cannot start anything.
        if self.headers.get_content_type() != "application/json":
            return self.send_json(415, {"error": "Send the request as JSON."})
        if path not in ("/api/login", "/api/favorites", "/api/names") and not self.downloads.enabled:
            return self.refuse_loading()
        field, kind, action = actions.get(path) or (*FIELDS[path], None)
        if not field:
            return self.act(action)
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= MAX_BODY:
                return self.send_json(413, {"error": "The request is empty or too long."})
            value = json.loads(self.rfile.read(length))[field]
            if not isinstance(value, kind):
                raise TypeError
        except (ValueError, KeyError, TypeError):
            return self.send_json(400, {"error": "A field is missing or has the wrong type."})
        if path == "/api/login":
            return self.log_in(value)
        if path == "/api/favorites":
            return self.change_favorites(value)
        if path == "/api/names":
            return self.change_name(value)
        if action:
            return self.act(action, value)
        try:
            self.send_json(202, self.downloads.add(value))
        except ValueError as error:
            self.send_json(400, {"error": str(error)})

    def change_favorites(self, changes: dict):
        if not all(is_readable(name) and isinstance(on, bool) for name, on in changes.items()):
            return self.send_json(400, {"error": "A field is missing or has the wrong type."})
        try:
            self.send_json(200, self.favorites.change(changes))
        except (OSError, ValueError) as error:
            print(f"Saving the favorites failed: {error}", flush=True)
            self.send_json(500, {"error": "The server cannot save the favorites."})

    def change_name(self, song: dict):
        values = [song.get(key) for key in ("id", "title", "artist")]
        if not all(isinstance(value, str) for value in values) or not is_song_name(values[0]):
            return self.send_json(400, {"error": "A field is missing or has the wrong type."})
        name, title, artist = values[0], values[1].strip(), values[2].strip()
        if not is_readable(title) or not is_readable(artist or "-") or max(len(title), len(artist)) > MAX_NAME:
            return self.send_json(400, {"error": "The title is empty, or a name is too long."})
        try:
            self.names.change(name, title, artist)
        except (OSError, ValueError) as error:
            print(f"Saving the name of {name} failed: {error}", flush=True)
            return self.send_json(500, {"error": "The server cannot save the name."})
        self.send_json(200, {})

    def refuse_loading(self):
        self.send_json(403, {"error": "This server does not load songs."})

    def act(self, action, *value):
        try:
            action(*value)
        except OSError as error:
            print(f"Saving the setting failed: {error}", flush=True)
            return self.send_json(500, {"error": "The server cannot save the setting."})
        self.downloads.wake()
        self.send_json(200, {})

    def search(self, query: str):
        if not 0 < len(query) <= MAX_QUERY:
            return self.send_json(400, {"error": "The search text is empty or too long."})
        try:
            songs = self.source.search(query)
        except (OSError, ValueError) as error:
            print(f"Search failed: {error}", flush=True)
            return self.send_json(502, {"error": "The search does not answer. You can still load songs with a link."})
        self.send_json(200, songs)

    def log_in(self, password: str):
        if self.login and not self.login.check(password.encode(errors="replace")):
            return self.send_json(401, {"error": "Wrong password."})
        self.send_body(200, "application/json", b"{}", self.session())

    def session(self) -> dict:
        https = self.headers.get("X-Forwarded-Proto") == "https"
        return {"Set-Cookie": self.login.cookie(https)} if self.login else {}

    def do_DELETE(self):
        kind, _, name = urlsplit(self.path).path.removeprefix("/api/").partition("/")
        if kind == "songs":
            return self.delete_song(unquote(name))
        found = kind == "downloads" and self.downloads.remove(name)
        self.send_json(200 if found else 404, {})

    def delete_song(self, name: str):
        song = self.find_song(name)
        if not song:
            return self.send_json(404, {"error": "The song is no longer on the server."})
        try:
            song.unlink()
        except OSError as error:
            print(f"Deleting {name} failed: {error}", flush=True)
            return self.send_json(500, {"error": "The server is not allowed to delete this song. Check the permissions of the music folder."})
        self.send_json(200, {})

    # Needs no check of the type: browsers ask before another website may send a PUT, and nobody here allows it.
    def do_PUT(self):
        kind, _, name = urlsplit(self.path).path.removeprefix("/api/").partition("/")
        if kind != "songs":
            return self.send_json(404, {"error": "Not found."})
        name = unquote(name)
        if not is_song_name(name):
            return self.send_json(400, {"error": "The server only takes M4A and MP3 files with a valid name."})
        length = self.headers.get("Content-Length", "")
        if not (length.isascii() and length.isdigit()) or not 0 < int(length) <= MAX_SONG:
            return self.send_json(413, {"error": "The file is empty or too large."})
        self.unread = int(length)
        # Hidden from the song list until it is complete.
        part = self.music / f"{PART}{uuid.uuid4().hex}"
        try:
            if not self.receive(part):
                return self.send_json(400, {"error": "The file did not arrive completely."})
            if not store(part, self.music / name):
                return self.send_json(409, {"error": "The song is already on the server."})
        except OSError as error:
            print(f"Saving {name} failed: {error}", flush=True)
            # An answer in the middle of the upload would look like a lost connection on the device.
            for _ in self.chunks():
                pass
            return self.send_json(500, {"error": "The server cannot save the song. Check the free space and the permissions of the music folder."})
        finally:
            part.unlink(missing_ok=True)
        self.send_json(201, {})

    def chunks(self):
        while self.unread:
            try:
                chunk = self.rfile.read(min(self.unread, 1 << 16))
            except (TimeoutError, ConnectionError):
                return
            if not chunk:
                return
            self.unread -= len(chunk)
            yield chunk

    def receive(self, part: Path) -> bool:
        with part.open("xb") as file:
            for chunk in self.chunks():
                file.write(chunk)
        return not self.unread

    def find_song(self, name: str) -> Path | None:
        # Only names the song list offers are touched, so "../" cannot escape.
        return self.music / name if name in {song["id"] for song in list_songs(self.music)} else None

    def send_json(self, status: int, value):
        self.send_body(status, "application/json", json.dumps(value).encode())

    def send_body(self, status: int, content_type: str, body: bytes, headers: dict | None = None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def translate_path(self, path):
        if urlsplit(path).path == "/source.js" and self.source and self.source.page:
            return str(self.source.page)
        kind, _, name = urlsplit(path).path.removeprefix("/").partition("/")
        if kind not in ("music", "cover"):
            return super().translate_path(path)
        song = self.find_song(unquote(name))
        if not song:
            return str(PUBLIC / "missing")
        if kind == "cover":
            song = cover_for(song, self.data / "covers") or PUBLIC / "missing"
        return str(song)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        # No other website may show the app in a frame and catch taps on it.
        self.send_header("Content-Security-Policy", "frame-ancestors 'none'")
        super().end_headers()


class Server(ThreadingHTTPServer):
    # The app loads all of its files at once. With the default of 5, some connections would wait for a second or more.
    request_queue_size = 128


def make_server(
    host: str, port: int, music: Path, data: Path, downloads: Downloads, login: Login | None = None
) -> Server:
    return Server((host, port), partial(
        Handler, music=music, data=data, downloads=downloads, favorites=Favorites(data), names=Names(data),
        login=login,
    ))


if __name__ == "__main__":
    here = Path(__file__).parent
    music_dir = Path(os.environ.get("MUSIC_DIR", here / "music"))
    data_dir = Path(os.environ.get("DATA_DIR", here / "data"))
    data_dir.mkdir(exist_ok=True)
    downloads = Downloads(music_dir, load_source(data_dir))
    password = os.environ.get("APP_PASSWORD", "")
    if not password:
        print("APP_PASSWORD is not set: everyone who can reach this server can load and delete songs", flush=True)
    server = make_server(
        os.environ.get("HOST", "127.0.0.1"), int(os.environ.get("PORT", "8420")), music_dir, data_dir, downloads,
        Login(password, data_dir) if password else None,
    )
    # Left over when the server stopped during an upload.
    for part in music_dir.glob(f"{PART}*"):
        try:
            part.unlink()
        except OSError as error:
            print(f"Could not delete {part}: {error}", flush=True)
    downloads.start()
    print(f"Serving {music_dir} on http://{server.server_address[0]}:{server.server_port}", flush=True)
    server.serve_forever()
