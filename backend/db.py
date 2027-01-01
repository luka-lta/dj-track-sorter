from __future__ import annotations

import datetime
import shutil
from pathlib import Path

#: Anzahl der Datenbank-Backups, die aufbewahrt werden.
MAX_BACKUPS = 10

#: Die WAL-Datei gehört zum Datenbankstand und muss zusammen mit master.db gesichert werden.
DB_FILE = "master.db"
WAL_FILES = ("master.db-wal", "master.db-shm")
BACKUP_FILES = (DB_FILE, "master.db-wal", "masterPlaylists6.xml")

#: Ordnername eines Backups
BACKUP_NAME_FORMAT = "%Y-%m-%d_%H-%M-%S-%f"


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


def backup_db(
    db_directory: Path, backup_root: Path, max_backups: int = MAX_BACKUPS, kept: Path | None = None,
) -> Path:
    """Sichert die rekordbox-Datenbank und löscht die ältesten Backups über dem Limit, außer `kept`."""
    timestamp = datetime.datetime.now().strftime(BACKUP_NAME_FORMAT)
    backup_dir = backup_root / timestamp
    backup_dir.mkdir(parents=True)
    for name in BACKUP_FILES:
        source = db_directory / name
        if source.exists():
            shutil.copy2(source, backup_dir / name)

    backups = sorted(p for p in backup_root.iterdir() if p.is_dir())
    for outdated in backups[:-max_backups]:
        if outdated != kept:
            shutil.rmtree(outdated)
    return backup_dir


def list_backups(backup_root: Path) -> list[dict]:
    """Vollständige Backups, das neueste zuerst."""
    if not backup_root.is_dir():
        return []
    backups = []
    for directory in sorted(backup_root.iterdir(), reverse=True):
        created_at = _parse_backup_name(directory.name)
        if created_at and (directory / DB_FILE).is_file():
            backups.append({"id": directory.name, "date": created_at.isoformat()})
    return backups


def _parse_backup_name(name: str) -> datetime.datetime | None:
    try:
        return datetime.datetime.strptime(name, BACKUP_NAME_FORMAT)
    except ValueError:
        return None


def restore_db(backup_dir: Path, db_directory: Path) -> None:
    """Ersetzt die Datenbank durch ein Backup. Es darf keine Verbindung mehr offen sein."""
    # Erst vollständig danebenlegen, damit ein Lesefehler die aktuelle Datenbank nicht beschädigt.
    copies = {}
    try:
        for name in BACKUP_FILES:
            if (backup_dir / name).exists():
                copies[name] = db_directory / f"{name}.restore"
                shutil.copy2(backup_dir / name, copies[name])
        # Gehören zum bisherigen Stand und würden ihn über die zurückgespielte Datenbank legen.
        for name in WAL_FILES:
            (db_directory / name).unlink(missing_ok=True)
        for name, copy in copies.items():
            copy.replace(db_directory / name)
    finally:
        for copy in copies.values():
            copy.unlink(missing_ok=True)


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
