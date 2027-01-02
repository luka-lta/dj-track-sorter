"""Legt eine Test-Bibliothek mit erzeugten Audiodateien und eigener rekordbox-Datenbank an."""
from __future__ import annotations

import json
import math
import struct
import sys
import wave
from dataclasses import dataclass
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent / "backend"
sys.path[:0] = [str(BACKEND), str(BACKEND / "tests")]

from conftest import LibraryFixture  # noqa: E402
from settings import save_settings  # noqa: E402
from test_clean_execute import make_analysis  # noqa: E402
from test_file_tags import make_mp3  # noqa: E402

SAMPLE_RATE = 22050
DURATION_SECONDS = 30
AMPLITUDE = 20000

#: rekordbox speichert BPM als Ganzzahl mit zwei Nachkommastellen.
BPM_FACTOR = 100


@dataclass(frozen=True)
class DemoTrack:
    file_name: str
    bpm: int
    title: str | None = None
    artist: str | None = None
    is_imported: bool = True
    #: Bereits einsortiert. None bedeutet, der Track liegt noch im Eingang.
    genre: str | None = None


TRACKS = (
    DemoTrack("Nachtwerk - Stahlregen (Extended Mix) [FREE DOWNLOAD].wav", 155,
              "Nachtwerk - Stahlregen (Extended Mix) [FREE DOWNLOAD]"),
    DemoTrack("Luna_Voss_-_Neonherz_Kortex_Schranz_Edit_FREE_DL.wav", 160,
              "Luna Voss - Neonherz (Kortex Schranz Edit) FREE DL", "Bass Kanal"),
    DemoTrack("Kortex - Puls - Extended Mix (320kbps).wav", 150, "Kortex - Puls - Extended Mix (320kbps)"),
    DemoTrack("[Rave Kanal] Mira Kant - Vollmond (Original Mix) OUT NOW.wav", 148,
              "Mira Kant - Vollmond (Original Mix) OUT NOW", "Rave Kanal"),
    DemoTrack("Betonherz.wav", 152, "Betonherz", "Nachtwerk"),
    DemoTrack("Tom Falk - Nicht importiert (Radio Edit) [FREE DL].wav", 145, is_imported=False),
    DemoTrack("Kortex - Eisenfaust (Extended Mix) [FREE DL].wav", 155,
              "Kortex - Eisenfaust (Extended Mix) [FREE DL]", "Bass Kanal", genre="Hardtechno"),
    DemoTrack("Mitternacht.wav", 150, "Mitternacht", "Mira Kant", genre="Hardtechno"),
    DemoTrack("Luna Voss - Mitternacht.wav", 158, "Mitternacht", "Luna Voss", genre="Hardtechno"),
    DemoTrack("Nachtwerk_-_Funkenflug_OUT_NOW.wav", 162, "Nachtwerk - Funkenflug OUT NOW", genre="Schranz"),
)


def create_library(root: Path) -> Path:
    """Liefert das Profilverzeichnis für die App."""
    library = LibraryFixture(root)
    for number, track in enumerate(TRACKS):
        folder = library.dj_root / track.genre if track.genre else library.neu_dir
        folder.mkdir(exist_ok=True)
        path = folder / track.file_name
        if track.is_imported:
            _import_track(library, f"demo{number}", track, path)
        _write_kick_loop(path, track.bpm)

    _add_problems(library)
    _add_known_tracks(library)

    profile = root / "profile"
    settings = json.loads(library.settings_path.read_text())
    save_settings(profile / "settings.json", {**settings, "setup_done": True})
    return profile


def _add_problems(library: LibraryFixture) -> None:
    """Je ein Beispiel für jeden Fund der Ansicht „Prüfen“."""
    hardtechno, schranz = library.dj_root / "Hardtechno", library.dj_root / "Schranz"
    library.add_artist("copy", "Mira Kant")
    for content_id, name in (("copy1", "Mitternacht (Live).mp3"), ("copy2", "Mira Kant - Mitternacht (Live).mp3")):
        make_mp3(library.add_track(
            content_id, hardtechno / name, "Hardtechno", Title="Mitternacht (Live)", ArtistID="copy",
        ))
    make_mp3(library.add_track("misplaced", schranz / "Falsch abgelegt.mp3", "Hardtechno", Title="Falsch abgelegt"))
    library.add_track("missing", schranz / "Verschwunden.mp3", "Schranz", Title="Verschwunden").unlink()
    make_mp3(schranz / "Nie importiert.mp3")


def _add_known_tracks(library: LibraryFixture) -> None:
    """Veröffentlichte Titel ohne Cover, damit „Cover ergänzen“ etwas findet. Der Ton ist Stille."""
    library.add_artist("daft", "Daft Punk")
    for content_id, title in (("daft1", "Around the World (Extended Mix)"), ("daft2", "One More Time (Demo Remix)")):
        make_mp3(library.add_track(
            content_id, library.dj_root / "Hardtechno" / f"{title}.mp3", "Hardtechno", Title=title, ArtistID="daft",
        ))


def _import_track(library: LibraryFixture, content_id: str, track: DemoTrack, path: Path) -> None:
    columns = {"Title": track.title, "BPM": track.bpm * BPM_FACTOR, "Length": DURATION_SECONDS}
    if track.artist:
        library.add_artist(content_id, track.artist)
        columns["ArtistID"] = content_id
    analysis = library.db_dir / "share" / "PIONEER" / "USBANLZ" / content_id / "ANLZ0000.DAT"
    analysis.parent.mkdir(parents=True)
    analysis.write_bytes(make_analysis(track.file_name))
    library.add_track(
        content_id, path, track.genre, AnalysisDataPath=f"/PIONEER/USBANLZ/{content_id}/ANLZ0000.DAT", **columns,
    )


def _write_kick_loop(path: Path, bpm: int) -> None:
    """Einfache Bassdrum: Ein abfallender Sinuston pro Schlag."""
    seconds_per_beat = 60 / bpm
    samples = bytearray()
    for index in range(DURATION_SECONDS * SAMPLE_RATE):
        time = (index / SAMPLE_RATE) % seconds_per_beat
        phase = 2 * math.pi * (45 * time + 12 * (1 - math.exp(-30 * time)))
        samples += struct.pack("<h", int(AMPLITUDE * math.sin(phase) * math.exp(-9 * time)))
    with wave.open(str(path), "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(SAMPLE_RATE)
        file.writeframes(bytes(samples))
