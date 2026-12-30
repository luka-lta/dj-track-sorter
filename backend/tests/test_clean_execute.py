"""Einsortieren mit bereinigten Namen gegen eine echte rekordbox-Datenbankstruktur."""
import json
import struct

import pytest

from file_tags import FileTags, read_file_tags
from ipc import dispatch
from settings import save_settings
from test_file_tags import make_mp3

DIRTY = "Kobosil - BR3ATH3 (Extended Mix) [FREE DL].mp3"
CLEAN = "BR3ATH3 (Extended Mix).mp3"
OTHER_SECTION = struct.pack(">4sII", b"PXYZ", 12, 16) + b"\x01\x02\x03\x04"


def make_analysis(file_name: str) -> bytes:
    path = f"?/{file_name}\0".encode("utf-16-be")
    section = struct.pack(">4sIII", b"PPTH", 16, 16 + len(path), len(path)) + path
    body = section + OTHER_SECTION
    return struct.pack(">4sII", b"PMAI", 28, 28 + len(body)) + bytes(16) + body


@pytest.fixture
def dirty_track(library_fixture, monkeypatch):
    lib = library_fixture
    share = lib.db_dir / "share"
    folder = share / "PIONEER" / "USBANLZ" / "abc"
    folder.mkdir(parents=True)
    monkeypatch.setattr("pyrekordbox.Rekordbox6Database.share_directory", share)
    lib.analysis = folder / "ANLZ0000.DAT"
    lib.analysis.write_bytes(make_analysis(DIRTY))
    (folder / "ANLZ0000.3EX").write_bytes(b"\x81\xa9embedding")
    lib.add_artist("kanal", "Bats Music")
    path = lib.add_track(
        "c1", lib.neu_dir / DIRTY, "Schranz", Title=DIRTY.removesuffix(".mp3"), ArtistID="kanal",
        AnalysisDataPath="/PIONEER/USBANLZ/abc/ANLZ0000.DAT",
    )
    make_mp3(path)
    return path


def test_scan_shows_clean_names(library_fixture, dirty_track):
    track = dispatch("scan", {}, library_fixture.deps)["tracks"][0]

    assert (track["title"], track["artist"]) == ("BR3ATH3 (Extended Mix)", "Kobosil")


def test_execute_cleans_file_tags_rekordbox_and_analysis(library_fixture, dirty_track):
    lib = library_fixture

    dispatch("execute", {}, lib.deps)

    target = lib.dj_root / "Schranz" / CLEAN
    assert read_file_tags(target) == FileTags("BR3ATH3 (Extended Mix)", "Kobosil")
    assert lib.folder_path("c1") == target.as_posix()
    assert lib.names("c1") == ("BR3ATH3 (Extended Mix)", "Kobosil")
    assert lib.analysis.read_bytes() == make_analysis(CLEAN)


def test_undo_restores_names(library_fixture, dirty_track):
    lib = library_fixture
    dispatch("execute", {}, lib.deps)

    dispatch("undo", {}, lib.deps)

    assert read_file_tags(dirty_track) == FileTags()
    assert lib.names("c1") == (DIRTY.removesuffix(".mp3"), "Bats Music")
    assert lib.analysis.read_bytes() == make_analysis(DIRTY)


def test_failed_commit_restores_names(library_fixture, dirty_track, monkeypatch):
    lib = library_fixture
    lib.is_rekordbox_running = True
    monkeypatch.setattr("db.is_rekordbox_running", lambda: False)

    result = dispatch("execute", {}, lib.deps)["results"][0]

    assert result["status"] == "failed"
    assert read_file_tags(dirty_track) == FileTags()
    assert lib.names("c1") == (DIRTY.removesuffix(".mp3"), "Bats Music")
    assert lib.analysis.read_bytes() == make_analysis(DIRTY)


def test_execute_keeps_names_when_disabled(library_fixture, dirty_track):
    lib = library_fixture
    save_settings(lib.settings_path, {**json.loads(lib.settings_path.read_text()), "clean_names": False})

    dispatch("execute", {}, lib.deps)

    assert (lib.dj_root / "Schranz" / DIRTY).exists()
    assert lib.names("c1") == (DIRTY.removesuffix(".mp3"), "Bats Music")


def test_same_title_of_other_artist_gets_artist_in_file_name(library_fixture):
    lib = library_fixture
    lib.add_track("c1", lib.neu_dir / "KUKO - Forever.mp3", "Schranz")
    lib.add_track("c2", lib.neu_dir / "SHOGUN - Forever.mp3", "Schranz")

    results = dispatch("execute", {}, lib.deps)["results"]

    assert [result["status"] for result in results] == ["moved", "moved"]
    names = sorted(path.name for path in (lib.dj_root / "Schranz").iterdir())
    assert names == ["Forever.mp3", "SHOGUN - Forever.mp3"]


def test_same_track_twice_is_moved_once(library_fixture):
    lib = library_fixture
    lib.add_track("c1", lib.neu_dir / "KUKO - Forever [FREE DL].mp3", "Schranz")
    lib.add_track("c2", lib.neu_dir / "KUKO - Forever.mp3", "Schranz")

    results = dispatch("execute", {}, lib.deps)["results"]

    assert sorted(result["status"] for result in results) == ["moved", "skipped"]


def test_same_title_of_other_artist_is_no_duplicate(library_fixture):
    lib = library_fixture
    lib.add_artist("a1", "KUKO")
    lib.add_track("c1", lib.dj_root / "Schranz" / "Forever.mp3", Title="Forever", ArtistID="a1")
    lib.add_track("c2", lib.neu_dir / "SHOGUN - Forever.mp3")

    assert dispatch("scan", {}, lib.deps)["tracks"][0]["duplicates"] == []
