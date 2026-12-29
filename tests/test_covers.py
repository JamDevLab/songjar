import os
import struct
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from covers import cover_for, read_cover

JPEG = b"\xff\xd8\xff\xe0 picture \xff\x01"
PNG = b"\x89PNG picture"


def safe(number):
    return bytes(number >> shift & 127 for shift in (21, 14, 7, 0))


def id3(version, frames, flags=0):
    return b"ID3" + bytes([version, 0, flags]) + safe(len(frames)) + frames + b"\xff\xfb music"


def frame(name, body, size=None, flags=b"\0\0"):
    return name + (size or len(body).to_bytes(4)) + flags + body


def atom(kind, body):
    return struct.pack(">I4s", len(body) + 8, kind) + body


def mp4(picture):
    ilst = atom(b"ilst", atom(b"\xa9nam", atom(b"data", bytes(8) + b"Title")) + atom(b"covr", atom(b"data", bytes(8) + picture)))
    moov = atom(b"moov", atom(b"mvhd", bytes(20)) + atom(b"udta", atom(b"meta", bytes(4) + atom(b"hdlr", bytes(9)) + ilst)))
    return atom(b"ftyp", b"M4A ") + struct.pack(">I4sQ", 1, b"mdat", 21) + b"music" + moov


class CoversTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)

    def read(self, content):
        song = self.folder / "song"
        song.write_bytes(content)
        return read_cover(song)

    def test_reads_every_kind_of_tag(self):
        title = frame(b"TIT2", b"\0Title")
        apic = b"\0image/jpeg\0\x03Front\0" + JPEG
        wide = b"\x01image/png\0\x03" + "\ufeffĀ".encode("utf-16-le") + b"\0\0" + PNG
        stuffed = apic.replace(b"\xff", b"\xff\0")
        songs = {
            "mp4": (mp4(JPEG), JPEG),
            "2.2": (id3(2, b"PIC" + len(b"\0PNG\x03\0" + PNG).to_bytes(3) + b"\0PNG\x03\0" + PNG), PNG),
            "2.3": (id3(3, title + frame(b"APIC", apic) + bytes(50)), JPEG),
            "2.3 UTF-16": (id3(3, title + frame(b"APIC", wide)), PNG),
            "2.3 extended header": (id3(3, (6).to_bytes(4) + bytes(6) + frame(b"APIC", apic), 0x40), JPEG),
            "2.4": (id3(4, frame(b"TIT2", b"\0" + b"x" * 200, safe(201)) + frame(b"APIC", apic, safe(len(apic)))), JPEG),
            "2.4 unsynchronized": (id3(4, frame(b"APIC", safe(len(apic)) + stuffed, safe(len(stuffed) + 4), b"\0\x03")), JPEG),
        }
        for name, (content, picture) in songs.items():
            with self.subTest(name):
                self.assertEqual(self.read(content), picture)

    def test_songs_without_a_usable_cover(self):
        whole = [mp4(JPEG), id3(3, frame(b"APIC", b"\x01image/png\0\x03\0\0" + PNG))]
        songs = [b"", b"\xff\xfb music", atom(b"moov", b""), bytes(100), b"ID3", id3(3, frame(b"APIC", b"\0a/b\0\x03\0<html>")),
                 mp4(b"<svg>")]
        for content in songs:
            with self.subTest(content):
                self.assertIsNone(self.read(content))
        for content in whole:
            for length in range(len(content)):
                self.read(content[:length])  # must not fail

    def test_remembers_covers(self):
        song, cache = self.folder / "song", self.folder / "covers"
        song.write_bytes(mp4(JPEG))
        self.assertEqual(cover_for(song, cache).read_bytes(), JPEG)
        song.write_bytes(b"no cover")
        os.utime(song, (0, 0))
        self.assertIsNone(cover_for(song, cache))
        self.assertIsNone(cover_for(song, cache))
        self.assertEqual(len(list(cache.iterdir())), 2)


if __name__ == "__main__":
    unittest.main()
