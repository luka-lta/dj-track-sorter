from __future__ import annotations

import datetime
import json
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

import covers
import db
import folder_edit
import insights
import library_check
import sorter
from history import KIND_COVER, KIND_EDIT, History, undo_last_run
from file_tags import has_cover
from library import RekordboxLibrary
from naming import TrackNames
from settings import load_settings, save_settings


class IpcError(Exception):
    pass


def _cmd_get_settings(params: dict, deps: dict) -> dict:
    return load_settings(deps["settings_path"])


def _cmd_save_settings(params: dict, deps: dict) -> dict:
    save_settings(deps["settings_path"], params["settings"])
    return {"saved": True}


@contextmanager
def _rekordbox_db() -> Iterator[object]:
    try:
        rb_db = db.open_db()
    except db.DbLockedError as e:
        raise IpcError(f"rekordbox-Datenbank konnte nicht geöffnet werden: {e}") from e
    try:
        yield rb_db
    finally:
        rb_db.close()
        # Eine übrig gebliebene Verbindung könnte sonst später die WAL-Datei eines neueren Stands löschen.
        rb_db.engine.dispose()


def _history(deps: dict) -> History:
    return History(deps["settings_path"].parent / "history.json")


def _ensure_rekordbox_closed() -> None:
    if db.is_rekordbox_running():
        raise IpcError("rekordbox läuft noch. Bitte beende rekordbox und versuche es erneut.")


def _backup_root(deps: dict) -> Path:
    return deps["settings_path"].parent / "backups"


def _backup(rb_db, deps: dict) -> None:
    db.backup_db(Path(rb_db.db_directory), _backup_root(deps))


def _cmd_scan(params: dict, deps: dict) -> dict:
    settings = load_settings(deps["settings_path"])
    neu_dir = Path(settings["neu_dir"])
    known_genres = set(settings["known_genres"])
    tracks = insights.list_audio_files(neu_dir)

    with _rekordbox_db() as rb_db:
        lookup = db.build_content_lookup(rb_db)
        suggester = insights.load_genre_suggester(rb_db, known_genres)
        duplicates = insights.load_duplicate_index(rb_db, Path(settings["dj_root"]), neu_dir)
        results = [
            _scan_track(
                track, lookup.get(str(track.resolve())), known_genres, rb_db, suggester, duplicates,
                is_cleaning=settings["clean_names"],
            )
            for track in tracks
        ]
    return {"tracks": results, "neu_dir_missing": not neu_dir.exists()}


def _scan_track(
    track: Path, content, known_genres: set[str], rb_db, suggester, duplicates, is_cleaning: bool,
) -> dict:
    genre = sorter.genre_from_content(content, known_genres) if content else None
    metadata = insights.track_metadata(track, content, rb_db.share_directory, is_cleaning)
    suggestion = suggester.suggest(content.ArtistID, content.LabelID) if content and not genre else None
    return {
        "track_name": track.name,
        "track_path": str(track),
        "found_in_rekordbox": content is not None,
        "detected_genre": genre,
        "date_added": datetime.datetime.fromtimestamp(track.stat().st_mtime).isoformat(),
        "suggestion": suggestion,
        "duplicates": duplicates.find(
            track.resolve(), metadata["artist"], metadata["title"], metadata["duration"],
        ),
        **metadata,
    }


def _build_plan(rb_db, settings: dict, params: dict) -> list[dict]:
    selected_tracks = set(params["selected_tracks"]) if "selected_tracks" in params else None
    return sorter.build_plan(
        insights.list_audio_files(Path(settings["neu_dir"])),
        db.build_content_lookup(rb_db),
        set(settings["known_genres"]),
        Path(settings["dj_root"]),
        params.get("genre_choices", {}),
        selected_tracks,
        clean_names=settings["clean_names"],
    )


def _cmd_plan(params: dict, deps: dict) -> dict:
    settings = load_settings(deps["settings_path"])
    with _rekordbox_db() as rb_db:
        plan = _build_plan(rb_db, settings, params)
        return {"plan": [{k: v for k, v in item.items() if not k.startswith("_")} for item in plan]}


def _cmd_execute(params: dict, deps: dict) -> dict:
    settings = load_settings(deps["settings_path"])
    is_dry_run = settings.get("dry_run")
    if not is_dry_run:
        _ensure_rekordbox_closed()

    with _rekordbox_db() as rb_db:
        plan = _build_plan(rb_db, settings, params)
        if is_dry_run:
            return {"results": [
                {"track_name": i["track_name"], "status": "skipped" if i["warnings"] else "dry_run"}
                for i in plan
            ]}
        _backup(rb_db, deps)
        return {"results": sorter.execute_plan(
            RekordboxLibrary(rb_db), plan, _history(deps),
            on_progress=lambda done, total: deps["emit"]("progress", {"done": done, "total": total}),
        )}


def _cmd_list_folders(params: dict, deps: dict) -> dict:
    settings = load_settings(deps["settings_path"])
    dj_root, neu_dir = Path(settings["dj_root"]), Path(settings["neu_dir"])
    return {
        "folders": folder_edit.list_folders(dj_root, neu_dir),
        "root": {
            "path": str(dj_root),
            "name": dj_root.name,
            "track_count": len(folder_edit.list_folder_tracks(dj_root, neu_dir)),
        },
    }


def _cmd_scan_folder(params: dict, deps: dict) -> dict:
    settings = load_settings(deps["settings_path"])
    folder = Path(params["folder"])
    if not folder.is_dir():
        raise IpcError(f"Ordner nicht gefunden: {folder}")
    known_genres = set(settings["known_genres"])
    tracks = folder_edit.list_folder_tracks(folder, Path(settings["neu_dir"]))

    with _rekordbox_db() as rb_db:
        lookup = db.build_content_lookup(rb_db)
        suggestions = folder_edit.suggest_names(tracks, lookup)
        return {"tracks": [
            {
                **_export_track(track, lookup.get(str(track.resolve())), known_genres, rb_db),
                "file_stem": track.stem,
                "suggested_names": suggestions[track],
            }
            for track in tracks
        ]}


def _export_track(track: Path, content, known_genres: set[str], rb_db) -> dict:
    return {
        "track_name": track.name,
        "track_path": str(track),
        "found_in_rekordbox": content is not None,
        "detected_genre": sorter.genre_from_content(content, known_genres) if content else None,
        **insights.track_metadata(track, content, rb_db.share_directory, is_cleaning=False),
    }


def _cmd_check_library(params: dict, deps: dict) -> dict:
    settings = load_settings(deps["settings_path"])
    dj_root, neu_dir = Path(settings["dj_root"]), Path(settings["neu_dir"])
    known_genres = set(settings["known_genres"])
    tracks = folder_edit.list_folder_tracks(dj_root, neu_dir)

    with _rekordbox_db() as rb_db:
        lookup = db.build_content_lookup(rb_db)

        def content_of(track: Path):
            return lookup.get(str(track.resolve()))

        def export(track: Path) -> dict:
            return _export_track(track, content_of(track), known_genres, rb_db)

        duplicates = library_check.find_duplicate_groups(
            tracks, lookup, insights.load_duplicate_index(rb_db, dj_root, neu_dir),
        )
        exported = [export(track) for track in tracks]
        return {
            "track_count": len(tracks),
            "duplicates": [[export(track) for track in group] for group in duplicates],
            "misplaced": [
                export(track) for track in tracks
                if library_check.is_misplaced(track, content_of(track), known_genres, dj_root)
            ],
            "missing": [
                {
                    "content_id": content.ID, "title": content.Title or None,
                    "artist": content.ArtistName or None, "track_path": content.FolderPath,
                }
                for content in rb_db.get_content() if library_check.is_missing(content)
            ],
            "not_imported": [track for track in exported if not track["found_in_rekordbox"]],
            "low_quality": [track for track in exported if track["is_low_quality"]],
        }


def _cmd_list_missing_covers(params: dict, deps: dict) -> dict:
    settings = load_settings(deps["settings_path"])
    known_genres = set(settings["known_genres"])
    tracks = []
    with _rekordbox_db() as rb_db:
        lookup = db.build_content_lookup(rb_db)
        for track in folder_edit.list_folder_tracks(Path(settings["dj_root"]), Path(settings["neu_dir"])):
            content = lookup.get(str(track.resolve()))
            if (content is not None and content.ImagePath) or has_cover(track):
                continue
            names = insights.load_clean_names(track, content)
            tracks.append({
                **_export_track(track, content, known_genres, rb_db),
                "title": names.title, "artist": names.artist,
                # None, wenn für eine sinnvolle Suche der Interpret fehlt
                "query": covers.to_query(names),
            })
    return {"tracks": tracks}


def _cmd_match_cover(params: dict, deps: dict) -> dict:
    return {"match": covers.find_match(TrackNames(params["title"], params["artist"]), params["results"])}


def _cmd_add_covers(params: dict, deps: dict) -> dict:
    items = params["covers"]
    if load_settings(deps["settings_path"])["dry_run"]:
        return {"results": [_cover_result(Path(item["track_path"]), "dry_run") for item in items]}

    _ensure_rekordbox_closed()
    history = _history(deps)
    run_id = history.start_run()
    results = []
    with _rekordbox_db() as rb_db:
        _backup(rb_db, deps)
        library = RekordboxLibrary(rb_db)
        lookup = db.build_content_lookup(rb_db)
        for done, item in enumerate(items, start=1):
            track = Path(item["track_path"])
            content = lookup.get(str(track.resolve()))
            content_id = content.ID if content is not None else None
            try:
                library.add_cover(content, track, covers.Cover.load(item["images"]))
            except Exception as e:
                results.append({**_cover_result(track, "failed"), "error": str(e)})
                continue
            history.record(run_id, {
                "track_name": track.name, "content_id": content_id,
                "source_path": str(track), "target_path": str(track), "added_cover": True,
            }, KIND_COVER)
            results.append(_cover_result(track, "moved"))
            deps["emit"]("progress", {"done": done, "total": len(items)})
    return {"results": results}


def _cover_result(track: Path, status: str) -> dict:
    return {"track_name": track.name, "track_path": str(track), "status": status}


def _cmd_list_backups(params: dict, deps: dict) -> dict:
    return {"backups": db.list_backups(_backup_root(deps))}


def _cmd_restore_backup(params: dict, deps: dict) -> dict:
    _ensure_rekordbox_closed()
    backup_root = _backup_root(deps)
    if params["id"] not in {backup["id"] for backup in db.list_backups(backup_root)}:
        raise IpcError("Dieses Backup gibt es nicht mehr.")
    backup_dir = backup_root / params["id"]
    with _rekordbox_db() as rb_db:
        db_directory = Path(rb_db.db_directory)
        # So lässt sich auch das Zurückspielen wieder zurücknehmen.
        db.backup_db(db_directory, backup_root, kept=backup_dir)
    db.restore_db(backup_dir, db_directory)
    return {"restored": True}


def _cmd_edit_tracks(params: dict, deps: dict) -> dict:
    settings = load_settings(deps["settings_path"])
    known_genres = set(settings["known_genres"])
    edits = [folder_edit.TrackEdit.parse(raw, known_genres) for raw in params["edits"]]
    if settings["dry_run"]:
        return {"results": [{"track_name": edit.track.name, "status": "dry_run"} for edit in edits]}

    _ensure_rekordbox_closed()
    with _rekordbox_db() as rb_db:
        plan = folder_edit.build_edit_plan(
            edits, db.build_content_lookup(rb_db), known_genres, Path(settings["dj_root"]),
        )
        _backup(rb_db, deps)
        return {"results": sorter.execute_plan(
            RekordboxLibrary(rb_db), plan, _history(deps),
            on_progress=lambda done, total: deps["emit"]("progress", {"done": done, "total": total}),
            kind=KIND_EDIT,
        )}


def _cmd_undo(params: dict, deps: dict) -> dict:
    _ensure_rekordbox_closed()
    with _rekordbox_db() as rb_db:
        _backup(rb_db, deps)
        return {"results": undo_last_run(RekordboxLibrary(rb_db), _history(deps))}


def _cmd_get_history(params: dict, deps: dict) -> dict:
    return {"runs": _history(deps).as_export()}


def _cmd_get_status(params: dict, deps: dict) -> dict:
    return {"rekordbox_running": db.is_rekordbox_running()}


def _cmd_get_waveform(params: dict, deps: dict) -> dict:
    with _rekordbox_db() as rb_db:
        return {"waveform": insights.load_waveform(rb_db, params["content_id"])}


def _cmd_sync_genres(params: dict, deps: dict) -> dict:
    with _rekordbox_db() as rb_db:
        known_genres = db.load_genre_mytags(rb_db)
    settings = load_settings(deps["settings_path"])
    settings["known_genres"] = known_genres
    save_settings(deps["settings_path"], settings)
    return {"known_genres": known_genres}


_HANDLERS = {
    "get_settings": _cmd_get_settings,
    "save_settings": _cmd_save_settings,
    "scan": _cmd_scan,
    "plan": _cmd_plan,
    "execute": _cmd_execute,
    "list_folders": _cmd_list_folders,
    "scan_folder": _cmd_scan_folder,
    "edit_tracks": _cmd_edit_tracks,
    "check_library": _cmd_check_library,
    "list_missing_covers": _cmd_list_missing_covers,
    "match_cover": _cmd_match_cover,
    "add_covers": _cmd_add_covers,
    "list_backups": _cmd_list_backups,
    "restore_backup": _cmd_restore_backup,
    "undo": _cmd_undo,
    "get_history": _cmd_get_history,
    "get_status": _cmd_get_status,
    "get_waveform": _cmd_get_waveform,
    "sync_genres": _cmd_sync_genres,
}


def dispatch(cmd: str, params: dict, deps: dict) -> dict:
    handler = _HANDLERS.get(cmd)
    if handler is None:
        raise IpcError(f"Unbekanntes Kommando: {cmd}")
    return handler(params, deps)


def run_loop(stdin, stdout, settings_path: Path) -> None:
    def write(message: dict) -> None:
        stdout.write(json.dumps(message) + "\n")
        stdout.flush()

    # Ereignisse haben im Gegensatz zu Antworten keine ID.
    deps = {
        "settings_path": settings_path,
        "emit": lambda event, payload: write({"event": event, "payload": payload}),
    }
    for line in stdin:
        line = line.strip()
        if not line:
            continue
        request = json.loads(line)
        try:
            result = dispatch(request["cmd"], request.get("params", {}), deps)
            response = {"id": request["id"], "ok": True, "result": result}
        except Exception as e:
            response = {"id": request["id"], "ok": False, "error": str(e)}
        write(response)
