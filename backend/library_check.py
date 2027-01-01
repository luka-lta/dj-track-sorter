"""Findet Probleme im Bestand. Ändert selbst nichts."""
from __future__ import annotations

from pathlib import Path

from file_tags import read_file_tags
from insights import AUDIO_EXTENSIONS, DuplicateIndex


def find_duplicate_groups(
    tracks: list[Path], content_lookup: dict[str, object], index: DuplicateIndex,
) -> list[list[Path]]:
    """Gruppen von Dateien mit demselben Track. Jede Datei steht in höchstens einer Gruppe."""
    groups: dict[Path, set[Path]] = {}
    for track in tracks:
        path = track.resolve()
        members = {path}
        for duplicate in _find_duplicates(path, content_lookup.get(str(path)), index):
            members |= groups.get(duplicate, {duplicate})
        members |= groups.get(path, set())
        for member in members:
            groups[member] = members

    unique = {id(members): _distinct_files(members) for members in groups.values()}
    return sorted((files for files in unique.values() if len(files) > 1), key=lambda files: files[0])


def _find_duplicates(path: Path, content, index: DuplicateIndex) -> list[Path]:
    if content is None:
        tags = read_file_tags(path)
        return [Path(found) for found in index.find(path, tags.artist, tags.title, None)]
    return [Path(found) for found in index.find(path, content.ArtistName, content.Title, content.Length)]


def _distinct_files(paths: set[Path]) -> list[Path]:
    """Dieselbe Datei kann unter verschiedenen Schreibweisen bekannt sein, etwa mit zerlegten Umlauten."""
    by_file = {}
    for path in sorted(paths):
        stat = path.stat()
        by_file.setdefault((stat.st_dev, stat.st_ino), path)
    return list(by_file.values())


def is_misplaced(track: Path, content, known_genres: set[str], dj_root: Path) -> bool:
    """Liegt im Ordner eines Genres, das der Track in rekordbox nicht hat."""
    if content is None:
        return False
    genres = {tag.MyTagName for tag in content.MyTags} & known_genres
    folder = track.relative_to(dj_root).parts[0]
    return bool(genres) and folder in known_genres and folder not in genres


def is_missing(content) -> bool:
    """Datei fehlt. Streaming-Tracks und nicht verbundene Laufwerke zählen nicht dazu."""
    path = Path(content.FolderPath or "")
    if not path.is_absolute() or path.suffix.lower() not in AUDIO_EXTENSIONS or path.exists():
        return False
    return _is_drive_connected(path)


def _is_drive_connected(path: Path) -> bool:
    if path.is_relative_to("/Volumes") and len(path.parts) > 3:
        return Path(*path.parts[:3]).exists()
    return Path(path.anchor).exists()
