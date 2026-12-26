import type { GenreChoices, ScanTrack, Settings } from "@/types/dj-api";

/** Genres liegen auf den Tasten 1 bis 9. */
export const HOTKEY_COUNT = 9;

const SECONDS_PER_MINUTE = 60;

export type TrackFilter = "all" | "no_genre" | "suggestion" | "duplicate" | "not_in_rekordbox";

export const FILTER_LABELS: Record<TrackFilter, string> = {
  all: "Alle Tracks",
  no_genre: "Ohne Genre",
  suggestion: "Mit Vorschlag",
  duplicate: "Mögliche Duplikate",
  not_in_rekordbox: "Nicht in rekordbox",
};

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

export function displayTitle(track: ScanTrack) {
  return track.title ?? track.track_name;
}

export function effectiveGenre(track: ScanTrack, choices: GenreChoices): string | null {
  return choices[track.track_name] ?? track.detected_genre;
}

/** Ein Vorschlag ist nur offen, solange der Track noch kein Genre hat. */
export function openSuggestion(track: ScanTrack, choices: GenreChoices) {
  return effectiveGenre(track, choices) ? null : track.suggestion;
}

function matchesFilter(track: ScanTrack, filter: TrackFilter, choices: GenreChoices) {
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

export function filterTracks(
  tracks: ScanTrack[],
  search: string,
  filter: TrackFilter,
  choices: GenreChoices,
) {
  const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
  return tracks.filter((track) => {
    const text = `${track.track_name} ${track.title ?? ""} ${track.artist ?? ""}`.toLowerCase();
    return terms.every((term) => text.includes(term)) && matchesFilter(track, filter, choices);
  });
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

export function hotkeyGenres(settings: Settings): (string | null)[] {
  const configured = settings.genre_hotkeys;
  if (configured.length === 0) return settings.known_genres.slice(0, HOTKEY_COUNT);
  return configured.map((genre) => (settings.known_genres.includes(genre) ? genre : null));
}
