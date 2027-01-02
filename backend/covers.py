"""Findet Tracks ohne Cover und wählt aus Suchergebnissen das passende aus."""
from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

from insights import normalize_name
from naming import TrackNames, split_artists

JPEG_MAGIC = b"\xff\xd8\xff"

BRACKETS = re.compile(r"[(\[]([^)\]]*)[)\]]")
FEATURING = re.compile(r"^(?:feat|ft|featuring|with)\b", re.IGNORECASE)

#: Diese Fassungen erscheinen mit demselben Cover wie das Original.
NEUTRAL_VERSION_WORDS = re.compile(r"\b(?:original|extended|radio|club|mix|edit|version)\b", re.IGNORECASE)


@dataclass(frozen=True)
class Cover:
    """JPEG in den drei Größen, die rekordbox ablegt (500, 240 und 80 Pixel)."""

    large: bytes
    medium: bytes
    small: bytes

    @classmethod
    def load(cls, paths: dict[str, str]) -> Cover:
        images = {size: Path(paths[size]).read_bytes() for size in ("large", "medium", "small")}
        if not all(data.startswith(JPEG_MAGIC) for data in images.values()):
            raise ValueError("Cover ist kein JPEG")
        return cls(**images)


def to_query(names: TrackNames) -> str | None:
    """Suchbegriff ohne Fassung und weitere Interpreten. Ohne Interpret wären die Treffer beliebig."""
    artists = [artist for artist in split_artists(names.artist or "") if artist.strip()]
    title = _base_title(names.title or "")
    return f"{artists[0]} {title}" if artists and title else None


def find_match(names: TrackNames, results: list[dict]) -> dict | None:
    """Erster Treffer mit gleichem Interpreten und Titel, bevorzugt in derselben Fassung."""
    matches = [match for result in results if (match := _to_match(names, result))]
    return next((match for match in matches if match["is_exact"]), matches[0] if matches else None)


def _to_match(names: TrackNames, result: dict) -> dict | None:
    title = result.get("title") or ""
    artist = (result.get("artist") or {}).get("name") or ""
    album = result.get("album") or {}
    if not album.get("md5_image") or not _artist_keys(artist) & _artist_keys(names.artist or ""):
        return None
    if not _title_key(title) or _title_key(title) != _title_key(names.title or ""):
        return None
    return {
        "cover_id": album["md5_image"],
        "title": title,
        "artist": artist,
        "album": album.get("title"),
        "is_exact": _version_key(title) == _version_key(names.title or ""),
    }


def _artist_keys(artist: str) -> set[str]:
    return {normalize_name(name) for name in split_artists(artist)} - {""}


def _base_title(title: str) -> str:
    return re.sub(r"\s+", " ", BRACKETS.sub(" ", title)).strip()


def _title_key(title: str) -> str:
    return normalize_name(_base_title(title))


def _version_key(title: str) -> str:
    versions = [text for text in BRACKETS.findall(title) if not FEATURING.match(text.strip())]
    return normalize_name(NEUTRAL_VERSION_WORDS.sub(" ", " ".join(versions)))
