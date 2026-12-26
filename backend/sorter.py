from __future__ import annotations

from pathlib import Path
from typing import Callable

from history import History
from library import RekordboxLibrary


def genre_from_content(content, known_genres: set[str]) -> str | None:
    try:
        tag_names = [tag.MyTagName for tag in content.MyTags]
    except Exception:
        tag_names = []
    for name in tag_names:
        if name in known_genres:
            return name
    return None


def build_plan(
    tracks: list[Path],
    content_lookup: dict[str, object],
    known_genres: set[str],
    dj_root: Path,
    genre_choices: dict[str, str],
    selected_tracks: set[str] | None = None,
) -> list[dict]:
    plan: list[dict] = []

    for track in tracks:
        if selected_tracks is not None and track.name not in selected_tracks:
            plan.append({
                "track_name": track.name,
                "track_path": str(track),
                "genre": None,
                "source": "skip",
                "write_mytag": False,
                "target_path": None,
                "warnings": ["Track wurde abgewählt."],
            })
            continue

        content = content_lookup.get(str(track.resolve()))
        detected_genre = genre_from_content(content, known_genres) if content else None
        chosen = genre_choices.get(track.name)
        warnings: list[str] = []
        previous_genre = None

        if chosen is not None and chosen != detected_genre:
            genre = chosen
            source = "user"
            write_mytag = content is not None
            previous_genre = detected_genre
        elif detected_genre is not None:
            genre = detected_genre
            source = "mytag"
            write_mytag = False
        else:
            plan.append({
                "track_name": track.name,
                "track_path": str(track),
                "genre": None,
                "source": "skip",
                "write_mytag": False,
                "target_path": None,
                "warnings": ["Track wurde nicht in der rekordbox-Datenbank gefunden."]
                    if content is None else
                    ["Kein Genre ausgewählt, Track wird übersprungen."],
            })
            continue

        target_path = dj_root / genre / track.name
        if target_path.exists():
            warnings.append("Zieldatei existiert bereits, Track wird übersprungen.")

        item = {
            "track_name": track.name,
            "track_path": str(track),
            "genre": genre,
            "source": source,
            "write_mytag": write_mytag,
            "previous_genre": previous_genre,
            "target_path": str(target_path),
            "warnings": warnings,
        }
        if content is not None:
            item["_content"] = content
        plan.append(item)

    return plan


def execute_plan(
    library: RekordboxLibrary,
    plan_items: list[dict],
    history: History,
    on_progress: Callable[[int, int], None],
) -> list[dict]:
    """Führt den Plan Track für Track aus. Ein fehlgeschlagener Track stoppt die übrigen nicht."""
    results: list[dict] = []
    run_id = history.start_run()
    pending: list[dict] = []
    for item in plan_items:
        if item["warnings"] or item["source"] == "skip":
            results.append({"track_name": item["track_name"], "status": "skipped"})
            continue
        pending.append(item)

    for done, item in enumerate(pending):
        on_progress(done, len(pending))
        name = item["track_name"]
        content = item.get("_content")
        content_id = content.ID if content is not None else None
        try:
            change = library.move_track(
                content, Path(item["track_path"]), Path(item["target_path"]),
                add_genre=item["genre"] if item["write_mytag"] else None,
                remove_genre=item.get("previous_genre"),
            )
        except Exception as e:
            results.append({"track_name": name, "status": "failed", "error": str(e)})
            continue

        history.record(run_id, {
            "track_name": name,
            "content_id": content_id,
            "source_path": item["track_path"],
            "target_path": item["target_path"],
            "added_genre": change.added,
            "removed_genre": change.removed,
        })
        results.append({"track_name": name, "status": "moved"})

    on_progress(len(pending), len(pending))
    return results
