"""Reads the cover embedded in a song and keeps a copy of it."""

import hashlib
import struct
import uuid
from pathlib import Path
from typing import BinaryIO

MAX_TAG = 32 << 20
IMAGES = (b"\xff\xd8\xff", b"\x89PNG", b"GIF8", b"RIFF")


def cover_for(song: Path, cache: Path) -> Path | None:
    key = hashlib.sha256(f"{song.name}\0{song.stat().st_mtime_ns}".encode()).hexdigest()
    target = cache / f"{key}.jpg"
    if not target.exists():
        cache.mkdir(parents=True, exist_ok=True)
        temporary = cache / f"{uuid.uuid4().hex}.tmp"
        # An empty file remembers that this song has no cover.
        temporary.write_bytes(read_cover(song) or b"")
        temporary.replace(target)
    return target if target.stat().st_size else None


def read_cover(song: Path) -> bytes | None:
    try:
        with song.open("rb") as file:
            image = id3_picture(file) if file.read(3) == b"ID3" else mp4_picture(file, song.stat().st_size)
    except (IndexError, ValueError, struct.error):
        return None  # damaged file
    return image if image and image.startswith(IMAGES) else None


def mp4_picture(file: BinaryIO, end: int) -> bytes | None:
    start = 0
    for wanted in (b"moov", b"udta", b"meta", b"ilst", b"covr", b"data"):
        while True:
            if start + 8 > end:
                return None
            file.seek(start)
            size, kind = struct.unpack(">I4s", file.read(8))
            header = 8
            if size == 1:
                size, header = int.from_bytes(file.read(8)), 16
            elif size == 0:
                size = end - start
            if size < header:
                return None
            if kind == wanted:
                break
            start += size
        end = min(end, start + size)
        # "meta" starts with a version, "data" with the type and language of its content.
        start += header + {b"meta": 4, b"data": 8}.get(kind, 0)
    file.seek(start)
    return file.read(min(max(end - start, 0), MAX_TAG))


def id3_picture(file: BinaryIO) -> bytes | None:
    version, _, flags = file.read(3)
    tag = file.read(min(syncsafe(file.read(4)), MAX_TAG))
    if flags & 0x80 and version < 4:
        tag = synchronized(tag)
    at = 0
    if flags & 0x40 and version > 2:
        at = syncsafe(tag[:4]) if version == 4 else 4 + int.from_bytes(tag[:4])
    letters, header = (3, 6) if version == 2 else (4, 10)
    # Zeros fill the rest of the tag.
    while at + header < len(tag) and tag[at]:
        name, size = tag[at:at + letters], tag[at + letters:at + 2 * letters]
        length = syncsafe(size) if version == 4 else int.from_bytes(size)
        if name in (b"APIC", b"PIC"):
            frame = tag[at + header:at + header + length]
            if version == 4:
                frame_flags = tag[at + 9]
                if frame_flags & 0x01:
                    frame = frame[4:]
                if frame_flags & 0x02:
                    frame = synchronized(frame)
            return picture_data(frame, version)
        at += header + length
    return None


def picture_data(frame: bytes, version: int) -> bytes:
    """Skips the encoding, the image format, the kind of picture and the description."""
    at = 5 if version == 2 else frame.index(0, 1) + 2
    if frame[0] in (0, 3):
        return frame[frame.index(0, at) + 1:]
    # Two bytes per character, so the end is a pair of zeros at an even distance.
    while frame[at] or frame[at + 1]:
        at += 2
    return frame[at + 2:]


def syncsafe(data: bytes) -> int:
    """Seven bits per byte, so that a size never looks like the start of music."""
    return data[0] << 21 | data[1] << 14 | data[2] << 7 | data[3]


def synchronized(data: bytes) -> bytes:
    return data.replace(b"\xff\x00", b"\xff")
