import pytest

from quality import Quality, load_quality
from test_file_tags import make_mp3, make_wav


@pytest.mark.parametrize("known_bitrate", [None, 0, 32])
def test_low_bitrate_is_read_from_file(tmp_path, known_bitrate):
    path = make_mp3(tmp_path / "a.mp3")

    assert load_quality(path, known_bitrate) == Quality(128, is_low=True)


@pytest.mark.parametrize(("name", "bitrate"), [("a.mp3", 256), ("a.mp3", 320), ("a.m4a", 160)])
def test_good_bitrate_from_rekordbox_is_trusted(tmp_path, name, bitrate):
    assert load_quality(tmp_path / name, bitrate) == Quality(bitrate)


def test_lossless_file_has_no_bitrate(tmp_path):
    assert load_quality(make_wav(tmp_path / "a.wav"), 1411) == Quality()


def test_unreadable_file_is_not_reported(tmp_path):
    path = tmp_path / "a.mp3"
    path.write_bytes(b"kaputt")

    assert load_quality(path, None) == Quality()
