from __future__ import annotations

import datetime
import shutil
from pathlib import Path

#: Anzahl der Datenbank-Backups, die aufbewahrt werden.
MAX_BACKUPS = 10

#: Die WAL-Datei gehört zum Datenbankstand und muss zusammen mit master.db gesichert werden.
BACKUP_FILES = ("master.db", "master.db-wal", "masterPlaylists6.xml")


class DbLockedError(Exception):
    """rekordbox database could not be opened (likely rekordbox is still running)."""


def open_db():
    from pyrekordbox import Rekordbox6Database

    try:
        return Rekordbox6Database()
    except Exception as e:
        raise DbLockedError(str(e)) from e


def is_rekordbox_running() -> bool:
    from pyrekordbox.utils import get_rekordbox_pid

    return bool(get_rekordbox_pid())


def backup_db(db_directory: Path, backup_root: Path, max_backups: int = MAX_BACKUPS) -> Path:
    """Sichert die rekordbox-Datenbank und löscht die ältesten Backups über dem Limit."""
    timestamp = datetime.datetime.now().strftime("%Y-%m-%d_%H-%M-%S-%f")
    backup_dir = backup_root / timestamp
    backup_dir.mkdir(parents=True)
    for name in BACKUP_FILES:
        source = db_directory / name
        if source.exists():
            shutil.copy2(source, backup_dir / name)

    backups = sorted(p for p in backup_root.iterdir() if p.is_dir())
    for outdated in backups[:-max_backups]:
        shutil.rmtree(outdated)
    return backup_dir


def build_content_lookup(rb_db) -> dict[str, object]:
    lookup: dict[str, object] = {}
    for content in rb_db.get_content():
        try:
            path = str(Path(content.FolderPath).resolve())
        except Exception:
            continue
        lookup[path] = content
    return lookup


def load_genre_mytags(rb_db, category_name: str = "Genre") -> list[str]:
    """Liest alle MyTag-Werte aus der MyTag-Kategorie mit dem gegebenen Namen."""
    category = next(iter(rb_db.get_my_tag(Name=category_name)), None)
    if category is None:
        return []
    return sorted(child.Name for child in category.Children)
