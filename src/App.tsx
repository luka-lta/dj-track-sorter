import { useEffect, useMemo, useState } from "react";
import { Database, Unplug } from "lucide-react";
import { toast } from "sonner";
import { Deck } from "@/components/Deck";
import { CheckView } from "@/components/check/CheckView";
import { CoverView } from "@/components/check/CoverView";
import { FolderView } from "@/components/folder/FolderView";
import { HistoryView } from "@/components/HistoryView";
import { InboxSkeleton, InboxView } from "@/components/inbox/InboxView";
import { Message } from "@/components/Message";
import { ReviewSheet, type Review } from "@/components/ReviewSheet";
import { SettingsView } from "@/components/settings/SettingsView";
import { WelcomeView } from "@/components/settings/WelcomeView";
import { Sidebar, type GenreEntry, type View } from "@/components/Sidebar";
import { Button } from "@/components/ui/button";
import { useFolder } from "@/hooks/use-folder";
import { useLibrary, type Library } from "@/hooks/use-library";
import { usePlayer } from "@/hooks/use-player";
import { useRekordboxStatus } from "@/hooks/use-rekordbox-status";
import { displayTitle, effectiveGenre, hotkeyGenres, isInside, parentFolder } from "@/lib/tracks";
import type { ScanTrack, Track } from "@/types/dj-api";

function useGenreEntries({ settings, scan, choices, held }: Library): GenreEntry[] {
  return useMemo(() => {
    if (!settings) return [];
    const counts = new Map<string, number>();
    for (const track of scan?.tracks ?? []) {
      const genre = effectiveGenre(track, choices);
      if (genre && !held.has(track.track_name)) counts.set(genre, (counts.get(genre) ?? 0) + 1);
    }
    const hotkeys = hotkeyGenres(settings);
    const entries = settings.known_genres.map((name) => ({
      name,
      count: counts.get(name) ?? 0,
      hotkey: hotkeys.indexOf(name) + 1 || null,
    }));
    // Belegte Tasten stehen in ihrer Reihenfolge oben, der Rest bleibt alphabetisch.
    return entries.sort((a, b) => (a.hotkey ?? Infinity) - (b.hotkey ?? Infinity) || a.name.localeCompare(b.name));
  }, [settings, scan, choices, held]);
}

export function App() {
  const library = useLibrary();
  const folder = useFolder(library.editTracks);
  const player = usePlayer();
  const isRekordboxRunning = useRekordboxStatus(library.isBusy);
  const genres = useGenreEntries(library);
  const [view, setView] = useState<View>("inbox");
  const [genreFilter, setGenreFilter] = useState<string | null>(null);
  const [activeTrack, setActiveTrack] = useState<Track | null>(null);
  const [pulse, setPulse] = useState<{ genre: string; key: number } | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [hasCrashed, setHasCrashed] = useState(false);

  useEffect(() => {
    window.djApi.onSidecarCrash(() => setHasCrashed(true));
    return window.djApi.onUpdateReady((version) =>
      toast.info(`Version ${version} ist bereit`, {
        duration: Infinity,
        action: { label: "Neu starten", onClick: () => window.djApi.installUpdate() },
      }),
    );
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "," || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      setView("settings");
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function changeView(next: View) {
    setView(next);
    setGenreFilter(null);
    // Der Eingang meldet seinen aktiven Track selbst, sobald er wieder zu sehen ist.
    if (next !== "inbox") setActiveTrack(null);
  }

  function assign(entries: [ScanTrack, string | null][]) {
    library.assign(entries);
    const genre = entries[0]?.[1];
    if (genre) setPulse((prev) => ({ genre, key: (prev?.key ?? 0) + 1 }));
  }

  if (hasCrashed) {
    return (
      <Message
        icon={<Unplug />}
        title="Die Verbindung zu rekordbox ist abgebrochen"
        actions={<Button onClick={() => window.djApi.restartApp()}>App neu starten</Button>}
      >
        Ein Hintergrundprozess wurde unerwartet beendet. Bereits einsortierte Tracks sind sicher gespeichert.
      </Message>
    );
  }

  const { phase, settings, scan, choices, held } = library;

  if (phase.name === "error") {
    return (
      <Message
        icon={<Database />}
        title="rekordbox lässt sich nicht lesen"
        actions={<Button onClick={library.load}>Erneut versuchen</Button>}
      >
        <p>Prüfe, ob rekordbox 6 oder 7 auf diesem Rechner installiert ist und schon einmal gestartet wurde.</p>
        <p className="mt-3 text-xs">{phase.message}</p>
      </Message>
    );
  }

  if (phase.name === "ready" && settings && !settings.setup_done) {
    return <WelcomeView settings={settings} onChange={library.updateSettings} />;
  }

  const tracks = scan?.tracks ?? [];
  const ready = tracks.filter((track) => effectiveGenre(track, choices) && !held.has(track.track_name));

  async function openReview() {
    try {
      const selectedTracks = tracks.map((track) => track.track_name).filter((name) => !held.has(name));
      const { plan } = await window.djApi.plan({ genreChoices: choices, selectedTracks });
      setReview({ plan, titles: new Map(tracks.map((track) => [track.track_name, displayTitle(track)])) });
    } catch (err) {
      toast.error("Vorschau nicht verfügbar", { description: (err as Error).message });
    }
  }

  /** Öffnet alle Ordner und sucht darin nach der Datei. */
  function editInLibrary(track: Track) {
    if (!settings) return;
    if (folder.drafts.size > 0) {
      toast.warning("In der Bibliothek sind noch Änderungen offen", {
        description: "Speichere oder verwirf sie zuerst.",
      });
      return;
    }
    // Duplikate können auch außerhalb des Musikordners liegen.
    const isInRoot = isInside(track.track_path, settings.dj_root) && !isInside(track.track_path, settings.neu_dir);
    folder.open(isInRoot ? settings.dj_root : parentFolder(track.track_path), track.track_name);
    changeView("library");
  }

  function dropTracks(genre: string, names: string[]) {
    if (view === "library") {
      // In der Bibliothek kommen Dateinamen mehrfach vor, dort werden Pfade gezogen.
      folder.assignGenre(folder.tracks.filter((track) => names.includes(track.track_path)), genre);
      setPulse((prev) => ({ genre, key: (prev?.key ?? 0) + 1 }));
      return;
    }
    assign(tracks.filter((track) => names.includes(track.track_name)).map((track) => [track, genre]));
  }

  return (
    <div className="grid h-full grid-cols-[13.5rem_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto]">
      <Sidebar
        view={view}
        genreFilter={genreFilter}
        inboxCount={tracks.length}
        genres={genres}
        pulse={pulse}
        isRekordboxRunning={isRekordboxRunning}
        onViewChange={changeView}
        onGenreFilterChange={(genre) => {
          setView("inbox");
          setGenreFilter(genre);
        }}
        onDropTracks={dropTracks}
      />
      <main className="flex min-h-0 flex-col">
        {(phase.name === "loading" || !settings) && <InboxSkeleton />}
        {phase.name === "ready" && settings && view === "inbox" && (
          <InboxView
            tracks={tracks}
            settings={settings}
            isFolderMissing={scan?.neu_dir_missing ?? false}
            choices={choices}
            held={held}
            genreFilter={genreFilter}
            player={player}
            readyCount={ready.length}
            onAssign={assign}
            onRestoreChoices={library.setChoices}
            onHeldChange={library.setHeld}
            onActiveChange={setActiveTrack}
            onReview={openReview}
            onOpenSettings={() => changeView("settings")}
          />
        )}
        {phase.name === "ready" && settings && view === "library" && (
          <FolderView
            folder={folder}
            settings={settings}
            player={player}
            isRekordboxRunning={isRekordboxRunning === true}
            onActiveChange={setActiveTrack}
          />
        )}
        {phase.name === "ready" && view === "check" && (
          <CheckView player={player} onEdit={editInLibrary} onOpenCovers={() => changeView("covers")} />
        )}
        {phase.name === "ready" && settings && view === "covers" && (
          <CoverView
            isDryRun={settings.dry_run}
            isRekordboxRunning={isRekordboxRunning === true}
            onAdd={(covers) => {
              player.stop();
              return library.addCovers(covers);
            }}
            onBack={() => changeView("check")}
          />
        )}
        {phase.name === "ready" && view === "history" && (
          <HistoryView
            isRekordboxRunning={isRekordboxRunning === true}
            onUndo={() => {
              player.stop();
              return library.undo();
            }}
          />
        )}
        {phase.name === "ready" && settings && view === "settings" && (
          <SettingsView
            settings={settings}
            isRekordboxRunning={isRekordboxRunning === true}
            onChange={library.updateSettings}
            onSyncGenres={library.syncGenres}
            onRestoreBackup={library.restoreBackup}
          />
        )}
      </main>
      {(tracks.length > 0 || folder.tracks.length > 0 || player.track) && <Deck player={player} preview={activeTrack} />}
      {review && (
        <ReviewSheet
          review={review}
          isDryRun={settings?.dry_run ?? false}
          isRekordboxRunning={isRekordboxRunning === true}
          onExecute={(selectedTracks) => {
            player.stop();
            return library.execute(selectedTracks);
          }}
          onShowHistory={() => {
            setReview(null);
            changeView("history");
          }}
          onClose={() => setReview(null)}
        />
      )}
    </div>
  );
}
