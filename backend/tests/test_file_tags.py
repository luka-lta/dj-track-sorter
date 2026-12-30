import wave
from pathlib import Path

import pytest
from mutagen.id3 import ID3, TIT2, TPE1

from file_tags import FileTags, read_file_tags, write_file_tags
from naming import TrackNames

#: Stiller MPEG-1-Layer-3-Frame mit 128 kbit/s und 44,1 kHz
MP3_FRAME = b"\xff\xfb\x90\x00" + bytes(413)


def make_mp3(path: Path) -> Path:
    path.write_bytes(MP3_FRAME * 20)
    return path


def make_wav(path: Path) -> Path:
    with wave.open(str(path), "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(44100)
        file.writeframes(bytes(2000))
    return path


@pytest.mark.parametrize(("make", "name"), [(make_mp3, "a.mp3"), (make_wav, "a.wav")])
def test_write_and_restore_names(tmp_path, make, name):
    path = make(tmp_path / name)

    previous = write_file_tags(path, TrackNames("Fühlst du", "KUKO"))
    assert read_file_tags(path) == FileTags("Fühlst du", "KUKO")

    write_file_tags(path, previous)
    assert read_file_tags(path) == FileTags()


@pytest.mark.parametrize("version", [3, 4])
def test_write_keeps_id3_version_and_audio(tmp_path, version):
    path = make_mp3(tmp_path / "a.mp3")
    tags = ID3()
    tags.add(TIT2(encoding=3, text=["Alt"]))
    tags.add(TPE1(encoding=3, text=["Kanal"]))
    tags.save(path, v2_version=version)

    write_file_tags(path, TrackNames("Neu", "KUKO"))

    assert ID3(path).version == (2, version, 0)
    assert MP3_FRAME * 20 in path.read_bytes()


def test_unreadable_file_has_no_tags(tmp_path):
    path = tmp_path / "a.mp3"
    path.write_bytes(b"kein Audio")

    assert read_file_tags(path) == FileTags()
    assert write_file_tags(path, TrackNames("Neu", None)) is None
