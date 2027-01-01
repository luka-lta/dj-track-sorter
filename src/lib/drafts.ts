import type { FolderTrack, TrackEdit } from "@/types/dj-api";

export type Draft = Omit<TrackEdit, "trackPath">;

/** Noch nicht gespeicherte Änderungen je Dateipfad */
export type Drafts = ReadonlyMap<string, Draft>;

export function currentValues(track: FolderTrack): Draft {
  return { title: track.title ?? "", artist: track.artist ?? "", fileStem: track.file_stem, genre: null };
}

export function suggestedValues(track: FolderTrack): Draft {
  const { title, artist, file_stem: fileStem } = track.suggested_names;
  return { title: title ?? "", artist: artist ?? "", fileStem, genre: null };
}

export function isSameDraft(a: Draft, b: Draft) {
  return a.title === b.title && a.artist === b.artist && a.fileStem === b.fileStem && a.genre === b.genre;
}

export function hasSuggestion(track: FolderTrack) {
  return !isSameDraft(currentValues(track), suggestedValues(track));
}

/** Folgt der Dateiname bisher dem Titel, ändert er sich mit ihm. */
export function withTitle(draft: Draft, title: string): Draft {
  return { ...draft, title, fileStem: draft.fileStem === draft.title ? title : draft.fileStem };
}

/** Leere Pflichtfelder fallen auf den gespeicherten Wert zurück. */
export function withoutBlanks(draft: Draft, track: FolderTrack): Draft {
  const current = currentValues(track);
  return {
    ...draft,
    title: draft.title.trim() || current.title,
    artist: draft.artist.trim(),
    fileStem: draft.fileStem.trim() || current.fileStem,
  };
}

/** Behält nur Entwürfe, deren Track es noch gibt und die etwas ändern. */
export function pruneDrafts(drafts: Drafts, tracks: FolderTrack[]): Drafts {
  const byPath = new Map(tracks.map((track) => [track.track_path, track]));
  return new Map(
    [...drafts].filter(([path, draft]) => {
      const track = byPath.get(path);
      return track !== undefined && !isSameDraft(draft, currentValues(track));
    }),
  );
}
