import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { PlayerBar } from "@/components/screens/PlayerBar";
import { TrackRow } from "@/components/screens/TrackRow";
import { TrackToolbar } from "@/components/screens/TrackToolbar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { usePlayer } from "@/hooks/use-player";
import { TABLE_HEIGHT } from "@/lib/layout";
import {
  filterTracks,
  openSuggestion,
  sortTracks,
  type SortColumn,
  type SortState,
  type TrackFilter,
} from "@/lib/tracks";
import type { GenreChoices, ScanTrack } from "@/types/dj-api";

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];
const STICKY_HEAD = "sticky top-0 z-10 bg-background";

/** Sprungweite der Tasten ← und → in Sekunden */
const SEEK_STEP_SECONDS = 10;

/** In diesen Elementen haben Tasten bereits eine eigene Bedeutung. */
const HOTKEY_FREE_ZONES =
  "input:not([type=range]), [role=combobox], [role=listbox], [role=dialog]";

function pageNumbers(current: number, total: number): (number | "ellipsis")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const result: (number | "ellipsis")[] = [];
  let previous = 0;
  for (const page of sorted) {
    if (previous && page - previous > 1) result.push("ellipsis");
    result.push(page);
    previous = page;
  }
  return result;
}

function SortableHeader({
  label,
  column,
  sort,
  onSort,
  className,
}: {
  label: string;
  column: SortColumn;
  sort: SortState;
  onSort: (column: SortColumn) => void;
  className?: string;
}) {
  const isActive = sort?.column === column;
  const Icon = isActive ? (sort.direction === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <TableHead className={cn(STICKY_HEAD, className)}>
      <button
        type="button"
        className="inline-flex items-center gap-1 hover:text-foreground"
        onClick={() => onSort(column)}
      >
        {label}
        <Icon className="size-3.5" />
      </button>
    </TableHead>
  );
}

export function TrackList({
  tracks,
  knownGenres,
  hotkeys,
  neuDirMissing,
  choices,
  deselected,
  onChoicesChange,
  onDeselectedChange,
  onSubmit,
}: {
  tracks: ScanTrack[];
  knownGenres: string[];
  hotkeys: (string | null)[];
  neuDirMissing: boolean;
  choices: GenreChoices;
  deselected: ReadonlySet<string>;
  onChoicesChange: (choices: GenreChoices) => void;
  onDeselectedChange: (deselected: ReadonlySet<string>) => void;
  onSubmit: () => void;
}) {
  const player = usePlayer();
  const tableRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<TrackFilter>("all");
  const [sort, setSort] = useState<SortState>(null);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[1]);
  // Der Index dient als Ersatz, wenn der aktive Track aus der gefilterten Liste verschwindet.
  const [active, setActive] = useState<{ name: string | null; index: number }>({ name: null, index: 0 });
  const [focusRequest, setFocusRequest] = useState(0);

  const visible = useMemo(
    () => sortTracks(filterTracks(tracks, search, filter, choices), sort),
    [tracks, search, filter, choices, sort],
  );

  const foundIndex = visible.findIndex((track) => track.track_name === active.name);
  const activeIndex = foundIndex >= 0 ? foundIndex : Math.min(active.index, visible.length - 1);
  const activeTrack = visible[activeIndex] ?? null;

  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.floor(Math.max(0, activeIndex) / pageSize) + 1;
  const pagedTracks = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const selectedCount = tracks.filter((track) => !deselected.has(track.track_name)).length;
  const visibleSelected = visible.filter((track) => !deselected.has(track.track_name));
  const suggested = visible.filter((track) => openSuggestion(track, choices));

  useEffect(() => {
    if (focusRequest === 0) return;
    const row = tableRef.current?.querySelector<HTMLElement>("[data-active=true]");
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  }, [focusRequest]);

  function activateIndex(index: number) {
    setActive({ name: visible[index]?.track_name ?? null, index });
  }

  function focusIndex(index: number) {
    activateIndex(index);
    setFocusRequest((request) => request + 1);
  }

  function goToPage(page: number) {
    activateIndex((Math.min(Math.max(1, page), totalPages) - 1) * pageSize);
  }

  function moveActive(offset: number) {
    const index = Math.min(Math.max(0, activeIndex + offset), visible.length - 1);
    if (index === activeIndex) return;
    focusIndex(index);
    if (player.isPlaying) player.play(visible[index]);
  }

  function toggleSort(column: SortColumn) {
    setActive({ name: null, index: 0 });
    setSort((prev) => {
      if (prev?.column !== column) return { column, direction: "asc" };
      if (prev.direction === "asc") return { column, direction: "desc" };
      return null;
    });
  }

  function applyGenres(entries: [ScanTrack, string | null][]) {
    const next = { ...choices };
    for (const [track, genre] of entries) {
      delete next[track.track_name];
      if (genre && genre !== track.detected_genre) next[track.track_name] = genre;
    }
    onChoicesChange(next);
  }

  function applyBulkGenres(entries: [ScanTrack, string][]) {
    const previous = choices;
    applyGenres(entries);
    toast.success(`Genre für ${entries.length} Tracks gesetzt`, {
      action: { label: "Rückgängig", onClick: () => onChoicesChange(previous) },
    });
  }

  function toggleSelected(track: ScanTrack) {
    const next = new Set(deselected);
    if (!next.delete(track.track_name)) next.add(track.track_name);
    onDeselectedChange(next);
  }

  function toggleAllVisible(isSelected: boolean) {
    const names = new Set(visible.map((track) => track.track_name));
    const others = [...deselected].filter((name) => !names.has(name));
    onDeselectedChange(new Set(isSelected ? others : [...others, ...names]));
  }

  function handleHotkey(event: KeyboardEvent): boolean {
    if (event.key === "/") {
      searchRef.current?.focus();
      return true;
    }
    if (!activeTrack) return false;

    if (/^[1-9]$/.test(event.key)) {
      const genre = hotkeys[Number(event.key) - 1];
      if (genre) applyGenres([[activeTrack, genre]]);
      return true;
    }

    switch (event.key) {
      case "ArrowDown":
        moveActive(1);
        return true;
      case "ArrowUp":
        moveActive(-1);
        return true;
      case "ArrowRight":
        player.seek(player.position + SEEK_STEP_SECONDS);
        return true;
      case "ArrowLeft":
        player.seek(player.position - SEEK_STEP_SECONDS);
        return true;
      case " ":
        player.toggle(activeTrack);
        return true;
      case "0":
        applyGenres([[activeTrack, null]]);
        return true;
      case "x":
        toggleSelected(activeTrack);
        return true;
    }
    return false;
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (target.closest(HOTKEY_FREE_ZONES)) return;
      // Fokussierte Buttons und Links behalten ihre Leertaste.
      if (event.key === " " && target.closest("button, a")) return;
      if (handleHotkey(event)) event.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (tracks.length === 0) {
    return (
      <p className={neuDirMissing ? "text-destructive text-sm" : "text-sm"}>
        {neuDirMissing
          ? "Der Neu-Ordner existiert nicht. Bitte in den Einstellungen einen gültigen Ordner auswählen."
          : "Keine neuen Tracks gefunden. Neue Dateien im Ordner erscheinen hier automatisch."}
      </p>
    );
  }

  const allSelected = visible.length > 0 && visibleSelected.length === visible.length;
  const someSelected = visibleSelected.length > 0 && !allSelected;

  return (
    <div>
      <TrackToolbar
        searchRef={searchRef}
        search={search}
        filter={filter}
        knownGenres={knownGenres}
        bulkCount={visibleSelected.length}
        suggestionCount={suggested.length}
        onSearchChange={setSearch}
        onFilterChange={setFilter}
        onBulkGenre={(genre) => applyBulkGenres(visibleSelected.map((track) => [track, genre]))}
        onAcceptSuggestions={() =>
          applyBulkGenres(suggested.map((track) => [track, track.suggestion!.genre]))
        }
      />

      <div
        ref={tableRef}
        className={cn(
          "rounded-lg border border-border mb-3 overflow-hidden",
          "[&_[data-slot=table-container]]:overflow-visible",
          TABLE_HEIGHT,
        )}
      >
        <ScrollArea className="h-full">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className={cn(STICKY_HEAD, "w-10")}>
                  <Checkbox
                    checked={someSelected ? "indeterminate" : allSelected}
                    onCheckedChange={(checked) => toggleAllVisible(checked === true)}
                    aria-label="Alle angezeigten Tracks auswählen"
                  />
                </TableHead>
                <TableHead className={cn(STICKY_HEAD, "w-12")} />
                <SortableHeader label="Track" column="track_name" sort={sort} onSort={toggleSort} />
                <SortableHeader label="BPM" column="bpm" sort={sort} onSort={toggleSort} />
                <SortableHeader label="Key" column="key" sort={sort} onSort={toggleSort} />
                <SortableHeader
                  label="Hinzugefügt"
                  column="date_added"
                  sort={sort}
                  onSort={toggleSort}
                  className="whitespace-nowrap"
                />
                <TableHead className={cn(STICKY_HEAD, "text-right")}>Genre</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedTracks.map((track, i) => (
                <TrackRow
                  key={track.track_name}
                  track={track}
                  choices={choices}
                  knownGenres={knownGenres}
                  hotkeys={hotkeys}
                  isSelected={!deselected.has(track.track_name)}
                  isActive={track === activeTrack}
                  isPlaying={player.isPlaying && player.track?.track_name === track.track_name}
                  onActivate={() => focusIndex((currentPage - 1) * pageSize + i)}
                  onToggleSelected={() => toggleSelected(track)}
                  onTogglePreview={() => player.toggle(track)}
                  onGenreChange={(genre) => applyGenres([[track, genre]])}
                />
              ))}
            </TableBody>
          </Table>
          {visible.length === 0 && (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Kein Track passt zu Suche und Filter.
            </p>
          )}
        </ScrollArea>
      </div>

      <PlayerBar player={player} />

      <div className="flex items-center justify-between mb-4 gap-4">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>Pro Seite</span>
          <Select
            value={String(pageSize)}
            onValueChange={(value) => {
              setPageSize(Number(value));
              activateIndex(0);
            }}
          >
            <SelectTrigger size="sm" className="w-20">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZE_OPTIONS.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {totalPages > 1 && (
          <Pagination className="mx-0 w-auto justify-end">
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    goToPage(currentPage - 1);
                  }}
                  aria-disabled={currentPage === 1}
                  className={currentPage === 1 ? "pointer-events-none opacity-50" : undefined}
                />
              </PaginationItem>
              {pageNumbers(currentPage, totalPages).map((p, i) =>
                p === "ellipsis" ? (
                  <PaginationItem key={`ellipsis-${i}`}>
                    <PaginationEllipsis />
                  </PaginationItem>
                ) : (
                  <PaginationItem key={p}>
                    <PaginationLink
                      href="#"
                      isActive={p === currentPage}
                      onClick={(e) => {
                        e.preventDefault();
                        goToPage(p);
                      }}
                    >
                      {p}
                    </PaginationLink>
                  </PaginationItem>
                ),
              )}
              <PaginationItem>
                <PaginationNext
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    goToPage(currentPage + 1);
                  }}
                  aria-disabled={currentPage === totalPages}
                  className={
                    currentPage === totalPages ? "pointer-events-none opacity-50" : undefined
                  }
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        )}
      </div>

      <div className="flex items-center justify-between gap-4">
        <Button
          disabled={selectedCount === 0}
          onClick={() => {
            player.stop();
            onSubmit();
          }}
        >
          Vorschau ({selectedCount})
        </Button>
        <p className="text-xs text-muted-foreground">
          ↑ ↓ Track · Leertaste Play · ← → spulen · 1–9 Genre · 0 Genre zurücksetzen · x markieren ·
          / Suche
        </p>
      </div>
    </div>
  );
}
