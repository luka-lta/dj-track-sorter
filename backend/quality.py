"""Bitrate der Audiodateien und die Frage, ob sie für laute Anlagen reicht."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import mutagen
from mutagen.mp3 import BitrateMode

LOSSLESS_EXTENSIONS = {".wav", ".aiff", ".aif", ".flac"}

BITS_PER_KILOBIT = 1000

#: Mindestwerte in kbit/s. AAC klingt bei gleicher Bitrate besser als MP3.
MIN_MP3_BITRATE = 256
MIN_AAC_BITRATE = 160

#: Bei variabler Bitrate entspricht schon dieser Durchschnitt einer hohen Qualitätsstufe.
MIN_VARIABLE_MP3_BITRATE = 190


@dataclass(frozen=True)
class Quality:
    #: In kbit/s. None bei verlustfreien und unlesbaren Dateien.
    bitrate: int | None = None
    is_low: bool = False


def load_quality(track: Path, known_bitrate: int | None) -> Quality:
    """Nutzt den Wert aus rekordbox. Auffällige Werte werden in der Datei nachgeprüft."""
    extension = track.suffix.lower()
    if extension in LOSSLESS_EXTENSIONS:
        return Quality()
    minimum = MIN_MP3_BITRATE if extension == ".mp3" else MIN_AAC_BITRATE
    if known_bitrate and known_bitrate >= minimum:
        return Quality(known_bitrate)

    info = _load_info(track)
    bitrate = round(getattr(info, "bitrate", 0) / BITS_PER_KILOBIT)
    if not bitrate:
        return Quality()
    if getattr(info, "bitrate_mode", None) in (BitrateMode.VBR, BitrateMode.ABR):
        minimum = MIN_VARIABLE_MP3_BITRATE
    return Quality(bitrate, bitrate < minimum)


def _load_info(track: Path) -> object | None:
    try:
        audio = mutagen.File(track)
    except (mutagen.MutagenError, OSError):
        return None
    return audio.info if audio is not None else None
