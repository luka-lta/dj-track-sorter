"""Backups der rekordbox-Datenbank auflisten und zurückspielen."""
import time

import pytest

import db
from ipc import IpcError, dispatch


def list_ids(lib) -> list[str]:
    return [backup["id"] for backup in dispatch("list_backups", {}, lib.deps)["backups"]]


@pytest.fixture
def edited_track(library_fixture):
    """Bearbeiteter Track, dessen Stand davor im einzigen Backup liegt."""
    lib = library_fixture
    path = lib.add_track("c1", lib.dj_root / "Schranz" / "a.mp3", Title="Alt")
    dispatch("edit_tracks", {"edits": [
        {"track_path": str(path), "title": "Neu", "artist": None, "file_stem": "a", "genre": None},
    ]}, lib.deps)
    return path


def test_list_backups_without_backups(library_fixture):
    assert list_ids(library_fixture) == []


def test_list_backups_ignores_other_folders(library_fixture, edited_track):
    root = library_fixture.settings_path.parent / "backups"
    (root / "eigene Notizen").mkdir()
    (root / "2026-01-01_12-00-00-000000").mkdir()

    assert len(list_ids(library_fixture)) == 1


def test_restore_brings_back_database_and_can_be_reverted(library_fixture, edited_track):
    lib = library_fixture
    backup_id = list_ids(lib)[0]
    assert lib.names("c1")[0] == "Neu"

    dispatch("restore_backup", {"id": backup_id}, lib.deps)
    assert lib.names("c1")[0] == "Alt"

    dispatch("restore_backup", {"id": list_ids(lib)[0]}, lib.deps)
    assert lib.names("c1")[0] == "Neu"


def test_restore_removes_newer_wal_files(tmp_path):
    backup, target = tmp_path / "backup", tmp_path / "rekordbox"
    backup.mkdir()
    target.mkdir()
    (backup / "master.db").write_bytes(b"alt")
    for name in ("master.db", "master.db-wal", "master.db-shm"):
        (target / name).write_bytes(b"neu")

    db.restore_db(backup, target)

    assert {path.name: path.read_bytes() for path in target.iterdir()} == {"master.db": b"alt"}


def test_restore_keeps_database_when_copy_fails(tmp_path, monkeypatch):
    backup, target = tmp_path / "backup", tmp_path / "rekordbox"
    backup.mkdir()
    target.mkdir()
    (backup / "master.db").write_bytes(b"alt")
    (target / "master.db").write_bytes(b"neu")
    (target / "master.db-wal").write_bytes(b"wal")

    def fail(*args):
        raise OSError("Festplatte voll")

    monkeypatch.setattr("db.shutil.copy2", fail)
    with pytest.raises(OSError):
        db.restore_db(backup, target)

    assert (target / "master.db").read_bytes() == b"neu"
    assert (target / "master.db-wal").read_bytes() == b"wal"


def test_safety_backup_does_not_delete_restored_backup(tmp_path):
    oldest = db.backup_db(tmp_path, tmp_path / "backups")
    time.sleep(0.05)

    db.backup_db(tmp_path, tmp_path / "backups", max_backups=1, kept=oldest)

    assert oldest.exists()


@pytest.mark.parametrize("backup_id", ["../../fremd", "", "2020-01-01_00-00-00-000000"])
def test_restore_rejects_unknown_backup(library_fixture, edited_track, backup_id):
    with pytest.raises(IpcError, match="gibt es nicht mehr"):
        dispatch("restore_backup", {"id": backup_id}, library_fixture.deps)


def test_restore_is_rejected_while_rekordbox_is_running(library_fixture, edited_track):
    library_fixture.is_rekordbox_running = True

    with pytest.raises(IpcError, match="rekordbox läuft"):
        dispatch("restore_backup", {"id": list_ids(library_fixture)[0]}, library_fixture.deps)
