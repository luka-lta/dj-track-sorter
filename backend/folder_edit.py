"""Liest bereits sortierte Ordner ein und ändert dort Namen und Genre."""
from __future__ import annotations

import unicodedata
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

from insights import AUDIO_EXTENSIONS, load_clean_names, load_known_tags
from naming import TrackNames, to_file_name
from sorter import genre_from_content


@dataclass(frozen=True)
class TrackEdit:
    track: Path
    names: TrackNames
    #: Dateiname ohne Endung
    file_stem: str
    #: None, wenn das Genre bleibt wie es ist
    genre: str | None

    @classmethod
    def parse(cls, raw: dict, known_genres: set[str]) -> TrackEdit:
        track = Path(raw["track_path"])
        file_stem = _to_text(raw["file_stem"])
        genre = raw.get("genre")
        if not file_stem:
            raise ValueError(f"Dateiname fehlt: {track.name}")
        if genre is not None and genre not in known_genres:
            raise ValueError(f"Unbekanntes Genre: {genre}")
        return cls(track, TrackNames(_to_text(raw["title"]), _to_text(raw["artist"])), file_stem, genre)


def list_folder_tracks(folder: Path, excluded: Path | None = None) -> list[Path]:
    """Audiodateien samt Unterordnern. Der Eingang hat eine eigene Ansicht und wird ausgelassen."""
    is_excluding = excluded is not None and excluded != folder
    return sorted(
        path for path in folder.rglob("*")
        if path.suffix.lower() in AUDIO_EXTENSIONS and not path.name.startswith("._") and path.is_file()
        and not (is_excluding and path.is_relative_to(excluded))
    )


def list_folders(dj_root: Path, neu_dir: Path) -> list[dict]:
    """Ordner direkt im Musikordner, die Tracks enthalten."""
    if not dj_root.is_dir():
        return []
    folders = sorted(
        path for path in dj_root.iterdir()
        if path.is_dir() and path != neu_dir and not path.name.startswith(".")
    )
    counted = [(folder, len(list_folder_tracks(folder, neu_dir))) for folder in folders]
    return [{"path": str(folder), "name": folder.name, "track_count": count} for folder, count in counted if count]


def suggest_names(tracks: list[Path], content_lookup: dict[str, object]) -> dict[Path, dict]:
    """Aufgeräumte Namen je Track. Dateinamen, die im Ordner schon vergeben sind, werden nicht vorgeschlagen."""
    taken: dict[Path, set[str]] = defaultdict(set)
    for folder in {track.parent for track in tracks}:
        taken[folder] = {_file_key(path.name) for path in folder.iterdir()}

    suggestions: dict[Path, dict] = {}
    for track in tracks:
        names = load_clean_names(track, content_lookup.get(str(track.resolve())))
        file_name = _free_file_name(track, names, taken[track.parent])
        taken[track.parent].add(_file_key(file_name))
        suggestions[track] = {
            "title": names.title, "artist": names.artist, "file_stem": file_name.removesuffix(track.suffix),
        }
    return suggestions


def build_edit_plan(
    edits: list[TrackEdit], content_lookup: dict[str, object], known_genres: set[str], dj_root: Path,
) -> list[dict]:
    """Plan für `sorter.execute_plan`. Ein neues Genre verschiebt den Track in dessen Ordner."""
    plan: list[dict] = []
    for edit in edits:
        content = content_lookup.get(str(edit.track.resolve()))
        detected_genre = genre_from_content(content, known_genres) if content else None
        has_new_genre = edit.genre is not None and edit.genre != detected_genre
        tags = load_known_tags(edit.track, content)
        has_new_names = edit.names != TrackNames(_to_text(tags.title), _to_text(tags.artist))
        folder = dj_root / edit.genre if has_new_genre else edit.track.parent
        plan.append({
            "track_name": edit.track.name,
            "track_path": str(edit.track),
            "genre": edit.genre,
            "source": "user",
            "write_mytag": has_new_genre and content is not None,
            "previous_genre": detected_genre if has_new_genre else None,
            "target_path": str(folder / _target_file_name(edit)),
            "warnings": [],
            "_content": content,
            "_names": edit.names if has_new_names else None,
        })
    return plan


def _target_file_name(edit: TrackEdit) -> str:
    # Ein unveränderter Name bleibt exakt erhalten, auch wenn er Sonderzeichen enthält.
    if _is_same_name(edit.file_stem, edit.track.stem.strip()):
        return edit.track.name
    return to_file_name(TrackNames(edit.file_stem, None), edit.track)


def _free_file_name(track: Path, names: TrackNames, taken: set[str]) -> str:
    for with_artist in (False, True):
        file_name = to_file_name(names, track, with_artist)
        if _is_same_name(file_name, track.name):
            return track.name
        # Nur die Groß- und Kleinschreibung zu ändern kollidiert mit keiner anderen Datei.
        if _file_key(file_name) == _file_key(track.name) or _file_key(file_name) not in taken:
            return file_name
    return track.name


def _is_same_name(first: str, second: str) -> bool:
    """macOS liefert Umlaute teils zerlegt, das ist kein Unterschied."""
    return unicodedata.normalize("NFC", first) == unicodedata.normalize("NFC", second)


def _file_key(name: str) -> str:
    return unicodedata.normalize("NFC", name).casefold()


def _to_text(value: str | None) -> str | None:
    return (value or "").strip() or None
