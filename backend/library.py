from __future__ import annotations

import datetime
import hashlib
import shutil
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import quote
from uuid import uuid4

from analysis import AnalysisFiles
from covers import Cover
from file_tags import has_cover, write_cover, write_file_tags
from naming import TrackNames


#: Länge des ersten Ordnernamens, unter dem rekordbox die Cover ablegt
ARTWORK_PREFIX_LENGTH = 3

COVER_FILE_NAMES = {"large": "artwork.jpg", "medium": "artwork_m.jpg", "small": "artwork_s.jpg"}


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

    def add_cover(self, content, track: Path, cover: Cover) -> None:
        """Schreibt das Cover in die Datei und rekordbox. Bei Fehlern bleibt alles beim Alten."""
        if has_cover(track) or (content is not None and content.ImagePath):
            raise LibraryError("Track hat schon ein Cover")
        write_cover(track, cover.large)
        if content is None:
            return
        try:
            self._add_artwork(content, cover)
            self._db.commit()
        except Exception:
            try:
                self._db.rollback()
                self._delete_artwork_files(content)
            finally:
                write_cover(track, None)
            raise

    def remove_cover(self, content, track: Path) -> None:
        """Nimmt `add_cover` zurück."""
        if content is not None and content.ImagePath:
            from pyrekordbox.db6 import tables

            for file in self._db.query(tables.ContentFile).filter_by(ContentID=content.ID, Path=content.ImagePath):
                self._db.delete(file)
            content.ImagePath = ""
            self._db.commit()
            self._delete_artwork_files(content)
        write_cover(track, None)

    def _add_artwork(self, content, cover: Cover) -> None:
        from pyrekordbox.db6 import tables

        directory = self._artwork_directory(content)
        directory.mkdir(parents=True, exist_ok=True)
        for size, name in COVER_FILE_NAMES.items():
            (directory / name).write_bytes(getattr(cover, size))

        path = directory / COVER_FILE_NAMES["large"]
        image_path = f"/{path.relative_to(self._db.share_directory).as_posix()}"
        now = datetime.datetime.now()
        content.ImagePath = image_path
        self._db.add(tables.ContentFile.create(
            ID=f"{content.UUID}_{quote(image_path, safe='')}", ContentID=content.ID, Path=image_path,
            Hash=hashlib.md5(cover.large).hexdigest(), Size=len(cover.large), rb_local_path=path.as_posix(),
            UUID=str(uuid4()), created_at=now, updated_at=now,
        ))

    def _artwork_directory(self, content) -> Path:
        if not content.UUID or self._db.share_directory is None:
            raise LibraryError("Cover-Ordner von rekordbox nicht gefunden")
        prefix, rest = content.UUID[:ARTWORK_PREFIX_LENGTH], content.UUID[ARTWORK_PREFIX_LENGTH:]
        return self._db.share_directory / "PIONEER" / "Artwork" / prefix / rest

    def _delete_artwork_files(self, content) -> None:
        directory = self._artwork_directory(content)
        for name in COVER_FILE_NAMES.values():
            (directory / name).unlink(missing_ok=True)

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
