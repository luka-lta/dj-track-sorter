import io
import json
from datetime import datetime
from unittest.mock import patch

import pytest

from ipc import dispatch, run_loop, IpcError
from settings import DEFAULT_SETTINGS, save_settings


def test_dispatch_get_settings_returns_defaults_when_missing(tmp_path):
    settings_path = tmp_path / "settings.json"
    result = dispatch("get_settings", {}, {"settings_path": settings_path})
    assert result == DEFAULT_SETTINGS


def test_dispatch_save_settings_persists(tmp_path):
    settings_path = tmp_path / "settings.json"
    new_settings = {**DEFAULT_SETTINGS, "known_genres": ["Hardtechno", "Trance"]}

    result = dispatch("save_settings", {"settings": new_settings},
                       {"settings_path": settings_path})

    assert result == {"saved": True}
    assert json.loads(settings_path.read_text())["known_genres"] == ["Hardtechno", "Trance"]


def test_dispatch_unknown_command_raises_ipc_error(tmp_path):
    try:
        dispatch("bogus", {}, {"settings_path": tmp_path / "settings.json"})
        assert False, "expected IpcError"
    except IpcError as e:
        assert "bogus" in str(e)


def test_run_loop_processes_one_request_and_stops_on_eof(tmp_path):
    settings_path = tmp_path / "settings.json"
    request = json.dumps({"id": 1, "cmd": "get_settings", "params": {}}) + "\n"
    stdin = io.StringIO(request)
    stdout = io.StringIO()

    run_loop(stdin, stdout, settings_path)

    lines = [line for line in stdout.getvalue().splitlines() if line.strip()]
    assert len(lines) == 1
    response = json.loads(lines[0])
    assert response == {"id": 1, "ok": True, "result": DEFAULT_SETTINGS}


def test_run_loop_reports_error_for_unknown_command(tmp_path):
    settings_path = tmp_path / "settings.json"
    request = json.dumps({"id": 5, "cmd": "bogus", "params": {}}) + "\n"
    stdin = io.StringIO(request)
    stdout = io.StringIO()

    run_loop(stdin, stdout, settings_path)

    response = json.loads(stdout.getvalue().splitlines()[0])
    assert response["id"] == 5
    assert response["ok"] is False
    assert "bogus" in response["error"]


def test_dispatch_sync_genres_raises_ipc_error_when_db_locked(tmp_path):
    from db import DbLockedError

    settings_path = tmp_path / "settings.json"
    save_settings(settings_path, DEFAULT_SETTINGS)

    with patch("ipc.db.open_db", side_effect=DbLockedError("closed pls")):
        try:
            dispatch("sync_genres", {}, {"settings_path": settings_path})
            assert False, "expected IpcError"
        except IpcError as e:
            assert "rekordbox" in str(e)


def test_sync_genres_persists_and_returns_genres(library_fixture):
    settings = json.loads(library_fixture.settings_path.read_text())
    save_settings(library_fixture.settings_path, {**settings, "known_genres": ["Old"]})

    result = dispatch("sync_genres", {}, library_fixture.deps)

    assert result == {"known_genres": ["Hardtechno", "Schranz"]}
    assert json.loads(library_fixture.settings_path.read_text())["known_genres"] == ["Hardtechno", "Schranz"]


def test_scan_reports_missing_neu_dir(library_fixture):
    library_fixture.neu_dir.rmdir()

    result = dispatch("scan", {}, library_fixture.deps)

    assert result == {"tracks": [], "neu_dir_missing": True}


def test_scan_returns_track_without_rekordbox_entry(library_fixture):
    track = library_fixture.neu_dir / "a.mp3"
    track.write_bytes(b"data")

    result = dispatch("scan", {}, library_fixture.deps)["tracks"][0]

    datetime.fromisoformat(result.pop("date_added"))
    assert result == {
        "track_name": "a.mp3", "track_path": str(track), "found_in_rekordbox": False,
        "detected_genre": None, "suggestion": None, "duplicates": [], "content_id": None,
        "title": "a", "artist": None, "album": None, "bpm": None, "key": None, "duration": None, "artwork_path": None,
        "bitrate": None, "is_low_quality": False,
    }


def test_scan_returns_metadata_suggestion_and_duplicates(library_fixture):
    lib = library_fixture
    lib.add_artist("a1", "Klangkuenstler")
    sorted_track = lib.add_track(
        "c1", lib.dj_root / "Schranz" / "x.mp3", "Schranz", Title="Untergang", ArtistID="a1", Length=300,
    )
    lib.add_track("c2", lib.neu_dir / "y.mp3", Title="Untergang", ArtistID="a1", Length=302, BPM=15550)

    track = dispatch("scan", {}, lib.deps)["tracks"][0]

    assert (track["title"], track["artist"], track["bpm"]) == ("Untergang", "Klangkuenstler", 155.5)
    assert track["suggestion"]["genre"] == "Schranz"
    assert track["duplicates"] == [str(sorted_track.resolve())]


def test_plan_uses_genre_choice_for_untagged_track(library_fixture):
    library_fixture.add_track("c1", library_fixture.neu_dir / "b.mp3")

    plan = dispatch("plan", {"genre_choices": {"b.mp3": "Hardtechno"}}, library_fixture.deps)["plan"]

    assert (plan[0]["genre"], plan[0]["source"], plan[0]["write_mytag"]) == ("Hardtechno", "user", True)


def test_execute_moves_file_and_updates_rekordbox(library_fixture):
    lib = library_fixture
    track = lib.add_track("c1", lib.neu_dir / "e.mp3", "Schranz")

    result = dispatch("execute", {"genre_choices": {"e.mp3": "Hardtechno"}}, lib.deps)

    target = lib.dj_root / "Hardtechno" / "e.mp3"
    assert result["results"] == [{"track_name": "e.mp3", "status": "moved"}]
    assert target.exists() and not track.exists()
    assert lib.folder_path("c1") == target.as_posix()
    assert lib.genres("c1") == ["Hardtechno"]


def test_execute_creates_backup(library_fixture):
    library_fixture.add_track("c1", library_fixture.neu_dir / "e.mp3", "Schranz")

    dispatch("execute", {}, library_fixture.deps)

    assert len(list(library_fixture.settings_path.parent.glob("backups/*/master.db"))) == 1


def test_execute_rejects_run_while_rekordbox_is_running(library_fixture):
    track = library_fixture.add_track("c1", library_fixture.neu_dir / "e.mp3", "Schranz")
    library_fixture.is_rekordbox_running = True

    with pytest.raises(IpcError, match="rekordbox läuft noch"):
        dispatch("execute", {}, library_fixture.deps)

    assert track.exists()


def test_execute_restores_track_when_commit_fails(library_fixture, monkeypatch):
    lib = library_fixture
    track = lib.add_track("c1", lib.neu_dir / "e.mp3", "Schranz")
    # rekordbox wird erst nach der Vorabprüfung gestartet, commit() schlägt daher fehl.
    lib.is_rekordbox_running = True
    monkeypatch.setattr("db.is_rekordbox_running", lambda: False)

    result = dispatch("execute", {"genre_choices": {"e.mp3": "Hardtechno"}}, lib.deps)["results"][0]

    assert result["status"] == "failed"
    assert track.exists()
    assert lib.folder_path("c1") == str(track.resolve())
    assert lib.genres("c1") == ["Schranz"]


def test_execute_continues_after_failed_track(library_fixture):
    lib = library_fixture
    lib.add_track("c1", lib.neu_dir / "a.mp3")
    lib.add_track("c2", lib.neu_dir / "b.mp3", "Schranz")

    results = dispatch("execute", {"genre_choices": {"a.mp3": "Gibt es nicht"}}, lib.deps)["results"]

    assert [r["status"] for r in results] == ["failed", "moved"]
    assert (lib.neu_dir / "a.mp3").exists()


def test_execute_dry_run_changes_nothing(library_fixture):
    lib = library_fixture
    track = lib.add_track("c1", lib.neu_dir / "e.mp3", "Schranz")
    save_settings(lib.settings_path, {**json.loads(lib.settings_path.read_text()), "dry_run": True})
    lib.is_rekordbox_running = True

    result = dispatch("execute", {}, lib.deps)

    assert result["results"] == [{"track_name": "e.mp3", "status": "dry_run"}]
    assert track.exists()


def test_undo_restores_files_paths_and_genres(library_fixture):
    lib = library_fixture
    track = lib.add_track("c1", lib.neu_dir / "e.mp3", "Schranz")
    unknown = lib.neu_dir / "f.mp3"
    unknown.write_bytes(b"data")
    dispatch("execute", {"genre_choices": {"e.mp3": "Hardtechno", "f.mp3": "Schranz"}}, lib.deps)

    results = dispatch("undo", {}, lib.deps)["results"]

    assert {r["status"] for r in results} == {"restored"}
    assert track.exists() and unknown.exists()
    assert lib.folder_path("c1") == track.as_posix()
    assert lib.genres("c1") == ["Schranz"]
    assert dispatch("get_history", {}, lib.deps) == {"runs": []}


def test_undo_skips_track_missing_at_target(library_fixture):
    lib = library_fixture
    lib.add_track("c1", lib.neu_dir / "e.mp3", "Schranz")
    dispatch("execute", {}, lib.deps)
    (lib.dj_root / "Schranz" / "e.mp3").unlink()

    results = dispatch("undo", {}, lib.deps)["results"]

    assert results[0]["status"] == "skipped"
    assert dispatch("get_history", {}, lib.deps) == {"runs": []}


def test_undo_keeps_failed_track_in_history(library_fixture):
    lib = library_fixture
    lib.add_track("c1", lib.neu_dir / "e.mp3", "Schranz")
    dispatch("execute", {}, lib.deps)
    (lib.neu_dir / "e.mp3").write_bytes(b"neuer Download")

    results = dispatch("undo", {}, lib.deps)["results"]

    assert results[0]["status"] == "failed"
    assert len(dispatch("get_history", {}, lib.deps)["runs"][0]["tracks"]) == 1


def test_undo_without_history_returns_empty_list(library_fixture):
    assert dispatch("undo", {}, library_fixture.deps) == {"results": []}


def test_get_waveform_returns_none_without_analysis(library_fixture):
    library_fixture.add_track("c1", library_fixture.neu_dir / "e.mp3")

    assert dispatch("get_waveform", {"content_id": "c1"}, library_fixture.deps) == {"waveform": None}


def test_execute_reports_progress_without_skipped_tracks(library_fixture):
    lib = library_fixture
    lib.add_track("c1", lib.neu_dir / "a.mp3", "Schranz")
    lib.add_track("c2", lib.neu_dir / "b.mp3")
    lib.add_track("c3", lib.neu_dir / "c.mp3", "Schranz")

    dispatch("execute", {}, lib.deps)

    assert lib.events == [("progress", {"done": done, "total": 2}) for done in (0, 1, 2)]


def test_get_history_lists_newest_run_first(library_fixture):
    lib = library_fixture
    for name, genre in (("a.mp3", "Schranz"), ("b.mp3", "Hardtechno")):
        lib.add_track(name, lib.neu_dir / name, genre)
        dispatch("execute", {}, lib.deps)

    runs = dispatch("get_history", {}, lib.deps)["runs"]

    assert [run["tracks"] for run in runs] == [
        [{"track_name": "b.mp3", "genre": "Hardtechno"}],
        [{"track_name": "a.mp3", "genre": "Schranz"}],
    ]


@pytest.mark.parametrize("is_running", [True, False])
def test_get_status_reports_rekordbox(library_fixture, is_running):
    library_fixture.is_rekordbox_running = is_running

    assert dispatch("get_status", {}, library_fixture.deps) == {"rekordbox_running": is_running}
