"""Zerlegt Titel und Dateinamen von Downloads in Interpret, Titel und Version."""
from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

VERSION_WORDS = (
    r"(?:re)?mix|edit|rework|bootleg|version|vip|flip|mash-?up|remaster(?:ed)?|extended|instrumental|dub|refix"
)
VERSION = re.compile(rf"\b(?:{VERSION_WORDS})\b", re.IGNORECASE)

#: Werbung und Herkunftsangaben, die nicht zum Titel gehören.
JUNK_WORDS = (
    r"free\s*(?:extended\s*)?(?:download|dl)(?:\s*extended)?|full\s+version\s+in\s+dl|out\s+now"
    r"|\d{3}\s*kbps|klickaud|forhub\s+soundcloud\s+to\s+mp3|ttl"
)
JUNK_BRACKET = re.compile(rf"[(\[]\s*(?:{JUNK_WORDS})\s*[!.]*\s*[)\]]", re.IGNORECASE)
#: "TTL" allein könnte ein echter Titel sein und wird daher nur in Klammern entfernt.
JUNK_BARE = re.compile(rf"(?<!\w)(?:{JUNK_WORDS.removesuffix('|ttl')})(?!\w)", re.IGNORECASE)

#: "[PREMIERE] Artist - Titel" oder "Kanal Premiere// Artist - Titel"
PREMIERE = re.compile(r"^.*?\bpremiere\b[\s:|/\])]*(?=\S.*\s-\s)", re.IGNORECASE)

SEPARATOR = re.compile(r"\s+[-–—]\s+|(?<=\w)-\s+")
TRACK_NUMBER = re.compile(r"^(?:0\d|\d{1,3}\.)(?:\s*[-.]\s*|\s+)(?=\S)")
CHANNEL_SUFFIX = re.compile(r"\s+-\s+(?:Channel|Topic)$")
FULL_WIDTH = str.maketrans({"，": ", ", "｜": "|", "＊": "*", "：": ":", "？": "?", "＂": '"', "／": "/"})

#: Unter Windows oder macOS in Dateinamen nicht erlaubt.
FORBIDDEN_IN_FILE_NAME = re.compile(r"[<>:/\\|\x00-\x1f]")
#: Ebenfalls nicht erlaubt, stehen aber mitten im Wort ("B*tch") und fallen daher ohne Leerzeichen weg.
FORBIDDEN_IN_WORD = re.compile(r'["?*]')


@dataclass(frozen=True)
class TrackNames:
    title: str | None
    artist: str | None


def clean_names(stem: str, title: str | None, artist: str | None) -> TrackNames:
    """Ermittelt Interpret und Titel samt Version. Vorhandene Tags sind genauer als der Dateiname."""
    artist = _clean_artist(artist)
    from_stem = _parse(TRACK_NUMBER.sub("", re.sub(r"^\[[^\]]*\]\s*(?=\S)", "", _to_spaces(stem))), artist)
    if not title or not title.strip():
        return from_stem

    names = _parse(_to_spaces(title), artist)
    # Manche Downloader lassen die Version im Titel weg, im Dateinamen steht sie aber noch.
    if from_stem.title.casefold().startswith(f"{names.title} (".casefold()):
        return TrackNames(from_stem.title, names.artist or from_stem.artist)
    return TrackNames(names.title, names.artist or from_stem.artist)


def to_file_name(names: TrackNames, original: Path, with_artist: bool = False) -> str:
    """Liefert "Titel (Version).mp3", auf Wunsch mit vorangestelltem Interpreten."""
    parts = [names.artist, names.title] if with_artist else [names.title]
    text = " - ".join(part for part in parts if part)
    stem = _collapse(FORBIDDEN_IN_FILE_NAME.sub(" ", FORBIDDEN_IN_WORD.sub("", text))).rstrip(". ")
    return f"{stem}{original.suffix}" if stem else original.name


def _parse(text: str, artist: str | None) -> TrackNames:
    cleaned = _remove_junk(text)
    if not cleaned:
        return TrackNames(_collapse(text), artist)

    segments = _split(cleaned)
    if len(segments) == 1:
        return TrackNames(cleaned, artist)

    if _ends_with_version(segments, artist):
        version = segments.pop()
        segments[-1] = f"{segments[-1]} ({version})"
    if len(segments) == 1:
        return TrackNames(segments[0], artist)

    *prefix, title = segments
    # Steht der Interpret im Titel, ist das Interpret-Tag oft nur der Name des Uploaders.
    prefix_artist = ", ".join(prefix)
    is_same = artist is not None and _letters(artist) == _letters(prefix_artist)
    return TrackNames(title, artist if is_same else prefix_artist)


def _ends_with_version(segments: list[str], artist: str | None) -> bool:
    """Unterscheidet "Titel - Artist Remix" von "Artist - Titel Remix"."""
    version = segments[-1]
    if "(" in version or not VERSION.search(version):
        return False
    if len(segments) > 2 or VERSION.search(segments[0]):
        return True
    if artist is None:
        return False
    first = _letters(segments[0])
    return not any(_letters(name) in first for name in _split_artists(artist) if _letters(name))


def _remove_junk(text: str) -> str:
    text = JUNK_BRACKET.sub(" ", text)
    text = JUNK_BARE.sub(" ", text)
    text = PREMIERE.sub("", _collapse(text))
    # In eckigen Klammern stehen Labels und Kanäle, außer es ist eine Version.
    text = re.sub(r"\[([^\]]*)\]", lambda m: f"({m[1]})" if VERSION.search(m[1]) else " ", text)
    text = re.sub(r"\(\s*\)", " ", text)
    text = re.sub(r"\(\s*([^()]*?)\s*\)", r"(\1)", text)
    return re.sub(r"^(?:[-–—|/]\s+)+|(?:\s+[-–—|/])+$", "", _collapse(text)).strip()


def _split(text: str) -> list[str]:
    """Trennt an Bindestrichen, aber nicht innerhalb von Klammern."""
    segments: list[str] = []
    start = 0
    for match in SEPARATOR.finditer(text):
        before = text[:match.start()]
        if before.count("(") > before.count(")"):
            continue
        segments.append(text[start:match.start()].strip())
        start = match.end()
    segments.append(text[start:].strip())
    return [segment for segment in segments if segment]


def _clean_artist(artist: str | None) -> str | None:
    if not artist:
        return None
    text = CHANNEL_SUFFIX.sub("", _collapse(artist.translate(FULL_WIDTH)))
    return ", ".join(dict.fromkeys(name.strip() for name in text.split(",") if name.strip())) or None


def _split_artists(artist: str) -> list[str]:
    return re.split(r"\s*(?:,|&|\bx\b|\bvs\b|\s-\s)\s*", artist, flags=re.IGNORECASE)


def _to_spaces(text: str) -> str:
    text = text.translate(FULL_WIDTH)
    # Einzelne Unterstriche in normal geschriebenen Titeln bleiben stehen.
    return text if " " in text.strip() else text.replace("_", " ")


def _letters(text: str) -> str:
    return "".join(char for char in text.casefold() if char.isalnum())


def _collapse(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()
