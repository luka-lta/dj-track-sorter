from pathlib import Path

import pytest

from insights import DuplicateIndex, GenreSuggester, normalize_name, to_camelot


@pytest.mark.parametrize(("key", "expected"), [
    ("Em", "9A"), ("C", "8B"), ("G#m", "1A"), ("Abm", "1A"), ("C#", "3B"), ("Gb", "2B"),
    ("9A", "9A"), ("unbekannt", "unbekannt"), ("", None), (None, None),
])
def test_to_camelot_unifies_notation(key, expected):
    assert to_camelot(key) == expected


@pytest.mark.parametrize(("first", "second"), [
    ("01 - Untergang", "Untergang"),
    ("Untergang (1)", "untergang"),
    ("Untergang (Original Mix)", "Untergang"),
    ("Für Dich", "Fu\u0308r Dich"),
])
def test_normalize_name_ignores_irrelevant_differences(first, second):
    assert normalize_name(first) == normalize_name(second)


@pytest.mark.parametrize(("first", "second"), [
    ("Untergang (Extended Mix)", "Untergang"),
    ("Untergang (Kobosil Remix)", "Untergang"),
    ("999999999 - X", "X"),
])
def test_normalize_name_keeps_different_versions_apart(first, second):
    assert normalize_name(first) != normalize_name(second)


def make_track(tmp_path: Path, name: str) -> Path:
    path = tmp_path / name
    path.write_bytes(b"audio")
    return path


def test_duplicate_index_finds_same_track_in_other_format(tmp_path):
    index = DuplicateIndex()
    existing = make_track(tmp_path, "Track.flac")
    index.add(existing, None, None, None)

    assert index.find(tmp_path / "Track.mp3", None, None, 200) == [str(existing)]


@pytest.mark.parametrize(("length", "is_duplicate"), [(205, True), (206, False)])
def test_duplicate_index_compares_length(tmp_path, length, is_duplicate):
    index = DuplicateIndex()
    index.add(make_track(tmp_path, "Track.flac"), None, None, length)

    assert bool(index.find(tmp_path / "Track.mp3", None, None, 200)) is is_duplicate


def test_duplicate_index_ignores_itself_and_deleted_files(tmp_path):
    index = DuplicateIndex()
    track = make_track(tmp_path, "Track.mp3")
    index.add(track, None, None, None)
    index.add(tmp_path / "gelöscht" / "Track.mp3", None, None, None)

    assert index.find(track, None, None, None) == []


def test_duplicate_index_ignores_names_without_letters(tmp_path):
    index = DuplicateIndex()
    index.add(make_track(tmp_path, "---.mp3"), None, None, None)

    assert index.find(tmp_path / "___.mp3", None, None, None) == []


def test_suggester_prefers_artist_over_label():
    suggester = GenreSuggester()
    suggester.add("artist", None, "Schranz")
    suggester.add(None, "label", "Techno")
    suggester.add(None, "label", "Techno")

    assert suggester.suggest("artist", "label")["genre"] == "Schranz"
    assert suggester.suggest(None, "label")["genre"] == "Techno"


def test_suggester_returns_none_without_clear_majority():
    suggester = GenreSuggester()
    suggester.add("artist", None, "Schranz")
    suggester.add("artist", None, "Techno")

    assert suggester.suggest("artist", None) is None


def test_suggester_returns_none_for_unknown_or_missing_artist():
    assert GenreSuggester().suggest("unknown", None) is None
    assert GenreSuggester().suggest(None, None) is None
