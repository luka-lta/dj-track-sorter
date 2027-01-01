import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, FolderOpen, Search, SearchX, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { FolderPicker } from "@/components/folder/FolderPicker";
import { FOLDER_COLUMNS, FolderRow } from "@/components/folder/FolderRow";
import { Message } from "@/components/Message";
import { ViewHeader } from "@/components/ViewHeader";
import { Button } from "@/components/ui/button";
import type { OpenFolder } from "@/hooks/use-folder";
import type { Player } from "@/hooks/use-player";
import { hasSuggestion, suggestedValues } from "@/lib/drafts";
import { fileName, matchesSearch, trackCount } from "@/lib/tracks";
import type { Progress, Settings, Track } from "@/types/dj-api";

const COLUMNS = ["Titel", "Interpret", "Dateiname", "Genre"];

function SaveButton({ count, isSaving, isDryRun, isBlocked, onSave }: {
  count: number;
  isSaving: boolean;
  isDryRun: boolean;
  isBlocked: boolean;
  onSave: () => void;
}) {
  const [progress, setProgress] = useState<Progress | null>(null);
  useEffect(() => {
    setProgress(null);
    return isSaving ? window.djApi.onProgress(setProgress) : undefined;
  }, [isSaving]);

  return (
    <Button disabled={count === 0 || isSaving || isBlocked} onClick={onSave} className="min-w-32 tabular-nums">
      {isSaving && (progress ? `${progress.done} von ${progress.total}` : "Wird gespeichert")}
      {!isSaving && `${count} ${isDryRun ? "simulieren" : "speichern"}`}
    </Button>
  );
}

export function FolderView({
  folder,
  settings,
  player,
  isRekordboxRunning,
  onActiveChange,
}: {
  folder: OpenFolder;
  settings: Settings;
  player: Player;
  isRekordboxRunning: boolean;
  onActiveChange: (track: Track | null) => void;
}) {
  const { path, tracks, drafts, isLoading, isSaving } = folder;
  const [search, setSearch] = useState("");
  const [isOnlyChanged, setIsOnlyChanged] = useState(false);
  const isBlocked = isRekordboxRunning && !settings.dry_run;
  const isShowingChanged = isOnlyChanged && drafts.size > 0;

  // Einsortieren und Rückgängig können den Ordner inzwischen verändert haben.
  useEffect(() => {
    folder.refresh();
  }, []);

  const visible = useMemo(
    () =>
      tracks.filter(
        (track) => matchesSearch(track, search) && (!isShowingChanged || drafts.has(track.track_path)),
      ),
    [tracks, search, isShowingChanged, drafts],
  );
  const cleanable = visible.filter((track) => hasSuggestion(track) && !drafts.has(track.track_path));

  if (!path) return <FolderPicker onOpen={folder.open} />;

  function save() {
    // Windows sperrt Dateien, die gerade abgespielt werden.
    player.stop();
    // Nach dem Speichern kann der Track unter einem anderen Pfad liegen.
    onActiveChange(null);
    folder.save();
  }

  return (
    <>
      <ViewHeader
        title={fileName(path) || path}
        description={isLoading ? "Tracks werden gelesen" : trackCount(tracks.length)}
      >
        <div className="relative">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Suchen"
            aria-label="Titel, Interpret oder Datei suchen"
            className="h-9 w-52 rounded-md bg-secondary pr-2 pl-8.5 outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <SaveButton
          count={drafts.size}
          isSaving={isSaving}
          isDryRun={settings.dry_run}
          isBlocked={isBlocked}
          onSave={save}
        />
      </ViewHeader>

      <div className="flex h-7 shrink-0 items-center gap-1 pr-6 pl-3.5">
        <Button
          variant="ghost"
          size="xs"
          className="h-7 text-sm"
          disabled={drafts.size > 0 || isSaving}
          title={drafts.size > 0 ? "Erst speichern oder verwerfen" : path}
          onClick={folder.close}
        >
          <ArrowLeft />
          Ordner wechseln
        </Button>
        {drafts.size > 0 && (
          <>
            <Button
              variant="ghost"
              size="xs"
              className={cn("h-7 text-sm", isShowingChanged && "bg-accent")}
              aria-pressed={isShowingChanged}
              onClick={() => setIsOnlyChanged(!isShowingChanged)}
            >
              Nur geänderte
            </Button>
            <Button variant="ghost" size="xs" className="h-7 text-sm" disabled={isSaving} onClick={folder.discard}>
              Alle verwerfen
            </Button>
          </>
        )}
        {isBlocked && drafts.size > 0 && (
          <p role="status" className="truncate pl-2 text-warning">
            Zum Speichern rekordbox beenden
          </p>
        )}
        {cleanable.length > 0 && (
          <Button
            variant="ghost"
            size="xs"
            className="ml-auto h-7 text-sm text-primary hover:text-primary"
            disabled={isSaving}
            title="Trägt Vorschläge ein. Gespeichert wird erst, wenn du es bestätigst."
            onClick={() => folder.change(cleanable.map((track) => [track, suggestedValues(track)]))}
          >
            <Sparkles />
            {cleanable.length === 1 ? "1 Namen" : `${cleanable.length} Namen`} aufräumen
          </Button>
        )}
      </div>

      {!isLoading && tracks.length === 0 && (
        <Message icon={<FolderOpen />} title="Keine Tracks in diesem Ordner">
          In {path} und den Unterordnern liegen keine Audiodateien.
        </Message>
      )}
      {tracks.length > 0 && (
        <div role="grid" aria-label="Tracks im Ordner" className="mt-3 flex min-h-0 grow flex-col">
          <div
            role="row"
            className={cn(FOLDER_COLUMNS, "mr-5.5 ml-3 h-8 shrink-0 border-b text-xs text-muted-foreground")}
          >
            <span role="columnheader" aria-label="Cover" />
            {COLUMNS.map((label) => (
              <span key={label} role="columnheader" className="px-2">
                {label}
              </span>
            ))}
          </div>
          <div role="rowgroup" className="min-h-0 grow overflow-y-auto px-3 py-1.5 [scrollbar-gutter:stable]">
            {visible.map((track) => (
              <FolderRow
                key={track.track_path}
                track={track}
                draft={drafts.get(track.track_path)}
                knownGenres={settings.known_genres}
                isPlaying={player.isPlaying && player.track?.track_path === track.track_path}
                isDisabled={isSaving}
                onChange={(draft) => folder.change([[track, draft]])}
                onActivate={() => onActiveChange(track)}
                onTogglePlay={() => player.toggle(track)}
              />
            ))}
            {visible.length === 0 && (
              <Message icon={<SearchX />} title="Kein Track gefunden">
                Zu Suche und Filter passt gerade kein Track.
              </Message>
            )}
          </div>
        </div>
      )}
    </>
  );
}
