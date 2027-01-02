"""Liest und schreibt Titel und Interpret in den Metadaten der Audiodateien."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import mutagen
from mutagen.flac import FLAC, Picture
from mutagen.id3 import APIC, ID3, TALB, TIT2, TPE1
from mutagen.mp4 import MP4Cover, MP4Tags

from naming import TrackNames

ID3_KEYS = {"title": "TIT2", "artist": "TPE1", "album": "TALB"}
ID3_FRAMES = {"TIT2": TIT2, "TPE1": TPE1, "TALB": TALB}
MP4_KEYS = {"title": "\xa9nam", "artist": "\xa9ART", "album": "\xa9alb"}

#: ID3v2.3 verstehen auch ältere CDJs. Nur Dateien, die schon v2.4 nutzen, bleiben dabei.
DEFAULT_ID3_VERSION = 3

ENCODING_UTF8 = 3

ID3_COVER_KEY = "APIC"
MP4_COVER_KEY = "covr"
COVER_MIME_TYPE = "image/jpeg"

#: Kennung für das Cover auf der Vorderseite in ID3 und FLAC
FRONT_COVER = 3


@dataclass(frozen=True)
class FileTags:
    title: str | None = None
    artist: str | None = None
    album: str | None = None


def read_file_tags(path: Path) -> FileTags:
    audio = _open(path)
    if audio is None or audio.tags is None:
        return FileTags()
    return FileTags(**{field: _read(audio.tags, field) for field in ID3_KEYS})


def write_file_tags(path: Path, names: TrackNames) -> TrackNames | None:
    """Schreibt die Namen und liefert die vorherigen. None, wenn die Datei keine Tags erlaubt."""
    audio = _open(path)
    if audio is None:
        return None
    id3_version = _id3_version(audio.tags)
    if audio.tags is None:
        audio.add_tags()

    previous = TrackNames(_read(audio.tags, "title"), _read(audio.tags, "artist"))
    if previous == names:
        return previous
    _write(audio.tags, "title", names.title)
    _write(audio.tags, "artist", names.artist)
    _save(audio, id3_version)
    return previous


def has_cover(path: Path) -> bool:
    audio = _open(path)
    if isinstance(audio, FLAC):
        return bool(audio.pictures)
    if audio is None or audio.tags is None:
        return False
    if isinstance(audio.tags, ID3):
        return bool(audio.tags.getall(ID3_COVER_KEY))
    return bool(audio.tags.get(MP4_COVER_KEY))


def write_cover(path: Path, jpeg: bytes | None) -> None:
    """Schreibt das Cover in die Datei. None entfernt es."""
    audio = _open(path)
    if audio is None:
        raise ValueError(f"Datei kann kein Cover aufnehmen: {path.name}")
    id3_version = _id3_version(audio.tags)
    if audio.tags is None:
        audio.add_tags()
    _set_cover(audio, jpeg)
    _save(audio, id3_version)


def _set_cover(audio: mutagen.FileType, jpeg: bytes | None) -> None:
    if isinstance(audio, FLAC):
        audio.clear_pictures()
        if jpeg:
            picture = Picture()
            picture.type, picture.mime, picture.data = FRONT_COVER, COVER_MIME_TYPE, jpeg
            audio.add_picture(picture)
        return
    if isinstance(audio.tags, ID3):
        audio.tags.delall(ID3_COVER_KEY)
        if jpeg:
            # Ohne Beschreibung, da ältere Geräte sie in UTF-8 nicht lesen können.
            audio.tags.add(APIC(encoding=0, mime=COVER_MIME_TYPE, type=FRONT_COVER, desc="", data=jpeg))
        return
    if not isinstance(audio.tags, MP4Tags):
        raise ValueError("Dateiformat unterstützt kein Cover")
    audio.tags.pop(MP4_COVER_KEY, None)
    if jpeg:
        audio.tags[MP4_COVER_KEY] = [MP4Cover(jpeg, MP4Cover.FORMAT_JPEG)]


def _save(audio: mutagen.FileType, id3_version: int) -> None:
    if not isinstance(audio.tags, ID3):
        audio.save()
        return
    if id3_version == DEFAULT_ID3_VERSION:
        audio.tags.update_to_v23()
    audio.save(v2_version=id3_version)


def _open(path: Path) -> mutagen.FileType | None:
    """Liefert None für unlesbare Dateien, damit weder Scan noch Einsortieren daran scheitern."""
    try:
        return mutagen.File(path)
    except (mutagen.MutagenError, OSError):
        return None


def _id3_version(tags) -> int:
    if isinstance(tags, ID3) and tags.version >= (2, 4, 0):
        return 4
    return DEFAULT_ID3_VERSION


def _read(tags, field: str) -> str | None:
    if isinstance(tags, ID3):
        frame = tags.get(ID3_KEYS[field])
        values = frame.text if frame else []
    elif isinstance(tags, MP4Tags):
        values = tags.get(MP4_KEYS[field], [])
    else:
        values = tags.get(field, [])
    return ", ".join(str(value) for value in values) or None


def _write(tags, field: str, value: str | None) -> None:
    if isinstance(tags, ID3):
        key = ID3_KEYS[field]
        tags.delall(key)
        if value:
            tags.add(ID3_FRAMES[key](encoding=ENCODING_UTF8, text=[value]))
        return

    key = MP4_KEYS[field] if isinstance(tags, MP4Tags) else field
    if value:
        tags[key] = [value]
        return
    if key in tags:
        del tags[key]
