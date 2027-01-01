"""Bereits sortierte Ordner einlesen und bearbeiten."""
import json
import unicodedata

import pytest

from file_tags import FileTags, read_file_tags
from ipc import IpcError, dispatch
from settings import save_settings
from test_clean_execute import make_analysis
from test_file_tags import make_mp3


def scan(lib, folder=None) -> list[dict]:
    return dispatch("scan_folder", {"folder": str(folder or lib.dj_root / "Schranz")}, lib.deps)["tracks"]


def make_edit(path, title="Forever", artist="KUKO", file_stem="Forever", genre=None) -> dict:
    return {"track_path": str(path), "title": title, "artist": artist, "file_stem": file_stem, "genre": genre}


def edit(lib, *edits) -> list[dict]:
    return dispatch("edit_tracks", {"edits": list(edits)}, lib.deps)["results"]


@pytest.fixture
def sorted_track(library_fixture):
    lib = library_fixture
    lib.add_artist("a1", "KUKO")
    return lib.add_track(
        "c1", lib.dj_root / "Schranz" / "KUKO - Forever [FREE DL].mp3", "Schranz", Title="Forever", ArtistID="a1",
    )


def file_names(folder) -> list[str]:
    return sorted(path.name for path in folder.iterdir())


def test_list_folders_counts_tracks_and_leaves_out_inbox(library_fixture, sorted_track):
    lib = library_fixture
    lib.add_track("c2", lib.neu_dir / "neu.mp3")
    (lib.dj_root / "Leer").mkdir()

    result = dispatch("list_folders", {}, lib.deps)

    assert result["root"]["track_count"] == 1
    assert result["folders"] == [{"path": str(lib.dj_root / "Schranz"), "name": "Schranz", "track_count": 1}]


def test_scan_folder_returns_current_and_suggested_names(library_fixture, sorted_track):
    track = scan(library_fixture)[0]

    assert (track["title"], track["artist"], track["file_stem"]) == ("Forever", "KUKO", "KUKO - Forever [FREE DL]")
    assert track["suggested_names"] == {"title": "Forever", "artist": "KUKO", "file_stem": "Forever"}
    assert track["detected_genre"] == "Schranz"


def test_scan_folder_includes_subfolders_but_not_inbox(library_fixture, sorted_track):
    lib = library_fixture
    lib.add_track("c2", lib.neu_dir / "neu.mp3")
    lib.add_track("c3", lib.dj_root / "Schranz" / "2026" / "alt.mp3")

    assert [track["track_name"] for track in scan(lib, lib.dj_root)] == ["alt.mp3", sorted_track.name]


def test_scan_folder_rejects_missing_folder(library_fixture):
    with pytest.raises(IpcError, match="Ordner nicht gefunden"):
        scan(library_fixture, library_fixture.dj_root / "Weg")


def test_suggestion_avoids_existing_file_name(library_fixture, sorted_track):
    lib = library_fixture
    lib.add_track("c2", sorted_track.with_name("Forever.mp3"))

    suggested = {track["track_name"]: track["suggested_names"]["file_stem"] for track in scan(lib)}

    assert suggested == {sorted_track.name: "KUKO - Forever", "Forever.mp3": "Forever"}


def test_suggestion_ignores_decomposed_umlauts(library_fixture):
    lib = library_fixture
    name = unicodedata.normalize("NFD", "Glück.mp3")
    lib.add_track("c1", lib.dj_root / "Schranz" / name, Title="Glück")

    track = scan(lib)[0]

    assert track["suggested_names"]["file_stem"] == track["file_stem"]


def test_edit_renames_file_tags_rekordbox_and_analysis(library_fixture, monkeypatch):
    lib = library_fixture
    share = lib.db_dir / "share"
    analysis = share / "PIONEER" / "abc" / "ANLZ0000.DAT"
    analysis.parent.mkdir(parents=True)
    analysis.write_bytes(make_analysis("alt.mp3"))
    monkeypatch.setattr("pyrekordbox.Rekordbox6Database.share_directory", share)
    path = lib.add_track(
        "c1", lib.dj_root / "Schranz" / "alt.mp3", "Schranz", AnalysisDataPath="/PIONEER/abc/ANLZ0000.DAT",
    )
    make_mp3(path)

    results = edit(lib, make_edit(path))

    target = path.with_name("Forever.mp3")
    assert results == [{"track_name": "alt.mp3", "status": "moved"}]
    assert file_names(path.parent) == ["Forever.mp3"]
    assert read_file_tags(target) == FileTags("Forever", "KUKO")
    assert lib.names("c1") == ("Forever", "KUKO")
    assert lib.folder_path("c1") == target.as_posix()
    assert lib.genres("c1") == ["Schranz"]
    assert analysis.read_bytes() == make_analysis("Forever.mp3")


def test_edit_changes_names_without_renaming(library_fixture, sorted_track):
    lib = library_fixture

    results = edit(lib, make_edit(sorted_track, title="Forever (Edit)", file_stem=sorted_track.stem))

    assert results[0]["status"] == "moved"
    assert sorted_track.exists()
    assert lib.names("c1") == ("Forever (Edit)", "KUKO")


def test_edit_changes_only_letter_case(library_fixture, sorted_track):
    lib = library_fixture

    edit(lib, make_edit(sorted_track, file_stem="kuko - forever [free dl]"))

    assert file_names(sorted_track.parent) == ["kuko - forever [free dl].mp3"]


def test_edit_leaves_file_tags_alone_when_only_file_name_changes(library_fixture, sorted_track):
    lib = library_fixture
    make_mp3(sorted_track)

    edit(lib, make_edit(sorted_track))

    assert read_file_tags(sorted_track.with_name("Forever.mp3")) == FileTags()


@pytest.mark.parametrize("file_stem, expected", [
    ("AC/DC: Live", "AC DC Live.mp3"),
    ("../../Flucht", ".. .. Flucht.mp3"),
    ("Grüße 東京", "Grüße 東京.mp3"),
])
def test_edit_removes_forbidden_characters_from_file_name(library_fixture, sorted_track, file_stem, expected):
    edit(library_fixture, make_edit(sorted_track, file_stem=file_stem))

    assert file_names(sorted_track.parent) == [expected]


@pytest.mark.parametrize("changes", [{"file_stem": "  "}, {"genre": "Unbekannt"}])
def test_edit_rejects_invalid_values(library_fixture, sorted_track, changes):
    with pytest.raises(ValueError):
        edit(library_fixture, make_edit(sorted_track, **changes))

    assert sorted_track.exists()


def test_edit_keeps_existing_file_with_same_name(library_fixture, sorted_track):
    lib = library_fixture
    other = lib.add_track("c2", sorted_track.with_name("Forever.mp3"))
    other.write_bytes(b"anderer Track")

    results = edit(lib, make_edit(sorted_track))

    assert results[0]["status"] == "failed"
    assert sorted_track.exists()
    assert other.read_bytes() == b"anderer Track"


def test_edit_genre_moves_track_and_replaces_mytag(library_fixture, sorted_track):
    lib = library_fixture

    edit(lib, make_edit(sorted_track, genre="Hardtechno"))

    assert lib.folder_path("c1") == (lib.dj_root / "Hardtechno" / "Forever.mp3").as_posix()
    assert lib.genres("c1") == ["Hardtechno"]


def test_edit_works_without_rekordbox_entry(library_fixture):
    path = library_fixture.dj_root / "Schranz" / "alt.mp3"
    path.parent.mkdir()
    make_mp3(path)

    edit(library_fixture, make_edit(path))

    assert read_file_tags(path.with_name("Forever.mp3")) == FileTags("Forever", "KUKO")


def test_undo_restores_edit(library_fixture, sorted_track):
    lib = library_fixture
    edit(lib, make_edit(sorted_track, title="Neu", artist="Andere", genre="Hardtechno"))
    assert dispatch("get_history", {}, lib.deps)["runs"][0]["kind"] == "edit"

    dispatch("undo", {}, lib.deps)

    assert sorted_track.exists()
    assert lib.names("c1") == ("Forever", "KUKO")
    assert lib.genres("c1") == ["Schranz"]


def test_undo_restores_names_of_track_in_same_place(library_fixture, sorted_track):
    lib = library_fixture
    edit(lib, make_edit(sorted_track, title="Neu", file_stem=sorted_track.stem))

    results = dispatch("undo", {}, lib.deps)["results"]

    assert results[0]["status"] == "restored"
    assert lib.names("c1") == ("Forever", "KUKO")


def test_edit_is_rejected_while_rekordbox_is_running(library_fixture, sorted_track):
    library_fixture.is_rekordbox_running = True

    with pytest.raises(IpcError, match="rekordbox läuft"):
        edit(library_fixture, make_edit(sorted_track))


def test_edit_dry_run_changes_nothing(library_fixture, sorted_track):
    lib = library_fixture
    save_settings(lib.settings_path, {**json.loads(lib.settings_path.read_text()), "dry_run": True})

    results = edit(lib, make_edit(sorted_track))

    assert results[0]["status"] == "dry_run"
    assert sorted_track.exists()
