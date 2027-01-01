from __future__ import annotations

import datetime
import json
from pathlib import Path

from library import RekordboxLibrary
from naming import TrackNames

#: Anzahl der Läufe, die sich rückgängig machen lassen.
MAX_RUNS = 20

#: Art eines Laufs: neue Tracks einsortiert, vorhandene bearbeitet oder Cover ergänzt
KIND_SORT = "sort"
KIND_EDIT = "edit"
KIND_COVER = "cover"


class History:
    """Protokolliert verschobene Tracks, damit Läufe rückgängig gemacht werden können."""

    def __init__(self, path: Path) -> None:
        self._path = path

    def load_runs(self) -> list[dict]:
        if not self._path.exists():
            return []
        return json.loads(self._path.read_text(encoding="utf-8"))

    def start_run(self) -> str:
        """Liefert die ID eines neuen Laufs. Gespeichert wird er erst mit dem ersten Track."""
        return datetime.datetime.now().isoformat()

    def record(self, run_id: str, entry: dict, kind: str = KIND_SORT) -> None:
        runs = self.load_runs()
        if not runs or runs[-1]["id"] != run_id:
            runs.append({"id": run_id, "kind": kind, "entries": []})
        runs[-1]["entries"].append(entry)
        self._save(runs[-MAX_RUNS:])

    def replace_last_run(self, entries: list[dict]) -> None:
        runs = self.load_runs()
        run = runs.pop()
        if entries:
            runs.append({**run, "entries": entries})
        self._save(runs)

    def as_export(self) -> list[dict]:
        """Läufe für die Oberfläche, der neueste zuerst."""
        return [
            {
                "date": run["id"],
                # Läufe aus älteren Versionen haben keine Art, damals gab es nur das Einsortieren.
                "kind": run.get("kind", KIND_SORT),
                "tracks": [
                    {"track_name": Path(entry["target_path"]).name, "genre": Path(entry["target_path"]).parent.name}
                    for entry in run["entries"]
                ],
            }
            for run in reversed(self.load_runs())
        ]

    def _save(self, runs: list[dict]) -> None:
        # Erst daneben schreiben, damit ein Abbruch das Protokoll nicht beschädigt.
        self._path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self._path.with_suffix(".tmp")
        temporary.write_text(json.dumps(runs, indent=2, ensure_ascii=False), encoding="utf-8")
        temporary.replace(self._path)


def undo_last_run(library: RekordboxLibrary, history: History) -> list[dict]:
    runs = history.load_runs()
    if not runs:
        return []

    remaining = list(runs[-1]["entries"])
    results: list[dict] = []
    for entry in reversed(runs[-1]["entries"]):
        result = _undo_entry(library, entry)
        results.append(result)
        if result["status"] != "failed":
            remaining.remove(entry)
            history.replace_last_run(remaining)
    return results


def _load_names(entry: dict, key: str) -> TrackNames | None:
    # Einträge aus älteren Versionen enthalten noch keine Namen.
    names = entry.get(key)
    return TrackNames(**names) if names else None


def _undo_entry(library: RekordboxLibrary, entry: dict) -> dict:
    name = entry["track_name"]
    source = Path(entry["target_path"])
    if not source.exists():
        return {"track_name": name, "status": "skipped", "error": "Datei liegt nicht mehr am Zielort."}

    try:
        content = library.load_content(entry["content_id"]) if entry["content_id"] else None
        if entry.get("added_cover"):
            library.remove_cover(content, source)
            return {"track_name": name, "status": "restored"}
        library.move_track(
            content, source, Path(entry["source_path"]),
            add_genre=entry["removed_genre"], remove_genre=entry["added_genre"],
            names=_load_names(entry, "previous_names"), file_names=_load_names(entry, "previous_file_names"),
        )
    except Exception as e:
        return {"track_name": name, "status": "failed", "error": str(e)}
    return {"track_name": name, "status": "restored"}
