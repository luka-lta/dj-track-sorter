from __future__ import annotations

import datetime
import shutil
from dataclasses import dataclass
from pathlib import Path
from uuid import uuid4

from analysis import AnalysisFiles
from file_tags import write_file_tags
from naming import TrackNames


class LibraryError(Exception):
    pass


@dataclass(frozen=True)
class TrackChange:
    """Tatsächliche Änderungen, damit ein Lauf exakt rückgängig gemacht werden kann."""

    added_genre: str | None = None
    removed_genre: str | None = None
    #: Namen vor der Änderung. None, wenn sie nicht angefasst wurden.
    previous_names: TrackNames | None = None
    previous_file_names: TrackNames | None = None


class RekordboxLibrary:
    """Schreibzugriffe auf die rekordbox-Datenbank, immer zusammen mit der Datei auf der Platte."""

    def __init__(self, rb_db) -> None:
        self._db = rb_db

    def load_content(self, content_id: str):
        return self._db.get_content(ID=content_id)

    def move_track(
        self,
        content,
        source: Path,
        target: Path,
        add_genre: str | None = None,
        remove_genre: str | None = None,
        names: TrackNames | None = None,
        file_names: TrackNames | None = None,
    ) -> TrackChange:
        """Verschiebt einen Track und schreibt Pfad, MyTags und Namen. Bei Fehlern bleibt alles beim Alten.

        `names` landet in rekordbox, `file_names` in den Metadaten der Datei.
        """
        # Beim Umbenennen kann das Ziel die Datei selbst sein, etwa wenn sich nur Großbuchstaben ändern.
        if target.exists() and not target.samefile(source):
            raise LibraryError(f"Zieldatei existiert bereits: {target}")
        target.parent.mkdir(parents=True, exist_ok=True)
        analysis = AnalysisFiles(self._analysis_directory(content))
        shutil.move(str(source), str(target))
        previous_file_names = None
        try:
            if file_names is not None:
                previous_file_names = write_file_tags(target, file_names)
            if content is None:
                return TrackChange(previous_file_names=previous_file_names)

            if target.name != source.name:
                analysis.rename(target.name)
            content.FolderPath = target.as_posix()
            content.FileNameL = target.name
            change = TrackChange(
                removed_genre=self._remove_genre(content, remove_genre),
                added_genre=self._add_genre(content, add_genre),
                previous_names=self._set_names(content, names),
                previous_file_names=previous_file_names,
            )
            self._db.commit()
            return change
        except Exception:
            try:
                analysis.restore()
                self._db.rollback()
                if previous_file_names is not None:
                    write_file_tags(target, previous_file_names)
            finally:
                shutil.move(str(target), str(source))
            raise

    def _analysis_directory(self, content) -> Path | None:
        if content is None or not content.AnalysisDataPath or self._db.share_directory is None:
            return None
        return (self._db.share_directory / content.AnalysisDataPath.strip("\\/")).parent

    def _set_names(self, content, names: TrackNames | None) -> TrackNames | None:
        if names is None:
            return None
        previous = TrackNames(content.Title, content.ArtistName)
        content.Title = names.title
        if names.artist != previous.artist:
            content.ArtistID = self._artist_id(names.artist)
        return previous

    def _artist_id(self, name: str | None) -> str | None:
        if not name:
            return None
        artist = self._db.get_artist(Name=name).first() or self._db.add_artist(name)
        return artist.ID

    def _find_mytag(self, name: str):
        return next(iter(self._db.get_my_tag(Name=name)), None)

    def _add_genre(self, content, genre: str | None) -> str | None:
        if genre is None:
            return None
        mytag = self._find_mytag(genre)
        if mytag is None:
            raise LibraryError(f"MyTag existiert nicht in rekordbox: {genre}")
        if any(song_tag.MyTagID == mytag.ID for song_tag in content.MyTags):
            return None

        from pyrekordbox.db6 import tables

        now = datetime.datetime.now()
        self._db.add(tables.DjmdSongMyTag.create(
            ID=str(uuid4()), MyTagID=mytag.ID, ContentID=content.ID, TrackNo=1,
            UUID=str(uuid4()), created_at=now, updated_at=now,
        ))
        return genre

    def _remove_genre(self, content, genre: str | None) -> str | None:
        if genre is None:
            return None
        song_tag = next((s for s in content.MyTags if s.MyTagName == genre), None)
        if song_tag is None:
            return None
        self._db.delete(song_tag)
        return genre
