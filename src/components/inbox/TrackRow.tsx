import type { DragEvent, MouseEvent, ReactNode } from "react";
import { ChevronDown, Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { Cover } from "@/components/Cover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDay } from "@/lib/dates";
import { artistAndAlbum, displayTitle, DOT, effectiveGenre, folderName, openSuggestion, qualityLabel } from "@/lib/tracks";
import type { GenreChoices, ScanTrack } from "@/types/dj-api";

/** Muss für Kopfzeile und Zeilen gleich sein. */
export const ROW_COLUMNS =
  "grid grid-cols-[2.5rem_minmax(0,1fr)_3.5rem_3rem_5.5rem_10.5rem] items-center gap-4 px-3";

const GENRE_BUTTON =
  "-ml-2 h-7 max-w-full truncate rounded-md px-2 text-left outline-none hover:bg-input/60 data-[state=open]:bg-input/60";

function RowDetails({ track, isHeld }: { track: ScanTrack; isHeld: boolean }) {
  const details: ReactNode[] = [];
  if (isHeld) details.push("Bleibt im Eingang");
  details.push(...artistAndAlbum(track));
  if (track.duplicates.length > 0) {
    details.push(
      <span key="duplicate" className="text-warning" title={track.duplicates.join("\n")}>
        Schon vorhanden in {folderName(track.duplicates[0])}
      </span>,
    );
  }
  if (track.is_low_quality) {
    details.push(
      <span key="quality" className="text-warning" title="Niedrige Bitrate, auf großen Anlagen hörbar">
        {qualityLabel(track)}
      </span>,
    );
  }
  if (!track.found_in_rekordbox) {
    details.push(
      <span
        key="unknown"
        className="text-warning"
        title="Importiere den Track in rekordbox, damit Genre und Pfad dort gesetzt werden."
      >
        Nicht in rekordbox
      </span>,
    );
  }
  if (details.length === 0) return null;
  return (
    <p className="truncate text-xs leading-5 text-muted-foreground">
      {details.map((detail, i) => (
        <span key={i}>
          {i > 0 && DOT}
          {detail}
        </span>
      ))}
    </p>
  );
}

export function GenreMenu({
  children,
  knownGenres,
  hotkeys,
  canClear,
  onChange,
  onClose,
}: {
  children: ReactNode;
  knownGenres: string[];
  hotkeys: (string | null)[];
  canClear: boolean;
  onChange: (genre: string | null) => void;
  onClose: () => void;
}) {
  return (
    <DropdownMenu open onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" onCloseAutoFocus={(event) => event.preventDefault()}>
        {knownGenres.map((genre) => (
          <DropdownMenuItem key={genre} onSelect={() => onChange(genre)}>
            <span className="grow">{genre}</span>
            <span className="text-xs tabular-nums text-muted-foreground">
              {hotkeys.includes(genre) && hotkeys.indexOf(genre) + 1}
            </span>
          </DropdownMenuItem>
        ))}
        {canClear && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onChange(null)}>
              <span className="grow">Auswahl zurücksetzen</span>
              {hotkeys.length > 0 && <span className="text-xs tabular-nums text-muted-foreground">0</span>}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TrackRow({
  track,
  choices,
  knownGenres,
  hotkeys,
  isHeld,
  isActive,
  isSelected,
  isPlaying,
  isMenuOpen,
  onSelect,
  onTogglePlay,
  onDragStart,
  onGenreChange,
  onMenuOpenChange,
}: {
  track: ScanTrack;
  choices: GenreChoices;
  knownGenres: string[];
  hotkeys: (string | null)[];
  isHeld: boolean;
  isActive: boolean;
  isSelected: boolean;
  isPlaying: boolean;
  isMenuOpen: boolean;
  onSelect: (event: MouseEvent) => void;
  onTogglePlay: () => void;
  onDragStart: (event: DragEvent) => void;
  onGenreChange: (genre: string | null) => void;
  onMenuOpenChange: (isOpen: boolean) => void;
}) {
  const genre = effectiveGenre(track, choices);
  const suggestion = openSuggestion(track, choices);
  const placeholder = isActive ? "Taste 1–9 drücken" : "Kein Genre";
  const PlayIcon = isPlaying ? Pause : Play;

  const menuButton = (
    <button
      type="button"
      tabIndex={-1}
      onClick={() => onMenuOpenChange(true)}
      aria-label={`Genre für ${displayTitle(track)}: ${genre ?? "keins"}`}
      className={cn(GENRE_BUTTON, !genre && "text-muted-foreground", suggestion && "ml-0.5 px-1")}
    >
      {suggestion ? <ChevronDown className="size-4" /> : (genre ?? placeholder)}
    </button>
  );

  return (
    <div
      role="row"
      tabIndex={isActive ? 0 : -1}
      data-active={isActive}
      aria-selected={isSelected}
      draggable
      onDragStart={onDragStart}
      onMouseDown={onSelect}
      onDoubleClick={onTogglePlay}
      className={cn(
        ROW_COLUMNS,
        "group h-14 rounded-lg outline-none [contain-intrinsic-size:auto_3.5rem] [content-visibility:auto] hover:bg-accent/40",
        isSelected && "bg-accent hover:bg-accent",
        "focus-visible:ring-1 focus-visible:ring-input focus-visible:ring-inset",
      )}
    >
      <div role="gridcell">
        <button
          type="button"
          tabIndex={-1}
          onClick={onTogglePlay}
          onDoubleClick={(event) => event.stopPropagation()}
          aria-label={`${displayTitle(track)} ${isPlaying ? "pausieren" : "abspielen"}`}
          className="relative block size-10 overflow-hidden rounded-sm outline-none"
        >
          <Cover track={track} className={cn("size-10", isHeld && "opacity-50")} />
          <span
            className={cn(
              "absolute inset-0 flex items-center justify-center bg-black/60 opacity-0 transition-opacity duration-150 group-hover:opacity-100",
              isPlaying && "bg-primary text-primary-foreground opacity-100",
            )}
          >
            <PlayIcon className="size-4 fill-current" strokeWidth={0} />
          </span>
        </button>
      </div>
      <div role="gridcell" className={cn("min-w-0", isHeld && "opacity-60")}>
        <p className="truncate leading-5" title={track.track_name}>
          {displayTitle(track)}
        </p>
        <RowDetails track={track} isHeld={isHeld} />
      </div>
      <div role="gridcell" className="text-right tabular-nums text-muted-foreground">
        {track.bpm && Math.round(track.bpm)}
      </div>
      <div role="gridcell" className="tabular-nums text-muted-foreground">
        {track.key}
      </div>
      <div role="gridcell" className="truncate text-muted-foreground">
        {formatDay(track.date_added)}
      </div>
      <div role="gridcell" className="flex min-w-0 items-center">
        {suggestion && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => onGenreChange(suggestion.genre)}
            title={`${suggestion.reason}. Klicken oder Enter zum Übernehmen.`}
            className={cn(GENRE_BUTTON, "text-primary")}
          >
            {suggestion.genre}?
          </button>
        )}
        {isMenuOpen ? (
          <GenreMenu
            knownGenres={knownGenres}
            hotkeys={hotkeys}
            canClear={track.track_name in choices}
            onChange={onGenreChange}
            onClose={() => onMenuOpenChange(false)}
          >
            {menuButton}
          </GenreMenu>
        ) : (
          menuButton
        )}
      </div>
    </div>
  );
}
