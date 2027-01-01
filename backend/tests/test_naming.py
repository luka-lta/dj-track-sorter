from pathlib import Path

import pytest

from naming import TrackNames, clean_names, to_file_name


@pytest.mark.parametrize(("stem", "title", "artist"), [
    ("Kobosil - BR3ATH3 (Extended Mix) [FREE DOWNLOAD]", "BR3ATH3 (Extended Mix)", "Kobosil"),
    ("Kobosil - BR3ATH3 (Extended Mix) - Free Download", "BR3ATH3 (Extended Mix)", "Kobosil"),
    ("Kobosil - BR3ATH3 - Extended Mix", "BR3ATH3 (Extended Mix)", "Kobosil"),
    ("Kobosil - BR3ATH3 [Extended Mix] OUT NOW", "BR3ATH3 (Extended Mix)", "Kobosil"),
    ("Luke_Noize_-_Fkn_Jump_FREE_DL", "Fkn Jump", "Luke Noize"),
    ("01 T78 - The Call", "The Call", "T78"),
    ("[Jayron] Jayron - PULL UP! [FREE DOWNLOAD]", "PULL UP!", "Jayron"),
    ("KUKO – Fühlst du den Schmerz", "Fühlst du den Schmerz", "KUKO"),
    ("50 Cent - In Da Club", "In Da Club", "50 Cent"),
    ("Freedom", "Freedom", None),
    ("Free Download", "Free Download", None),
    ("A - (B - C Remix)", "(B - C Remix)", "A"),
])
def test_clean_names_from_file_name(stem, title, artist):
    assert clean_names(stem, None, None) == TrackNames(title, artist)


@pytest.mark.parametrize(("title", "tag", "expected"), [
    # Der Kanal steht als Interpret im Tag, der echte Interpret im Titel.
    ("Rihanna - Diamonds (KRENON Edit)", "Bats Music", TrackNames("Diamonds (KRENON Edit)", "Rihanna")),
    ("HEROINE - Samuel Moriero Remix", "LOST IN RAVE - Channel",
     TrackNames("HEROINE (Samuel Moriero Remix)", "LOST IN RAVE")),
    ("Julian Wild & Creeds - Self Aware Remix", "Creeds， Julian Wild",
     TrackNames("Self Aware Remix", "Julian Wild & Creeds")),
    ("Untergang", "Klangkuenstler", TrackNames("Untergang", "Klangkuenstler")),
])
def test_clean_names_from_tags(title, tag, expected):
    assert clean_names("download", title, tag) == expected


def test_clean_names_takes_missing_version_from_file_name():
    names = clean_names("JAY P - Monsters (JAY P SCHRANZ EDIT) [TTL]", "Monsters", "JAY P")

    assert names == TrackNames("Monsters (JAY P SCHRANZ EDIT)", "JAY P")


@pytest.mark.parametrize("stem", ["", " ", "[]", "-", "___", "🔥"])
def test_clean_names_survives_unusual_names(stem):
    clean_names(stem, None, None)


@pytest.mark.parametrize(("title", "expected"), [
    ("Silence (Extended Mix)", "Silence (Extended Mix).mp3"),
    ("Sexy B*tch (Techno/Schranz Edit)", "Sexy Btch (Techno Schranz Edit).mp3"),
    ("???", "original.mp3"),
])
def test_to_file_name_uses_title_and_version(title, expected):
    assert to_file_name(TrackNames(title, "Artist"), Path("original.mp3")) == expected
