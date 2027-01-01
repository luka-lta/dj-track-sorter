from __future__ import annotations

import datetime
from pathlib import Path
from uuid import uuid4

import pytest
from pyrekordbox import Rekordbox6Database
from pyrekordbox.db6 import tables
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import NullPool

from settings import DEFAULT_SETTINGS, save_settings

NOW = datetime.datetime(2026, 1, 1, 12, 0, 0)
GENRES = ("Hardtechno", "Schranz")


class LibraryFixture:
    """Unverschlüsselte rekordbox-Datenbank samt Ordnerstruktur in einem temporären Verzeichnis."""

    def __init__(self, root: Path) -> None:
        self.neu_dir = root / "DJ" / "Neues"
        self.dj_root = root / "DJ"
        self.db_dir = root / "rekordbox"
        self.settings_path = root / "config" / "settings.json"
        self.neu_dir.mkdir(parents=True)
        self.db_dir.mkdir()
        self.is_rekordbox_running = False
        self.events: list[tuple[str, dict]] = []
        self._engine = create_engine(f"sqlite:///{self.db_dir / 'master.db'}", poolclass=NullPool)
        # Die echte Datenbank erlaubt NULL, die Modelle von pyrekordbox deklarieren das aber nicht.
        for table in tables.Base.metadata.tables.values():
            for column in table.columns:
                column.nullable = not column.primary_key
        tables.Base.metadata.create_all(self._engine)
        self._insert(tables.AgentRegistry(
            registry_id="localUpdateCount", int_1=1, date_1=NOW, date_2=NOW, created_at=NOW, updated_at=NOW,
        ))
        self._insert(tables.DjmdMyTag(ID="genre", Name="Genre", ParentID="root", created_at=NOW, updated_at=NOW))
        for genre in GENRES:
            self._insert(tables.DjmdMyTag(
                ID=genre, Name=genre, ParentID="genre", created_at=NOW, updated_at=NOW,
            ))
        save_settings(self.settings_path, {
            **DEFAULT_SETTINGS,
            "neu_dir": str(self.neu_dir), "dj_root": str(self.dj_root),
            "known_genres": list(GENRES), "dry_run": False,
        })

    @property
    def deps(self) -> dict:
        return {
            "settings_path": self.settings_path,
            "emit": lambda event, payload: self.events.append((event, payload)),
        }

    def open(self) -> Rekordbox6Database:
        return Rekordbox6Database(path=self.db_dir / "master.db", db_dir=self.db_dir, unlock=False)

    def add_artist(self, artist_id: str, name: str) -> None:
        self._insert(tables.DjmdArtist(ID=artist_id, Name=name, created_at=NOW, updated_at=NOW))

    def add_track(self, content_id: str, path: Path, genre: str | None = None, **columns) -> Path:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"audio")
        self._insert(tables.DjmdContent(
            ID=content_id, FolderPath=str(path.resolve()), FileNameL=path.name,
            created_at=NOW, updated_at=NOW, **{"UUID": str(uuid4()), **columns},
        ))
        if genre:
            self._insert(tables.DjmdSongMyTag(
                ID=f"{content_id}-{genre}", MyTagID=genre, ContentID=content_id,
                created_at=NOW, updated_at=NOW,
            ))
        return path

    def folder_path(self, content_id: str) -> str:
        with Session(self._engine) as session:
            return session.get(tables.DjmdContent, content_id).FolderPath

    def names(self, content_id: str) -> tuple[str | None, str | None]:
        with Session(self._engine) as session:
            content = session.get(tables.DjmdContent, content_id)
            return content.Title, content.ArtistName

    def genres(self, content_id: str) -> list[str]:
        with Session(self._engine) as session:
            return sorted(tag.MyTagName for tag in session.get(tables.DjmdContent, content_id).MyTags)

    def _insert(self, row) -> None:
        with Session(self._engine) as session:
            session.add(row)
            session.commit()


@pytest.fixture
def library_fixture(tmp_path, monkeypatch) -> LibraryFixture:
    fixture = LibraryFixture(tmp_path)
    monkeypatch.setattr("db.open_db", fixture.open)
    monkeypatch.setattr("db.is_rekordbox_running", lambda: fixture.is_rekordbox_running)
    # commit() prüft selbst noch einmal, ob rekordbox läuft.
    monkeypatch.setattr(
        "pyrekordbox.db6.database.get_rekordbox_pid", lambda: int(fixture.is_rekordbox_running),
    )
    return fixture
