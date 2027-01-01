import pytest

from ipc import dispatch
from test_file_tags import make_mp3


def check(lib) -> dict:
    return dispatch("check_library", {}, lib.deps)


def names(tracks) -> list[str]:
    return [track["track_name"] for track in tracks]


def test_clean_library_has_no_findings(library_fixture):
    lib = library_fixture
    lib.add_track("c1", lib.dj_root / "Schranz" / "Forever.mp3", "Schranz", Title="Forever")

    assert check(lib) == {
        "track_count": 1, "duplicates": [], "misplaced": [], "missing": [], "not_imported": [], "low_quality": [],
    }


def test_duplicates_are_grouped_once(library_fixture):
    lib = library_fixture
    lib.add_artist("a1", "KUKO")
    for number, genre in enumerate(("Schranz", "Hardtechno", "Schranz/Alt")):
        lib.add_track(f"c{number}", lib.dj_root / genre / "Forever.mp3", Title="Forever", ArtistID="a1")

    groups = check(lib)["duplicates"]

    assert [len(group) for group in groups] == [3]


def test_same_title_of_other_artist_is_no_duplicate(library_fixture):
    lib = library_fixture
    for number, artist in enumerate(("KUKO", "SHOGUN")):
        lib.add_artist(artist, artist)
        lib.add_track(f"c{number}", lib.dj_root / artist / "Forever.mp3", Title="Forever", ArtistID=artist)

    assert check(lib)["duplicates"] == []


def test_misplaced_reports_only_wrong_genre_folders(library_fixture):
    lib = library_fixture
    lib.add_track("c1", lib.dj_root / "Schranz" / "falsch.mp3", "Hardtechno")
    lib.add_track("c2", lib.dj_root / "Schranz" / "richtig.mp3", "Schranz")
    lib.add_track("c3", lib.dj_root / "Schranz" / "ohne.mp3")
    lib.add_track("c4", lib.dj_root / "Sets" / "set.mp3", "Schranz")
    lib.add_track("c5", lib.dj_root / "lose.mp3", "Schranz")

    assert names(check(lib)["misplaced"]) == ["falsch.mp3"]


def test_missing_reports_deleted_files(library_fixture):
    lib = library_fixture
    path = lib.add_track("c1", lib.dj_root / "Schranz" / "weg.mp3", Title="Weg")
    path.unlink()

    assert check(lib)["missing"] == [
        {"content_id": "c1", "title": "Weg", "artist": None, "track_path": str(path.resolve())},
    ]


@pytest.mark.parametrize("folder_path", ["soundcloud:tracks:42", "/Volumes/Nicht verbundener Stick/a.mp3", None])
def test_missing_ignores_streaming_and_disconnected_drives(library_fixture, folder_path):
    from library_check import is_missing
    from types import SimpleNamespace

    assert not is_missing(SimpleNamespace(FolderPath=folder_path))


def test_not_imported_and_low_quality(library_fixture):
    lib = library_fixture
    path = lib.dj_root / "Schranz" / "lose.mp3"
    path.parent.mkdir()
    make_mp3(path)

    result = check(lib)

    assert names(result["not_imported"]) == ["lose.mp3"]
    assert [(track["track_name"], track["bitrate"]) for track in result["low_quality"]] == [("lose.mp3", 128)]


def test_inbox_is_left_out(library_fixture):
    lib = library_fixture
    make_mp3(lib.neu_dir / "neu.mp3")

    assert check(lib)["track_count"] == 0
