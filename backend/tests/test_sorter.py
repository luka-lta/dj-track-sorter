from types import SimpleNamespace

from sorter import genre_from_content, build_plan

KNOWN_GENRES = {"Hardtechno", "Schranz"}


def make_content(folder_path: str, tag_names: list[str], content_id: str = "c1"):
    my_tags = [SimpleNamespace(MyTagName=name, MyTagID=name) for name in tag_names]
    return SimpleNamespace(FolderPath=folder_path, ID=content_id, MyTags=my_tags)


def test_genre_from_content_returns_known_tag():
    content = make_content("/x.mp3", ["Foo", "Schranz"])
    assert genre_from_content(content, KNOWN_GENRES) == "Schranz"


def test_genre_from_content_returns_none_when_no_known_tag():
    content = make_content("/x.mp3", ["Foo", "Bar"])
    assert genre_from_content(content, KNOWN_GENRES) is None


def test_genre_from_content_returns_none_when_no_tags():
    content = make_content("/x.mp3", [])
    assert genre_from_content(content, KNOWN_GENRES) is None


def test_build_plan_uses_existing_mytag_without_user_choice(tmp_path):
    track = tmp_path / "a.mp3"
    track.write_bytes(b"")
    content = make_content(str(track.resolve()), ["Schranz"])
    lookup = {str(track.resolve()): content}
    dj_root = tmp_path / "DJ"

    plan = build_plan([track], lookup, KNOWN_GENRES, dj_root, genre_choices={})

    assert plan == [{
        "track_name": "a.mp3",
        "track_path": str(track),
        "genre": "Schranz",
        "source": "mytag",
        "write_mytag": False,
        "previous_genre": None,
        "target_path": str(dj_root / "Schranz" / "a.mp3"),
        "warnings": [],
        "_content": content,
    }]


def test_build_plan_uses_user_choice_and_flags_write_mytag(tmp_path):
    track = tmp_path / "b.mp3"
    track.write_bytes(b"")
    content = make_content(str(track.resolve()), [])
    lookup = {str(track.resolve()): content}
    dj_root = tmp_path / "DJ"

    plan = build_plan(
        [track], lookup, KNOWN_GENRES, dj_root,
        genre_choices={"b.mp3": "Hardtechno"},
    )

    assert plan == [{
        "track_name": "b.mp3",
        "track_path": str(track),
        "genre": "Hardtechno",
        "source": "user",
        "write_mytag": True,
        "previous_genre": None,
        "target_path": str(dj_root / "Hardtechno" / "b.mp3"),
        "warnings": [],
        "_content": content,
    }]


def test_build_plan_uses_user_override_of_existing_mytag(tmp_path):
    track = tmp_path / "g.mp3"
    track.write_bytes(b"")
    content = make_content(str(track.resolve()), ["Schranz"])
    lookup = {str(track.resolve()): content}
    dj_root = tmp_path / "DJ"

    plan = build_plan(
        [track], lookup, KNOWN_GENRES, dj_root,
        genre_choices={"g.mp3": "Hardtechno"},
    )

    assert plan == [{
        "track_name": "g.mp3",
        "track_path": str(track),
        "genre": "Hardtechno",
        "source": "user",
        "write_mytag": True,
        "previous_genre": "Schranz",
        "target_path": str(dj_root / "Hardtechno" / "g.mp3"),
        "warnings": [],
        "_content": content,
    }]


def test_build_plan_skips_deselected_track_even_with_detected_genre(tmp_path):
    track = tmp_path / "i.mp3"
    track.write_bytes(b"")
    content = make_content(str(track.resolve()), ["Schranz"])
    lookup = {str(track.resolve()): content}
    dj_root = tmp_path / "DJ"

    plan = build_plan(
        [track], lookup, KNOWN_GENRES, dj_root,
        genre_choices={}, selected_tracks=set(),
    )

    assert plan == [{
        "track_name": "i.mp3",
        "track_path": str(track),
        "genre": None,
        "source": "skip",
        "write_mytag": False,
        "target_path": None,
        "warnings": ["Track wurde abgewählt."],
    }]


def test_build_plan_keeps_selected_track(tmp_path):
    track = tmp_path / "j.mp3"
    track.write_bytes(b"")
    content = make_content(str(track.resolve()), ["Schranz"])
    lookup = {str(track.resolve()): content}
    dj_root = tmp_path / "DJ"

    plan = build_plan(
        [track], lookup, KNOWN_GENRES, dj_root,
        genre_choices={}, selected_tracks={"j.mp3"},
    )

    assert plan[0]["source"] == "mytag"
    assert plan[0]["genre"] == "Schranz"


def test_build_plan_skips_track_with_no_choice(tmp_path):
    track = tmp_path / "c.mp3"
    track.write_bytes(b"")
    dj_root = tmp_path / "DJ"

    plan = build_plan([track], {}, KNOWN_GENRES, dj_root, genre_choices={})

    assert plan == [{
        "track_name": "c.mp3",
        "track_path": str(track),
        "genre": None,
        "source": "skip",
        "write_mytag": False,
        "target_path": None,
        "warnings": ["Track wurde nicht in der rekordbox-Datenbank gefunden."],
    }]


def test_build_plan_warns_when_target_exists(tmp_path):
    track = tmp_path / "d.mp3"
    track.write_bytes(b"")
    content = make_content(str(track.resolve()), ["Schranz"])
    lookup = {str(track.resolve()): content}
    dj_root = tmp_path / "DJ"
    existing_target = dj_root / "Schranz" / "d.mp3"
    existing_target.parent.mkdir(parents=True)
    existing_target.write_bytes(b"")

    plan = build_plan([track], lookup, KNOWN_GENRES, dj_root, genre_choices={})

    assert plan[0]["warnings"] == ["Zieldatei existiert bereits, Track wird übersprungen."]
