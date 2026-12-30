"""Setzt die Test-Bibliothek zurück und öffnet die App damit. Aufruf: npm run demo"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

from demo_library import create_library

DEMO = Path(__file__).resolve().parent
LIBRARY = DEMO / "library"

shutil.rmtree(LIBRARY, ignore_errors=True)
LIBRARY.mkdir()
profile = create_library(LIBRARY)
electron = subprocess.check_output(["node", "-p", "require('electron')"], cwd=DEMO.parent, text=True).strip()
print(f"Testdateien: {LIBRARY / 'DJ' / 'Neues'}", flush=True)
subprocess.run(
    [electron, str(DEMO.parent), f"--user-data-dir={profile}", *sys.argv[1:]],
    env={**os.environ, "DJ_SIDECAR_PYTHON": sys.executable, "DJ_SIDECAR_SCRIPT": str(DEMO / "sidecar.py")},
    check=True,
)
