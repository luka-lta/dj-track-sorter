import { useRef, useState } from "react";
import { toast } from "sonner";
import { currentValues, pruneDrafts, withoutBlanks, type Draft, type Drafts } from "@/lib/drafts";
import { trackCount } from "@/lib/tracks";
import type { ExecuteResult, FolderTrack, TrackEdit } from "@/types/dj-api";

function notifySaved(results: ExecuteResult[]) {
  const failed = results.filter((result) => result.status === "failed");
  if (results.some((result) => result.status === "dry_run")) {
    toast.info(`Probelauf: ${trackCount(results.length)} geprüft, nichts verändert`, {
      description: "Du kannst den Probelauf in den Einstellungen ausschalten.",
    });
    return;
  }
  if (failed.length === 0) {
    toast.success(`${trackCount(results.length)} gespeichert`, {
      description: "Im Verlauf lässt es sich zurücknehmen.",
    });
    return;
  }
  toast.warning(`${results.length - failed.length} von ${trackCount(results.length)} gespeichert`, {
    description: `${failed[0].track_name}: ${failed[0].error}`,
    duration: Infinity,
    closeButton: true,
  });
}

/** Ein eingelesener Ordner samt noch nicht gespeicherter Änderungen */
export function useFolder(editTracks: (edits: TrackEdit[]) => Promise<ExecuteResult[]>) {
  const [path, setPath] = useState<string | null>(null);
  const [tracks, setTracks] = useState<FolderTrack[]>([]);
  const [drafts, setDrafts] = useState<Drafts>(new Map());
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  // Ein langsamer Scan darf einen inzwischen gewählten anderen Ordner nicht überschreiben.
  const scanRef = useRef(0);

  function close() {
    scanRef.current += 1;
    setPath(null);
    setTracks([]);
    setDrafts(new Map());
    setSearch("");
    setPicked(new Set());
    setIsLoading(false);
  }

  async function scan(folder: string) {
    const id = ++scanRef.current;
    try {
      const result = await window.djApi.scanFolder(folder);
      if (id !== scanRef.current) return;
      setTracks(result.tracks);
      setDrafts((prev) => pruneDrafts(prev, result.tracks));
      setIsLoading(false);
    } catch (err) {
      if (id !== scanRef.current) return;
      close();
      toast.error("Ordner nicht eingelesen", { description: (err as Error).message });
    }
  }

  async function open(folder: string, initialSearch = "") {
    close();
    setPath(folder);
    setSearch(initialSearch);
    setIsLoading(true);
    await scan(folder);
  }

  function change(entries: [FolderTrack, Draft][]) {
    const next = new Map(drafts);
    for (const [track, draft] of entries) next.set(track.track_path, draft);
    setDrafts(pruneDrafts(next, tracks));
  }

  /** Setzt das Genre als Entwurf, gespeichert wird es mit den übrigen Änderungen. */
  function assignGenre(targets: FolderTrack[], genre: string | null) {
    change(
      targets.map((track) => [
        track,
        {
          ...(drafts.get(track.track_path) ?? currentValues(track)),
          genre: genre === track.detected_genre ? null : genre,
        },
      ]),
    );
  }

  async function save() {
    if (!path) return;
    const edits = tracks.flatMap((track) => {
      const draft = drafts.get(track.track_path);
      return draft ? [{ ...withoutBlanks(draft, track), trackPath: track.track_path }] : [];
    });
    setIsSaving(true);
    try {
      notifySaved(await editTracks(edits));
      await scan(path);
    } catch (err) {
      toast.error("Nicht gespeichert", { description: (err as Error).message });
    }
    setIsSaving(false);
  }

  return {
    path,
    tracks,
    drafts,
    search,
    /** Pfade der angehakten Tracks */
    picked,
    isLoading,
    isSaving,
    open,
    close,
    change,
    assignGenre,
    setSearch,
    setPicked,
    save,
    discard: () => setDrafts(new Map()),
    refresh: async () => {
      if (path) await scan(path);
    },
  };
}

export type OpenFolder = ReturnType<typeof useFolder>;
