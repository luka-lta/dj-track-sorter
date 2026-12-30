"""Startet das Backend mit der Test-Datenbank. Die echte rekordbox-Bibliothek wird nie geöffnet."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

import pyrekordbox.db6.database  # noqa: E402
from pyrekordbox import Rekordbox6Database  # noqa: E402

import db  # noqa: E402
from ipc import run_loop  # noqa: E402

settings_path = Path(sys.argv[1])
db_dir = settings_path.parent.parent / "rekordbox"

db.open_db = lambda: Rekordbox6Database(path=db_dir / "master.db", db_dir=db_dir, unlock=False)
# Ein laufendes rekordbox stört nicht, da es diese Datenbank nicht kennt.
db.is_rekordbox_running = lambda: False
pyrekordbox.db6.database.get_rekordbox_pid = lambda: 0

run_loop(sys.stdin, sys.stdout, settings_path)
