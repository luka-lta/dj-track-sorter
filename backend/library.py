from __future__ import annotations

import datetime
import shutil
from dataclasses import dataclass
from pathlib import Path
from uuid import uuid4


class LibraryError(Exception):
    pass


@dataclass(frozen=True)
class TagChange:
    """Tatsächlich geänderte MyTags, damit ein Lauf exakt rückgängig gemacht werden kann."""

    added: str | None = None
    removed: str | None = None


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
    ) -> TagChange:
        """Verschiebt einen Track und schreibt Pfad und MyTags. Bei Fehlern bleibt alles beim Alten."""
        if target.exists():
            raise LibraryError(f"Zieldatei existiert bereits: {target}")
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(source), str(target))
        if content is None:
            return TagChange()

        try:
            # Die Analysedateien enthalten nur "?/<Dateiname>" und bleiben daher gültig.
            content.FolderPath = target.as_posix()
            change = TagChange(
                removed=self._remove_genre(content, remove_genre),
                added=self._add_genre(content, add_genre),
            )
            self._db.commit()
            return change
        except Exception:
            try:
                self._db.rollback()
            finally:
                shutil.move(str(target), str(source))
            raise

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
