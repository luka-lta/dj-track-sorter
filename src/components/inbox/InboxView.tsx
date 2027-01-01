import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { ArrowDown, ArrowUp, CircleCheck, FolderOpen, Search, SearchX } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Message } from "@/components/Message";
import { ViewHeader } from "@/components/ViewHeader";
import { ROW_COLUMNS, TrackRow } from "@/components/inbox/TrackRow";
import { Button } from "@/components/ui/button";
import type { Player } from "@/hooks/use-player";
import { startTrackDrag } from "@/lib/drag";
import {
  displayTitle,
  effectiveGenre,
  FILTER_LABELS,
  hotkeyGenres,
  matchesFilter,
  matchesSearch,
  openSuggestion,
  sortTracks,
  TRACK_FILTERS,
  trackCount,
  type SortColumn,
  type SortState,
  type TrackFilter,
} from "@/lib/tracks";
import type { GenreChoices, ScanTrack, Settings } from "@/types/dj-api";

/** Sprungweite der Tasten ← und → in Sekunden */
const SEEK_STEP_SECONDS = 10;

/** In diesen Elementen haben Tasten bereits eine eigene Bedeutung. */
const HOTKEY_FREE_ZONES = "input:not([type=range]), [role=menu], [role=dialog]";

const COLUMNS: { label: string; column: SortColumn; className?: string }[] = [
  { label: "Titel", column: "track_name" },
  { label: "BPM", column: "bpm", className: "justify-end" },
  { label: "Key", column: "key" },
  { label: "Hinzugefügt", column: "date_added" },
];

function ColumnHeader({ sort, onSort }: { sort: SortState; onSort: (column: SortColumn) => void }) {
  return (
    <div role="row" className={cn(ROW_COLUMNS, "mr-5.5 ml-3 h-8 shrink-0 border-b text-xs text-muted-foreground")}>
      <span role="columnheader" aria-label="Cover" />
      {COLUMNS.map(({ label, column, className }) => {
        const isActive = sort?.column === column;
        const Icon = sort?.direction === "desc" ? ArrowDown : ArrowUp;
        return (
          <button
            key={column}
            type="button"
            role="columnheader"
            aria-sort={isActive ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
            onClick={() => onSort(column)}
            className={cn(
              "flex items-center gap-1 whitespace-nowrap outline-none hover:text-foreground focus-visible:text-foreground focus-visible:underline",
              isActive && "text-foreground",
              className,
            )}
          >
            {label}
            {isActive && <Icon className="size-3" />}
          </button>
        );
      })}
      <span role="columnheader">Genre</span>
    </div>
  );
}

function FilterBar({
  counts,
  filter,
  onChange,
}: {
  counts: Record<TrackFilter, number>;
  filter: TrackFilter;
  onChange: (filter: TrackFilter) => void;
}) {
  const options = TRACK_FILTERS.filter((option) => option === "all" || option === filter || counts[option] > 0);
  return (
    <div role="group" aria-label="Tracks filtern" className="flex gap-1">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === filter}
          onClick={() => onChange(option)}
          className={cn(
            "h-7 whitespace-nowrap rounded-md px-2.5 text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
            option === filter && "bg-accent text-foreground",
          )}
        >
          {FILTER_LABELS[option]}
          {option !== "all" && <span className="ml-1.5 tabular-nums opacity-80">{counts[option]}</span>}
        </button>
      ))}
    </div>
  );
}

function EmptyInbox({ isFolderMissing, folder, onOpenSettings }: {
  isFolderMissing: boolean;
  folder: string;
  onOpenSettings: () => void;
}) {
  if (isFolderMissing) {
    return (
      <Message
        icon={<FolderOpen />}
        title="Der Eingang-Ordner fehlt"
        actions={<Button onClick={onOpenSettings}>Ordner wählen</Button>}
      >
        {folder} gibt es nicht mehr. Wähle den Ordner, in dem deine neuen Tracks landen.
      </Message>
    );
  }
  return (
    <Message
      icon={<CircleCheck />}
      title="Alles einsortiert"
      actions={
        <Button variant="outline" onClick={() => window.djApi.openInbox()}>
          Eingang-Ordner öffnen
        </Button>
      }
    >
      Neue Tracks erscheinen hier von selbst, sobald sie im Ordner liegen. Importiere sie auch in rekordbox,
      damit Waveform, BPM und Key da sind.
    </Message>
  );
}

export function InboxView({
  tracks,
  settings,
  isFolderMissing,
  choices,
  held,
  genreFilter,
  player,
  readyCount,
  onAssign,
  onRestoreChoices,
  onHeldChange,
  onActiveChange,
  onReview,
  onOpenSettings,
}: {
  tracks: ScanTrack[];
  settings: Settings;
  isFolderMissing: boolean;
  choices: GenreChoices;
  held: ReadonlySet<string>;
  genreFilter: string | null;
  player: Player;
  readyCount: number;
  onAssign: (entries: [ScanTrack, string | null][]) => void;
  onRestoreChoices: (choices: GenreChoices) => void;
  onHeldChange: (held: ReadonlySet<string>) => void;
  onActiveChange: (track: ScanTrack | null) => void;
  onReview: () => void;
  onOpenSettings: () => void;
}) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<TrackFilter>("all");
  const [sort, setSort] = useState<SortState>(null);
  // Der Index dient als Ersatz, wenn der aktive Track aus der gefilterten Liste verschwindet.
  const [cursor, setCursor] = useState<{ name: string | null; index: number }>({ name: null, index: 0 });
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [anchor, setAnchor] = useState(0);
  const [menuTrack, setMenuTrack] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const hotkeys = hotkeyGenres(settings);

  const scoped = useMemo(
    () => tracks.filter((track) => !genreFilter || effectiveGenre(track, choices) === genreFilter),
    [tracks, genreFilter, choices],
  );
  const visible = useMemo(
    () =>
      sortTracks(
        scoped.filter((track) => matchesSearch(track, search) && matchesFilter(track, filter, choices)),
        sort,
      ),
    [scoped, search, filter, choices, sort],
  );
  const counts = useMemo(
    () =>
      Object.fromEntries(
        TRACK_FILTERS.map((option) => [
          option,
          scoped.filter((track) => matchesFilter(track, option, choices)).length,
        ]),
      ) as Record<TrackFilter, number>,
    [scoped, choices],
  );

  const foundIndex = visible.findIndex((track) => track.track_name === cursor.name);
  const activeIndex = foundIndex >= 0 ? foundIndex : Math.min(cursor.index, visible.length - 1);
  const active = visible[activeIndex] ?? null;
  const selection = visible.filter((track) => track === active || picked.has(track.track_name));
  const suggested = visible.filter((track) => openSuggestion(track, choices));

  useEffect(() => onActiveChange(active), [active]);

  useEffect(() => setFilter("all"), [genreFilter]);

  useEffect(() => {
    if (focusRequest === 0) return;
    const row = listRef.current?.querySelector<HTMLElement>("[data-active=true]");
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  }, [focusRequest]);

  function focusTrack(index: number) {
    setCursor({ name: visible[index]?.track_name ?? null, index });
    setFocusRequest((request) => request + 1);
  }

  function selectOnly(index: number) {
    setPicked(new Set());
    setAnchor(index);
    focusTrack(index);
  }

  function selectRange(index: number) {
    const [from, to] = [Math.min(anchor, index), Math.max(anchor, index)];
    setPicked(new Set(visible.slice(from, to + 1).map((track) => track.track_name)));
    focusTrack(index);
  }

  function toggleInSelection(index: number) {
    const names = new Set(selection.map((track) => track.track_name));
    const name = visible[index].track_name;
    if (names.size > 1 && names.delete(name)) {
      setPicked(names);
      focusTrack(visible.findIndex((track) => names.has(track.track_name)));
      return;
    }
    setPicked(names.add(name));
    setAnchor(index);
    focusTrack(index);
  }

  function handleRowMouseDown(event: MouseEvent, index: number) {
    if (event.button !== 0) return;
    if (event.shiftKey) return selectRange(index);
    if (event.metaKey || event.ctrlKey) return toggleInSelection(index);
    // Eine Mehrfachauswahl bleibt beim Anfassen bestehen, sonst ließe sie sich nicht ziehen.
    if (selection.length > 1 && selection.includes(visible[index])) return;
    selectOnly(index);
  }

  function moveActive(offset: number, isExtending: boolean) {
    const index = Math.min(Math.max(0, activeIndex + offset), visible.length - 1);
    if (index === activeIndex) return;
    if (isExtending) return selectRange(index);
    selectOnly(index);
    if (player.isPlaying) player.play(visible[index]);
  }

  function assignMany(entries: [ScanTrack, string | null][]) {
    const previous = choices;
    onAssign(entries);
    if (entries.length < 2) return;
    toast.success(`Genre für ${trackCount(entries.length)} geändert`, {
      action: { label: "Rückgängig", onClick: () => onRestoreChoices(previous) },
    });
  }

  function assignSelection(genre: string | null) {
    assignMany(selection.map((track) => [track, genre]));
    const canAdvance = settings.auto_advance && genre !== null && selection.length === 1;
    if (canAdvance) moveActive(1, false);
  }

  function assignFromRow(track: ScanTrack, genre: string | null) {
    const targets = selection.includes(track) ? selection : [track];
    assignMany(targets.map((target) => [target, genre]));
    setFocusRequest((request) => request + 1);
  }

  function toggleHeld() {
    const isHolding = selection.some((track) => !held.has(track.track_name));
    const next = new Set(held);
    for (const { track_name: name } of selection) {
      next.delete(name);
      if (isHolding) next.add(name);
    }
    onHeldChange(next);
  }

  function handleCommandKey(event: KeyboardEvent): boolean {
    switch (event.key) {
      case "a":
        setPicked(new Set(visible.map((track) => track.track_name)));
        return true;
      case "f":
        searchRef.current?.focus();
        return true;
      case "Enter":
        if (readyCount > 0) onReview();
        return true;
    }
    return false;
  }

  function handleKey(event: KeyboardEvent): boolean {
    if (event.key === "/") {
      searchRef.current?.focus();
      return true;
    }
    if (!active) return false;

    if (/^[1-9]$/.test(event.key)) {
      const genre = hotkeys[Number(event.key) - 1];
      if (genre) assignSelection(genre);
      return true;
    }

    switch (event.key) {
      case "ArrowDown":
        moveActive(1, event.shiftKey);
        return true;
      case "ArrowUp":
        moveActive(-1, event.shiftKey);
        return true;
      case "ArrowRight":
        player.seekBy(SEEK_STEP_SECONDS);
        return true;
      case "ArrowLeft":
        player.seekBy(-SEEK_STEP_SECONDS);
        return true;
      case " ":
        player.toggle(active);
        return true;
      case "0":
        assignSelection(null);
        return true;
      case "x":
        toggleHeld();
        return true;
      case "Escape":
        setPicked(new Set());
        return true;
      case "Enter": {
        const suggestion = openSuggestion(active, choices);
        if (suggestion) assignSelection(suggestion.genre);
        else setMenuTrack(active.track_name);
        return true;
      }
    }
    return false;
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (event.altKey || target.closest(HOTKEY_FREE_ZONES)) return;
      if (event.metaKey || event.ctrlKey) {
        if (handleCommandKey(event)) event.preventDefault();
        return;
      }
      // Fokussierte Buttons behalten Leertaste und Enter.
      if ([" ", "Enter"].includes(event.key) && target.closest("button")) return;
      if (handleKey(event)) event.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function toggleSort(column: SortColumn) {
    setSort((prev) => {
      if (prev?.column !== column) return { column, direction: "asc" };
      if (prev.direction === "asc") return { column, direction: "desc" };
      return null;
    });
  }

  if (tracks.length === 0) {
    return (
      <>
        <ViewHeader title="Eingang" />
        <EmptyInbox isFolderMissing={isFolderMissing} folder={settings.neu_dir} onOpenSettings={onOpenSettings} />
      </>
    );
  }

  const withGenre = tracks.filter((track) => effectiveGenre(track, choices)).length;
  const summary = genreFilter
    ? `${trackCount(scoped.length)} für dieses Genre`
    : `${withGenre} von ${trackCount(tracks.length)} mit Genre`;

  return (
    <>
      <ViewHeader title={genreFilter ?? "Eingang"} description={summary}>
        <div className="relative">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={searchRef}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape" && event.key !== "Enter") return;
              if (event.key === "Escape") setSearch("");
              event.preventDefault();
              event.currentTarget.blur();
              setFocusRequest((request) => request + 1);
            }}
            placeholder="Suchen"
            aria-label="Titel, Artist oder Datei suchen"
            className="h-9 w-52 rounded-md bg-secondary pr-2 pl-8.5 outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <Button disabled={readyCount === 0} onClick={onReview} className="min-w-32 tabular-nums">
          {readyCount} einsortieren
        </Button>
      </ViewHeader>

      <div className="flex h-7 shrink-0 items-center justify-between gap-4 pr-6 pl-3.5">
        <FilterBar counts={counts} filter={filter} onChange={setFilter} />
        {selection.length > 1 && (
          <p className="truncate text-muted-foreground" title="Taste drücken oder auf ein Genre ziehen">
            {trackCount(selection.length)} ausgewählt
          </p>
        )}
        {selection.length <= 1 && suggested.length > 0 && (
          <Button
            variant="ghost"
            size="xs"
            className="h-7 text-sm text-primary hover:text-primary"
            onClick={() => assignMany(suggested.map((track) => [track, track.suggestion!.genre]))}
          >
            {suggested.length === 1 ? "Vorschlag" : `${suggested.length} Vorschläge`} übernehmen
          </Button>
        )}
      </div>

      <div role="grid" aria-label="Tracks im Eingang" aria-multiselectable className="mt-3 flex min-h-0 grow flex-col">
        <ColumnHeader sort={sort} onSort={toggleSort} />
        <div ref={listRef} role="rowgroup" className="min-h-0 grow scroll-py-1.5 overflow-y-auto px-3 py-1.5 [scrollbar-gutter:stable]">
          {visible.map((track, index) => (
            <TrackRow
              key={track.track_name}
              track={track}
              choices={choices}
              knownGenres={settings.known_genres}
              hotkeys={hotkeys}
              isHeld={held.has(track.track_name)}
              isActive={track === active}
              isSelected={selection.includes(track)}
              isPlaying={player.isPlaying && player.track?.track_path === track.track_path}
              isMenuOpen={menuTrack === track.track_name}
              onSelect={(event) => handleRowMouseDown(event, index)}
              onTogglePlay={() => player.toggle(track)}
              onDragStart={(event) =>
                startTrackDrag(
                  event,
                  (selection.includes(track) ? selection : [track]).map((item) => item.track_name),
                  displayTitle(track),
                )
              }
              onGenreChange={(genre) => assignFromRow(track, genre)}
              onMenuOpenChange={(isOpen) => {
                setMenuTrack(isOpen ? track.track_name : null);
                if (!isOpen) setFocusRequest((request) => request + 1);
              }}
            />
          ))}
          {visible.length === 0 && (
            <Message
              icon={<SearchX />}
              title="Kein Track gefunden"
              actions={
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    setFilter("all");
                  }}
                >
                  Alle anzeigen
                </Button>
              }
            >
              Zu Suche und Filter passt gerade kein Track.
            </Message>
          )}
        </div>
      </div>
    </>
  );
}

export function InboxSkeleton() {
  return (
    <>
      <ViewHeader title="Eingang" description="Tracks werden gelesen" />
      <div className="mt-13 px-3" aria-hidden>
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className={cn(ROW_COLUMNS, "h-14 animate-pulse")} style={{ opacity: 1 - i * 0.1 }}>
            <span className="size-10 rounded-sm bg-secondary" />
            <span className="h-3.5 rounded-sm bg-secondary" style={{ width: `${30 + ((i * 17) % 35)}%` }} />
            <span className="h-3.5 rounded-sm bg-secondary" />
            <span className="h-3.5 rounded-sm bg-secondary" />
            <span className="h-3.5 rounded-sm bg-secondary" />
            <span className="h-3.5 w-24 rounded-sm bg-secondary" />
          </div>
        ))}
      </div>
    </>
  );
}
