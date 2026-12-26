# DJ Track Sorter

Desktop-App, die neue DJ-Tracks anhand ihrer rekordbox-MyTags in Genre-Ordner sortiert. Pfad und Genre
werden dabei direkt in rekordbox aktualisiert, sodass kein Track neu verknüpft werden muss.

## Ablauf

1. Neue Tracks im Neu-Ordner ablegen und in rekordbox importieren.
2. rekordbox beenden. Die App schreibt nur, wenn rekordbox nicht läuft.
3. In der App reinhören, Genres vergeben und die Vorschau prüfen.
4. Ausführen. Jeder Track landet in `<DJ-Root>/<Genre>/`.

Die Genres stammen aus der MyTag-Kategorie `Genre` in rekordbox.

## Funktionen

- **Player** mit der Waveform aus rekordbox
- **Vorschläge** anhand bereits getaggter Tracks desselben Artists oder Labels
- **Duplikat-Hinweis**, wenn ein Track unter anderem Namen oder in anderem Format schon existiert
- **Suche, Filter und Genre für mehrere Tracks** auf einmal
- **Rückgängig** für die letzten 20 Läufe
- **DRY RUN** in den Einstellungen simuliert einen Lauf, ohne etwas zu ändern

## Tasten

| Taste | Aktion |
|---|---|
| `↑` / `↓` | Vorheriger / nächster Track, spielt bei laufender Wiedergabe direkt weiter |
| Leertaste | Play / Pause |
| `←` / `→` | 10 Sekunden spulen |
| `1`–`9` | Genre setzen, Belegung in den Einstellungen |
| `0` | Genre-Auswahl zurücksetzen |
| `x` | Track markieren oder abwählen |
| `/` | Suche |

## Backups

Vor jedem Lauf wird die rekordbox-Datenbank gesichert. Die letzten 10 Backups liegen hier:

- macOS: `~/Library/Application Support/dj-track-sorter/backups`
- Windows: `%APPDATA%\dj-track-sorter\backups`

Zum Wiederherstellen rekordbox beenden, im rekordbox-Datenordner `master.db-wal` und `master.db-shm` löschen
und alle Dateien aus dem Backup-Ordner dorthin kopieren. Verschobene Audiodateien sind nicht Teil des Backups.

## Entwicklung

Voraussetzungen: Node.js ab Version 20 und Python ab Version 3.12.

```bash
npm install
pip install -r backend/requirements.txt
npm start
```

| Befehl | Zweck |
|---|---|
| `npm run typecheck` | TypeScript prüfen |
| `npm run test:backend` | Backend-Tests |
| `npm run dist` | Installer bauen, benötigt ein venv mit den Abhängigkeiten in `backend/.venv` |

Die Oberfläche (`src/`, React) spricht über Electron (`main/`) mit einem Python-Prozess (`backend/`), der per
[pyrekordbox](https://github.com/dylanljones/pyrekordbox) auf die Datenbank zugreift.

## Release

Einen Tag wie `v0.2.0` pushen. GitHub Actions baut die Installer und veröffentlicht sie als Release.
Installierte Apps laden das Update beim nächsten Start.
