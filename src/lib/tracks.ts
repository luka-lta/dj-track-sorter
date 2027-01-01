import type { GenreChoices, ScanTrack, Settings, Track } from "@/types/dj-api";

/** Genres liegen auf den Tasten 1 bis 9. */
export const HOTKEY_COUNT = 9;

const SECONDS_PER_MINUTE = 60;

export type TrackFilter = "all" | "no_genre" | "suggestion" | "duplicate" | "not_in_rekordbox";

export const FILTER_LABELS: Record<TrackFilter, string> = {
  all: "Alle",
  no_genre: "Ohne Genre",
  suggestion: "Vorschläge",
  duplicate: "Duplikate",
  not_in_rekordbox: "Nicht in rekordbox",
};

/** Trenner mit festen Abständen, da die Schrift den Punkt sonst sehr eng setzt */
export const DOT = "\u00a0\u00a0·\u00a0 ";

export const TRACK_FILTERS = Object.keys(FILTER_LABELS) as TrackFilter[];

export type SortColumn = "track_name" | "date_added" | "bpm" | "key";
export type SortState = { column: SortColumn; direction: "asc" | "desc" } | null;

export function toFileUrl(path: string) {
  const segments = path.split(/[\\/]/).map(encodeURIComponent).join("/");
  const isWindowsPath = /^[a-z]:/i.test(path);
  if (isWindowsPath) return "file:///" + segments.replace("%3A", ":");
  return "file://" + segments;
}

export function formatDuration(seconds: number) {
  const total = Math.floor(seconds);
  const rest = String(total % SECONDS_PER_MINUTE).padStart(2, "0");
  return `${Math.floor(total / SECONDS_PER_MINUTE)}:${rest}`;
}

export function displayTitle(track: Track) {
  return track.title ?? track.track_name;
}

/** Interpret und Album. Singles tragen oft den Titel als Album, das wäre doppelt. */
export function artistAndAlbum(track: Track): string[] {
  const album = track.album === track.title ? null : track.album;
  return [track.artist, album].filter((text) => text !== null);
}

export function effectiveGenre(track: ScanTrack, choices: GenreChoices): string | null {
  return choices[track.track_name] ?? track.detected_genre;
}

/** Ein Vorschlag ist nur offen, solange der Track noch kein Genre hat. */
export function openSuggestion(track: ScanTrack, choices: GenreChoices) {
  return effectiveGenre(track, choices) ? null : track.suggestion;
}

export function matchesFilter(track: ScanTrack, filter: TrackFilter, choices: GenreChoices) {
  switch (filter) {
    case "all":
      return true;
    case "no_genre":
      return effectiveGenre(track, choices) === null;
    case "suggestion":
      return openSuggestion(track, choices) !== null;
    case "duplicate":
      return track.duplicates.length > 0;
    case "not_in_rekordbox":
      return !track.found_in_rekordbox;
  }
}

export function matchesSearch(track: Track, search: string) {
  const text = `${track.track_name} ${track.title ?? ""} ${track.artist ?? ""} ${track.album ?? ""}`.toLowerCase();
  return search.toLowerCase().split(/\s+/).every((term) => text.includes(term));
}

export function sortTracks(tracks: ScanTrack[], sort: SortState) {
  if (!sort) return tracks;
  const factor = sort.direction === "asc" ? 1 : -1;
  return [...tracks].sort((a, b) => {
    const first = a[sort.column];
    const second = b[sort.column];
    // Fehlende Werte stehen unabhängig von der Richtung immer am Ende.
    if (first === null || second === null) return Number(first === null) - Number(second === null);
    return factor * String(first).localeCompare(String(second), "de", { numeric: true });
  });
}

/** Belegt eine Taste. Lag das Genre schon auf einer anderen, tauschen die beiden ihren Platz. */
export function assignHotkey(hotkeys: string[], index: number, genre: string) {
  const previousIndex = genre ? hotkeys.indexOf(genre) : -1;
  const next = previousIndex >= 0 ? hotkeys.with(previousIndex, hotkeys[index]) : hotkeys;
  return next.with(index, genre);
}

export function hotkeyGenres(settings: Settings): (string | null)[] {
  const configured = settings.genre_hotkeys;
  if (configured.length === 0) return settings.known_genres.slice(0, HOTKEY_COUNT);
  return configured.map((genre) => (settings.known_genres.includes(genre) ? genre : null));
}

/** "320 kbps", bei verlustfreien Dateien das Format */
export function qualityLabel(track: Track) {
  if (track.bitrate) return `${track.bitrate} kbps`;
  return track.track_name.split(".").at(-1)?.toUpperCase() ?? "";
}

/** Name des Ordners, in dem eine Datei liegt */
export function folderName(path: string) {
  return path.split(/[\\/]/).at(-2) ?? "";
}

export function isInside(path: string, folder: string) {
  const directory = folder.replace(/[\\/]$/, "");
  return path.startsWith(directory) && /[\\/]/.test(path.charAt(directory.length));
}

export function parentFolder(path: string) {
  return path.replace(/[\\/][^\\/]*$/, "");
}

export function fileName(path: string) {
  return path.split(/[\\/]/).at(-1) ?? "";
}

/** Nennt nur die letzten beiden Ordner, der volle Pfad gehört in den Tooltip. */
export function shortPath(path: string) {
  const segments = path.split(/[\\/]/).filter(Boolean);
  return segments.length > 2 ? `…/${segments.slice(-2).join("/")}` : path;
}

export function trackCount(count: number) {
  return count === 1 ? "1 Track" : `${count} Tracks`;
}
