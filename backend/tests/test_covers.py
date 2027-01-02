import json
from pathlib import Path

import pytest
from sqlalchemy.orm import Session

from covers import find_match, to_query
from file_tags import has_cover, read_file_tags, write_cover, write_file_tags
from ipc import IpcError, dispatch
from naming import TrackNames
from pyrekordbox.db6 import tables
from settings import save_settings
from test_file_tags import MP3_FRAME, make_mp3, make_wav

JPEG = b"\xff\xd8\xff\xe0" + b"bild"
CONTENT_UUID = "abcdef01-1111-2222-3333-444444444444"
IMAGE_PATH = "/PIONEER/Artwork/abc/def01-1111-2222-3333-444444444444/artwork.jpg"


def make_result(title="Forever", artist="KUKO", cover="c1") -> dict:
    return {"title": title, "artist": {"name": artist}, "album": {"title": "Forever EP", "md5_image": cover}}


@pytest.mark.parametrize(("title", "artist", "expected"), [
    ("Forever (Extended Mix)", "KUKO, SHOGUN", "KUKO Forever"),
    ("Forever", None, None),
    (None, "KUKO", None),
    ("(Intro)", "KUKO", None),
])
def test_query(title, artist, expected):
    assert to_query(TrackNames(title, artist)) == expected


@pytest.mark.parametrize(("wanted", "found", "is_exact"), [
    ("Forever (Extended Mix)", "Forever", True),
    ("Forever", "Forever (feat. Luna) [Original Mix]", True),
    ("Forever (Shogun Remix)", "Forever (Shogun Remix)", True),
    ("Forever (Shogun Remix)", "Forever", False),
    ("Forever", "Forever (Live)", False),
])
def test_match_rates_version(wanted, found, is_exact):
    assert find_match(TrackNames(wanted, "KUKO"), [make_result(found)])["is_exact"] is is_exact


@pytest.mark.parametrize("result", [
    make_result(artist="Andere"), make_result(title="Forever Young"), make_result(cover=""), {},
])
def test_match_rejects_other_tracks(result):
    assert find_match(TrackNames("Forever", "KUKO"), [result]) is None


def test_match_prefers_same_version():
    results = [make_result("Forever (Live)", cover="live"), make_result(artist="SHOGUN & KUKO", cover="richtig")]

    assert find_match(TrackNames("Forever", "KUKO"), results)["cover_id"] == "richtig"


@pytest.mark.parametrize(("make", "name"), [(make_mp3, "a.mp3"), (make_wav, "a.wav")])
def test_cover_keeps_names_and_can_be_removed(tmp_path, make, name):
    path = make(tmp_path / name)
    write_file_tags(path, TrackNames("Forever", "KUKO"))

    write_cover(path, JPEG)
    assert has_cover(path)
    assert read_file_tags(path).title == "Forever"

    write_cover(path, None)
    assert not has_cover(path)
    assert read_file_tags(path).title == "Forever"


def test_cover_keeps_audio(tmp_path):
    path = make_mp3(tmp_path / "a.mp3")

    write_cover(path, JPEG)

    assert MP3_FRAME * 20 in path.read_bytes()


@pytest.fixture
def track(library_fixture, monkeypatch) -> Path:
    lib = library_fixture
    lib.share = lib.db_dir / "share"
    lib.share.mkdir()
    monkeypatch.setattr("pyrekordbox.Rekordbox6Database.share_directory", lib.share)
    lib.add_artist("a1", "KUKO")
    return make_mp3(lib.add_track(
        "c1", lib.dj_root / "Schranz" / "Forever.mp3", Title="Forever", ArtistID="a1", ImagePath="", UUID=CONTENT_UUID,
    ))


def add(lib, track, data=JPEG) -> list[dict]:
    image = lib.db_dir / "bild.jpg"
    image.write_bytes(data)
    images = dict.fromkeys(("large", "medium", "small"), str(image))
    return dispatch("add_covers", {"covers": [{"track_path": str(track), "images": images}]}, lib.deps)["results"]


def load_artwork(lib) -> tuple[str, list]:
    with Session(lib._engine) as session:
        files = session.query(tables.ContentFile).all()
        return session.get(tables.DjmdContent, "c1").ImagePath, [(f.Path, f.Size, f.ContentID) for f in files]


def missing(lib) -> list[dict]:
    return dispatch("list_missing_covers", {}, lib.deps)["tracks"]


def test_missing_covers_lists_only_tracks_without_cover(library_fixture, track):
    lib = library_fixture
    write_cover(make_mp3(track.with_name("mit Cover.mp3")), JPEG)

    assert [(item["track_name"], item["query"]) for item in missing(lib)] == [("Forever.mp3", "KUKO Forever")]


def test_add_cover_updates_file_and_rekordbox(library_fixture, track):
    lib = library_fixture

    results = add(lib, track)

    assert results[0]["status"] == "moved"
    assert has_cover(track)
    assert load_artwork(lib) == (IMAGE_PATH, [(IMAGE_PATH, len(JPEG), "c1")])
    folder = (lib.share / IMAGE_PATH.strip("/")).parent
    assert sorted(file.name for file in folder.iterdir()) == ["artwork.jpg", "artwork_m.jpg", "artwork_s.jpg"]
    assert missing(lib) == []


def test_undo_removes_cover(library_fixture, track):
    lib = library_fixture
    add(lib, track)
    assert dispatch("get_history", {}, lib.deps)["runs"][0]["kind"] == "cover"

    results = dispatch("undo", {}, lib.deps)["results"]

    assert results[0]["status"] == "restored"
    assert not has_cover(track)
    assert load_artwork(lib) == ("", [])
    assert not (lib.share / IMAGE_PATH.strip("/")).exists()


def test_failed_commit_leaves_no_cover(library_fixture, track, monkeypatch):
    lib = library_fixture
    lib.is_rekordbox_running = True
    monkeypatch.setattr("db.is_rekordbox_running", lambda: False)

    assert add(lib, track)[0]["status"] == "failed"

    assert not has_cover(track)
    assert load_artwork(lib) == ("", [])
    assert not (lib.share / IMAGE_PATH.strip("/")).exists()


def test_existing_cover_is_never_replaced(library_fixture, track):
    write_cover(track, JPEG + b"original")
    before = track.read_bytes()

    assert add(library_fixture, track)[0]["status"] == "failed"
    assert track.read_bytes() == before


def test_other_files_than_jpeg_are_rejected(library_fixture, track):
    assert add(library_fixture, track, b"<html>")[0]["status"] == "failed"
    assert not has_cover(track)


def test_add_cover_without_rekordbox_entry(library_fixture, track):
    other = make_mp3(track.with_name("lose.mp3"))

    assert add(library_fixture, other)[0]["status"] == "moved"
    assert has_cover(other)


def test_dry_run_changes_nothing(library_fixture, track):
    lib = library_fixture
    save_settings(lib.settings_path, {**json.loads(lib.settings_path.read_text()), "dry_run": True})

    assert add(lib, track)[0]["status"] == "dry_run"
    assert not has_cover(track)


def test_add_cover_is_rejected_while_rekordbox_is_running(library_fixture, track):
    library_fixture.is_rekordbox_running = True

    with pytest.raises(IpcError, match="rekordbox läuft"):
        add(library_fixture, track)
