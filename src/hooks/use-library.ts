import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { ExecuteResult, GenreChoices, ScanResult, ScanTrack, Settings, TrackEdit } from "@/types/dj-api";

type Phase = { name: "loading" } | { name: "error"; message: string } | { name: "ready" };

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Einstellungen, gescannte Tracks und die noch nicht ausgeführten Genre-Entscheidungen */
export function useLibrary() {
  const [phase, setPhase] = useState<Phase>({ name: "loading" });
  const [settings, setSettings] = useState<Settings | null>(null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [choices, setChoices] = useState<GenreChoices>({});
  /** Tracks, die beim nächsten Lauf im Eingang bleiben sollen */
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const [isBusy, setIsBusy] = useState(false);
  const isBusyRef = useRef(false);

  function applyScan(result: ScanResult) {
    const names = new Set(result.tracks.map((track) => track.track_name));
    setScan(result);
    setChoices((prev) => Object.fromEntries(Object.entries(prev).filter(([name]) => names.has(name))));
    setHeld((prev) => new Set([...prev].filter((name) => names.has(name))));
  }

  async function refresh() {
    // Während eines Laufs ändert die App den Ordner selbst, danach wird ohnehin neu gescannt.
    if (isBusyRef.current) return;
    try {
      applyScan(await window.djApi.scan());
    } catch (err) {
      console.error("Hintergrund-Scan fehlgeschlagen", err);
    }
  }

  async function load() {
    setPhase({ name: "loading" });
    try {
      // Aktualisiert die Genres in den Einstellungen und zeigt zugleich, ob rekordbox lesbar ist.
      await window.djApi.syncGenres();
      setSettings(await window.djApi.getSettings());
      applyScan(await window.djApi.scan());
      setPhase({ name: "ready" });
    } catch (err) {
      setPhase({ name: "error", message: errorMessage(err) });
    }
  }

  useEffect(() => {
    load();
    return window.djApi.onFolderChanged(refresh);
  }, []);

  async function updateSettings(changes: Partial<Settings>) {
    if (!settings) return;
    const next = { ...settings, ...changes };
    setSettings(next);
    try {
      await window.djApi.saveSettings(next);
    } catch (err) {
      setSettings(settings);
      toast.error("Einstellung nicht gespeichert", { description: errorMessage(err) });
      return;
    }
    if (!changes.neu_dir && !changes.dj_root) return;
    // Lädt die Einstellungen erneut, damit der neue Ordner überwacht wird.
    await window.djApi.getSettings();
    await refresh();
  }

  async function syncGenres() {
    try {
      const { known_genres } = await window.djApi.syncGenres();
      setSettings((prev) => prev && { ...prev, known_genres });
      toast.success(`${known_genres.length} Genres aus rekordbox geladen`);
    } catch (err) {
      toast.error("Genres nicht geladen", { description: errorMessage(err) });
    }
  }

  function assign(entries: [ScanTrack, string | null][]) {
    const next = { ...choices };
    for (const [track, genre] of entries) {
      delete next[track.track_name];
      if (genre && genre !== track.detected_genre) next[track.track_name] = genre;
    }
    setChoices(next);
  }

  /** Führt einen schreibenden Lauf aus und scannt danach neu. */
  async function run<T>(action: () => Promise<T>): Promise<T> {
    isBusyRef.current = true;
    setIsBusy(true);
    try {
      return await action();
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
      refresh();
    }
  }

  async function runTracks(action: () => Promise<{ results: ExecuteResult[] }>) {
    return (await run(action)).results;
  }

  return {
    phase,
    settings,
    scan,
    choices,
    held,
    isBusy,
    load,
    refresh,
    updateSettings,
    syncGenres,
    assign,
    setChoices,
    setHeld,
    execute: (selectedTracks: string[]) =>
      runTracks(() => window.djApi.execute({ genreChoices: choices, selectedTracks })),
    editTracks: (edits: TrackEdit[]) => runTracks(() => window.djApi.editTracks(edits)),
    undo: () => runTracks(() => window.djApi.undo()),
    addCovers: (covers: { trackPath: string; coverId: string }[]) => run(() => window.djApi.addCovers(covers)),
    restoreBackup: (id: string) => run(() => window.djApi.restoreBackup(id)),
  };
}

export type Library = ReturnType<typeof useLibrary>;
