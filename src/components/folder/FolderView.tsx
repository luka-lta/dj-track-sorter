import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, FolderOpen, Search, SearchX, Sparkles, Tag } from "lucide-react";
import { cn } from "@/lib/utils";
import { FolderPicker } from "@/components/folder/FolderPicker";
import { FOLDER_COLUMNS, FolderRow } from "@/components/folder/FolderRow";
import { Message } from "@/components/Message";
import { GenreMenu } from "@/components/inbox/TrackRow";
import { ViewHeader } from "@/components/ViewHeader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { OpenFolder } from "@/hooks/use-folder";
import type { Player } from "@/hooks/use-player";
import { hasSuggestion, suggestedValues } from "@/lib/drafts";
import { startTrackDrag } from "@/lib/drag";
import { displayTitle, fileName, hotkeyGenres, matchesSearch, trackCount } from "@/lib/tracks";
import type { FolderTrack, Progress, Settings, Track } from "@/types/dj-api";

/** In diesen Elementen haben Tasten bereits eine eigene Bedeutung. */
const HOTKEY_FREE_ZONES = "input, [role=menu], [role=dialog]";

const COLUMNS = ["Titel", "Interpret", "Dateiname", "Qualität", "Genre"];

/** Ordner der Datei relativ zum geöffneten Ordner */
function subfolder(track: FolderTrack, path: string) {
  return track.track_path
    .slice(path.length, -track.track_name.length)
    .split(/[\\/]/)
    .filter(Boolean)
    .join("/");
}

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

function SelectionGenre({ count, knownGenres, hotkeys, isOpen, isDisabled, onOpenChange, onChange }: {
  count: number;
  knownGenres: string[];
  hotkeys: (string | null)[];
  isOpen: boolean;
  isDisabled: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onChange: (genre: string | null) => void;
}) {
  const button = (
    <Button
      variant="ghost"
      size="xs"
      className="h-7 text-sm"
      disabled={isDisabled}
      title="Oder Taste 1–9 drücken oder ein Cover auf ein Genre ziehen"
      onClick={() => onOpenChange(true)}
    >
      <Tag />
      Genre für {trackCount(count)}
    </Button>
  );
  if (!isOpen) return button;
  return (
    <GenreMenu
      knownGenres={knownGenres}
      hotkeys={hotkeys}
      canClear
      onChange={onChange}
      onClose={() => onOpenChange(false)}
    >
      {button}
    </GenreMenu>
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
  const { path, tracks, drafts, search, picked, isLoading, isSaving } = folder;
  const searchRef = useRef<HTMLInputElement | null>(null);
  const anchorRef = useRef(0);
  const [isGenreMenuOpen, setIsGenreMenuOpen] = useState(false);
  const hotkeys = hotkeyGenres(settings);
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
  const selection = visible.filter((track) => picked.has(track.track_path));
  const cleanable = (selection.length > 0 ? selection : visible).filter((track) => hasSuggestion(track) && !drafts.has(track.track_path));

  function pick(index: number, isPicked: boolean, isRange: boolean) {
    const [from, to] = isRange ? [anchorRef.current, index].sort((a, b) => a - b) : [index, index];
    const next = new Set(selection.map((track) => track.track_path));
    for (const track of visible.slice(from, to + 1)) {
      next.delete(track.track_path);
      if (isPicked) next.add(track.track_path);
    }
    anchorRef.current = index;
    folder.setPicked(next);
  }

  function pickAll(isPicked: boolean) {
    folder.setPicked(new Set(isPicked ? visible.map((track) => track.track_path) : []));
  }

  function handleKey(event: KeyboardEvent): boolean {
    const hasCommand = event.metaKey || event.ctrlKey;
    if (event.key === "/" || (hasCommand && event.key === "f")) {
      searchRef.current?.focus();
      return true;
    }
    if (hasCommand && event.key === "a") {
      pickAll(true);
      return true;
    }
    if (hasCommand || isSaving || selection.length === 0) return false;
    if (event.key === "Escape") {
      pickAll(false);
      return true;
    }
    if (event.key === "0") {
      folder.assignGenre(selection, null);
      return true;
    }
    const genre = /^[1-9]$/.test(event.key) ? hotkeys[Number(event.key) - 1] : null;
    if (!genre) return false;
    folder.assignGenre(selection, genre);
    return true;
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!path || event.altKey) return;
      const isCommandF = (event.metaKey || event.ctrlKey) && event.key === "f";
      if (!isCommandF && (event.target as HTMLElement).closest(HOTKEY_FREE_ZONES)) return;
      if (handleKey(event)) event.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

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
            ref={searchRef}
            type="search"
            value={search}
            onChange={(event) => folder.setSearch(event.target.value)}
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
        {selection.length > 0 && (
          <SelectionGenre
            count={selection.length}
            knownGenres={settings.known_genres}
            hotkeys={hotkeys}
            isOpen={isGenreMenuOpen}
            isDisabled={isSaving}
            onOpenChange={setIsGenreMenuOpen}
            onChange={(genre) => folder.assignGenre(selection, genre)}
          />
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
            <span role="columnheader" className="flex">
              <Checkbox
                aria-label="Alle auswählen"
                checked={selection.length > 0 && (selection.length === visible.length || "indeterminate")}
                disabled={isSaving || visible.length === 0}
                onCheckedChange={(checked) => pickAll(checked === true)}
              />
            </span>
            <span role="columnheader" aria-label="Cover" />
            {COLUMNS.map((label) => (
              <span key={label} role="columnheader" className={cn(label !== "Qualität" && "px-2")}>
                {label}
              </span>
            ))}
          </div>
          <div role="rowgroup" className="min-h-0 grow overflow-y-auto px-3 py-1.5 [scrollbar-gutter:stable]">
            {visible.map((track, index) => (
              <FolderRow
                key={track.track_path}
                track={track}
                draft={drafts.get(track.track_path)}
                knownGenres={settings.known_genres}
                folder={subfolder(track, path)}
                isPicked={picked.has(track.track_path)}
                isPlaying={player.isPlaying && player.track?.track_path === track.track_path}
                isDisabled={isSaving}
                onPick={(isPicked, isRange) => pick(index, isPicked, isRange)}
                onDragStart={(event) =>
                  startTrackDrag(
                    event,
                    (selection.includes(track) ? selection : [track]).map((item) => item.track_path),
                    displayTitle(track),
                  )
                }
                onGenreChange={(genre) => folder.assignGenre(selection.includes(track) ? selection : [track], genre)}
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
