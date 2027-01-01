"""Metadaten, Genre-Vorschläge und Duplikat-Erkennung für neue Tracks."""
from __future__ import annotations

import re
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path

from file_tags import FileTags, read_file_tags
from naming import TrackNames, clean_names, to_file_name
from quality import load_quality

AUDIO_EXTENSIONS = {".mp3", ".m4a", ".mp4", ".flac", ".wav", ".aiff", ".aif"}

#: rekordbox speichert BPM als Ganzzahl mit zwei Nachkommastellen (15500 = 155.0).
BPM_FACTOR = 100

#: Größerer Längenunterschied bedeutet eine andere Version, kein Duplikat.
MAX_DUPLICATE_LENGTH_DIFFERENCE_SECONDS = 5

#: Mindestanteil, den ein Genre bei einem Artist oder Label haben muss.
MIN_SUGGESTION_SHARE = 0.6

#: Labels sind weniger eindeutig als Artists und brauchen daher mehr Belege.
MIN_ARTIST_TRACKS = 1
MIN_LABEL_TRACKS = 2


#: Tonarten im Quintenzirkel, beginnend bei 1A beziehungsweise 1B.
CAMELOT_MINOR = ("Abm", "Ebm", "Bbm", "Fm", "Cm", "Gm", "Dm", "Am", "Em", "Bm", "F#m", "Dbm")
CAMELOT_MAJOR = ("B", "F#", "Db", "Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E")
ENHARMONIC_NAMES = {"G#": "Ab", "D#": "Eb", "A#": "Bb", "Gb": "F#", "C#": "Db"}
CAMELOT_KEYS = {
    name: f"{number}{letter}"
    for names, letter in ((CAMELOT_MINOR, "A"), (CAMELOT_MAJOR, "B"))
    for number, name in enumerate(names, start=1)
}


def to_camelot(key: str | None) -> str | None:
    """Vereinheitlicht Tonarten, da rekordbox je nach Quelle "Em" oder "9A" speichert."""
    if not key:
        return None
    root = key.removesuffix("m")
    name = ENHARMONIC_NAMES.get(root, root) + key[len(root):]
    return CAMELOT_KEYS.get(name, key)


def list_audio_files(directory: Path) -> list[Path]:
    if not directory.exists():
        return []
    return sorted(
        p for p in directory.iterdir()
        if p.is_file() and p.suffix.lower() in AUDIO_EXTENSIONS and not p.name.startswith("._")
    )


def load_clean_names(track: Path, content) -> TrackNames:
    """Interpret und Titel aus rekordbox, ersatzweise aus der Datei oder ihrem Namen."""
    tags = load_known_tags(track, content)
    return clean_names(track.stem, tags.title, tags.artist)


def load_known_tags(track: Path, content) -> FileTags:
    if content is None:
        return read_file_tags(track)
    return FileTags(content.Title or None, content.ArtistName or None, content.AlbumName or None)


def track_metadata(track: Path, content, share_directory: Path | None, is_cleaning: bool) -> dict:
    tags = load_known_tags(track, content)
    names = clean_names(track.stem, tags.title, tags.artist) if is_cleaning else tags
    quality = load_quality(track, content.BitRate if content else None)
    texts = {
        "title": names.title, "artist": names.artist, "album": tags.album,
        "bitrate": quality.bitrate, "is_low_quality": quality.is_low,
    }
    if content is None:
        return {
            **texts, "content_id": None, "bpm": None,
            "key": None, "duration": None, "artwork_path": None,
        }
    return {
        **texts,
        "content_id": content.ID,
        "bpm": content.BPM / BPM_FACTOR if content.BPM else None,
        "key": to_camelot(content.Key.ScaleName) if content.Key else None,
        "duration": content.Length or None,
        "artwork_path": _artwork_path(content, share_directory),
    }


def _artwork_path(content, share_directory: Path | None) -> str | None:
    if not content.ImagePath or share_directory is None:
        return None
    path = share_directory / content.ImagePath.strip("\\/")
    return str(path) if path.is_file() else None


def load_waveform(rb_db, content_id: str) -> list[int] | None:
    """Liest die Vorschau-Waveform (Höhen von 0 bis 31), die rekordbox bei der Analyse erzeugt."""
    from pyrekordbox.anlz import AnlzFile

    content = rb_db.get_content(ID=content_id)
    if content is None or not content.AnalysisDataPath:
        return None
    path = rb_db.share_directory / content.AnalysisDataPath.strip("\\/")
    if not path.is_file():
        return None
    analysis = AnlzFile.parse_file(path)
    if "PWAV" not in analysis.tag_types:
        return None
    heights, _ = analysis.get("PWAV")
    return [int(height) for height in heights]


@dataclass
class GenreSuggester:
    """Schlägt Genres anhand der bereits getaggten Tracks desselben Artists oder Labels vor."""

    artists: dict[str, Counter] = field(default_factory=lambda: defaultdict(Counter))
    labels: dict[str, Counter] = field(default_factory=lambda: defaultdict(Counter))

    def add(self, artist_id: str | None, label_id: str | None, genre: str) -> None:
        if artist_id:
            self.artists[artist_id][genre] += 1
        if label_id:
            self.labels[label_id][genre] += 1

    def suggest(self, artist_id: str | None, label_id: str | None) -> dict | None:
        by_artist = self._pick(self.artists.get(artist_id), MIN_ARTIST_TRACKS, "Artist")
        return by_artist or self._pick(self.labels.get(label_id), MIN_LABEL_TRACKS, "Label")

    @staticmethod
    def _pick(counts: Counter | None, min_tracks: int, origin: str) -> dict | None:
        if not counts:
            return None
        total = sum(counts.values())
        genre, count = counts.most_common(1)[0]
        if total < min_tracks or count / total < MIN_SUGGESTION_SHARE:
            return None
        return {"genre": genre, "reason": f"{count} von {total} Tracks vom selben {origin}"}


def load_genre_suggester(rb_db, known_genres: set[str]) -> GenreSuggester:
    from pyrekordbox.db6.tables import DjmdContent, DjmdMyTag, DjmdSongMyTag

    rows = (
        rb_db.query(DjmdContent.ArtistID, DjmdContent.LabelID, DjmdMyTag.Name)
        .join(DjmdSongMyTag, DjmdSongMyTag.ContentID == DjmdContent.ID)
        .join(DjmdMyTag, DjmdMyTag.ID == DjmdSongMyTag.MyTagID)
        .filter(DjmdMyTag.Name.in_(known_genres))
    )
    suggester = GenreSuggester()
    for artist_id, label_id, genre in rows:
        suggester.add(artist_id, label_id, genre)
    return suggester


def normalize_name(name: str) -> str:
    """Vereinheitlicht Titel, sodass nur inhaltliche Unterschiede übrig bleiben."""
    text = unicodedata.normalize("NFKD", name).casefold()
    text = re.sub(r"^\d{1,3}\s*[._-]\s*", "", text)
    text = re.sub(r"\s*\(\d\)$", "", text)
    text = text.replace("original mix", "")
    return "".join(char for char in text if char.isalnum())


@dataclass(frozen=True)
class KnownTrack:
    path: str
    length: int | None


class DuplicateIndex:
    def __init__(self) -> None:
        self._tracks: dict[str, dict[str, KnownTrack]] = defaultdict(dict)

    def add(self, path: Path, artist: str | None, title: str | None, length: int | None) -> None:
        for key in self._keys(path, artist, title):
            known = self._tracks[key].get(str(path))
            if known is None or known.length is None:
                self._tracks[key][str(path)] = KnownTrack(str(path), length)

    def find(self, path: Path, artist: str | None, title: str | None, length: int | None) -> list[str]:
        candidates: dict[str, KnownTrack] = {}
        for key in self._keys(path, artist, title):
            candidates.update(self._tracks.get(key, {}))
        return sorted(
            c.path for c in candidates.values()
            if c.path != str(path) and self._is_same_length(c.length, length) and Path(c.path).exists()
        )

    @staticmethod
    def _keys(path: Path, artist: str | None, title: str | None) -> set[str]:
        names = clean_names(path.stem, title, artist)
        stem_key = normalize_name(path.stem)
        if not names.artist or not names.title:
            return {stem_key} - {""}
        # Der Titel allein ist kein Beleg, da verschiedene Artists gleichnamige Tracks haben.
        keys = {stem_key, normalize_name(f"{names.artist} {names.title}")}
        return keys - {"", normalize_name(to_file_name(names, path).removesuffix(path.suffix))}

    @staticmethod
    def _is_same_length(first: int | None, second: int | None) -> bool:
        if not first or not second:
            return True
        return abs(first - second) <= MAX_DUPLICATE_LENGTH_DIFFERENCE_SECONDS


def load_duplicate_index(rb_db, dj_root: Path, neu_dir: Path) -> DuplicateIndex:
    from pyrekordbox.db6.tables import DjmdArtist, DjmdContent

    index = DuplicateIndex()
    rows = (
        rb_db.query(DjmdContent.FolderPath, DjmdContent.Title, DjmdContent.Length, DjmdArtist.Name)
        .outerjoin(DjmdArtist, DjmdArtist.ID == DjmdContent.ArtistID)
    )
    for folder_path, title, length, artist in rows:
        if folder_path:
            index.add(Path(folder_path).resolve(), artist, title, length)

    for directory in {dj_root, neu_dir}:
        for path in directory.rglob("*") if directory.exists() else []:
            if path.suffix.lower() in AUDIO_EXTENSIONS and not path.name.startswith("._"):
                index.add(path.resolve(), None, None, None)
    return index
