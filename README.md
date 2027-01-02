# DJ Track Sorter

Desktop-App, die neue DJ-Tracks anhand ihrer rekordbox-MyTags in Genre-Ordner sortiert. Pfad und Genre
werden dabei direkt in rekordbox aktualisiert, sodass kein Track neu verknüpft werden muss.

## Ablauf

1. Neue Tracks im Neu-Ordner ablegen und in rekordbox importieren.
2. rekordbox beenden. Die App schreibt nur, wenn rekordbox nicht läuft.
3. In der App reinhören, Genres vergeben und „Einsortieren“ prüfen.
4. Einsortieren. Jeder Track landet in `<DJ-Root>/<Genre>/`.

Die Genres stammen aus der MyTag-Kategorie `Genre` in rekordbox.

## Funktionen

- **Eingang** mit Cover, BPM, Key und der Waveform aus rekordbox
- **Genre per Taste**, Menü oder Ziehen auf die Seitenleiste, auch für mehrere Tracks zugleich
- **Vorschläge** anhand bereits getaggter Tracks desselben Artists oder Labels
- **Duplikat-Hinweis**, wenn ein Track unter anderem Namen oder in anderem Format schon existiert
- **Namen aufräumen**: Beim Einsortieren wird aus `Artist - Titel (Extended Mix) [FREE DL].mp3` die Datei
  `Titel (Extended Mix).mp3`, Interpret und Titel landen in rekordbox und in den Metadaten der Datei
- **Bibliothek**: Bereits sortierte oder beliebige andere Ordner einlesen und Titel, Interpret, Dateiname und
  Genre direkt in der Liste ändern, auf Wunsch mit aufgeräumten Namen als Vorschlag
- **Mehrere Tracks zugleich**: In der Bibliothek Tracks anhaken und das Genre per Taste, Menü oder Ziehen setzen
- **Suche über alle Ordner** in der Bibliothek
- **Prüfen**: Findet Duplikate, Tracks im falschen Ordner, fehlende Dateien, nicht importierte Tracks und
  niedrige Bitraten. Verändert dabei nichts
- **Cover ergänzen**: Sucht fehlende Cover bei Deezer und trägt sie nach Bestätigung in Datei und rekordbox ein.
  Dafür gehen Interpret und Titel an Deezer, aber erst, wenn du die Suche startest
- **Verlauf**: Die letzten 20 Durchgänge lassen sich nacheinander zurücknehmen
- **Probelauf** in den Einstellungen simuliert Einsortieren und Bearbeiten, ohne etwas zu ändern

## Tasten

| Taste | Aktion |
|---|---|
| `↑` / `↓` | Track wechseln, spielt bei laufender Wiedergabe direkt weiter. Mit Umschalt mehrere auswählen |
| Leertaste | Play / Pause |
| `←` / `→` | 10 Sekunden spulen |
| `1`–`9` | Genre setzen und weiter zum nächsten Track, Belegung in den Einstellungen |
| Enter | Vorschlag übernehmen oder Genre-Menü öffnen |
| `0` | Genre-Auswahl zurücksetzen |
| `x` | Track beim Einsortieren auslassen |
| `/` oder `Cmd`/`Strg` + `F` | Suche |
| `Cmd`/`Strg` + Enter | Einsortieren prüfen |

## Backups

Vor jedem Lauf wird die rekordbox-Datenbank gesichert. Die letzten 10 Backups liegen hier:

- macOS: `~/Library/Application Support/dj-track-sorter/backups`
- Windows: `%APPDATA%\dj-track-sorter\backups`

Zum Wiederherstellen rekordbox beenden und in den Einstellungen unter „Backups“ auf „Zurückspielen“ klicken. Der
aktuelle Stand wird vorher ebenfalls gesichert.

Von Hand geht es auch: rekordbox beenden, im rekordbox-Datenordner `master.db-wal` und `master.db-shm` löschen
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
| `npm run demo` | App mit frischer Test-Bibliothek in `demo/library/` öffnen, die echte bleibt unberührt |
| `npm run typecheck` | TypeScript prüfen |
| `npm run test:backend` | Backend-Tests |
| `npm run dist` | Installer bauen, benötigt ein venv mit den Abhängigkeiten in `backend/.venv` |

Die Oberfläche (`src/`, React) spricht über Electron (`main/`) mit einem Python-Prozess (`backend/`), der per
[pyrekordbox](https://github.com/dylanljones/pyrekordbox) auf die Datenbank zugreift.

## Release

Einen Tag wie `v0.2.0` pushen. GitHub Actions baut die Installer und veröffentlicht sie als Release.
Installierte Apps laden das Update beim nächsten Start.
