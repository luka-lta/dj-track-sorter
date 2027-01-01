import { useState, type DragEvent } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Cover } from "@/components/Cover";
import { GenreMenu } from "@/components/inbox/TrackRow";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { currentValues, withoutBlanks, withTitle, type Draft } from "@/lib/drafts";
import { displayTitle, qualityLabel } from "@/lib/tracks";
import type { FolderTrack } from "@/types/dj-api";

/** Muss für Kopfzeile und Zeilen gleich sein. */
export const FOLDER_COLUMNS =
  "grid grid-cols-[1rem_2.5rem_minmax(0,5fr)_minmax(0,3fr)_minmax(0,5fr)_4.25rem_7rem_1.5rem] items-center gap-2 px-3";

const FIELD =
  "flex min-w-0 items-center rounded-md px-2 hover:bg-input/40 focus-within:bg-input/60 focus-within:ring-1 focus-within:ring-ring";

function TextCell({
  label,
  value,
  savedValue,
  suffix,
  hint,
  isDisabled,
  onChange,
  onBlur,
}: {
  label: string;
  value: string;
  savedValue: string;
  suffix?: string;
  hint?: string;
  isDisabled: boolean;
  onChange: (value: string) => void;
  onBlur: () => void;
}) {
  const isChanged = value !== savedValue;
  return (
    <div
      role="gridcell"
      title={isChanged ? `Bisher: ${savedValue || "leer"}` : value}
      className="min-w-0"
    >
      <div className={cn(FIELD, hint ? "h-6" : "h-8")}>
        <input
          value={value}
          aria-label={label}
          disabled={isDisabled}
          spellCheck={false}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
          className={cn("min-w-0 grow truncate bg-transparent outline-none", isChanged && "text-primary")}
        />
        {suffix && <span className="shrink-0 text-xs text-muted-foreground">{suffix}</span>}
      </div>
      {hint && <p className="truncate px-2 text-xs leading-4 text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function FolderRow({
  track,
  draft,
  knownGenres,
  folder,
  isPicked,
  isPlaying,
  isDisabled,
  onPick,
  onDragStart,
  onGenreChange,
  onChange,
  onActivate,
  onTogglePlay,
}: {
  track: FolderTrack;
  draft: Draft | undefined;
  knownGenres: string[];
  /** Unterordner, in dem die Datei liegt. Leer, wenn sie direkt im geöffneten Ordner liegt. */
  folder: string;
  isPicked: boolean;
  isPlaying: boolean;
  isDisabled: boolean;
  onPick: (isPicked: boolean, isRange: boolean) => void;
  onDragStart: (event: DragEvent) => void;
  onGenreChange: (genre: string | null) => void;
  onChange: (draft: Draft) => void;
  onActivate: () => void;
  onTogglePlay: () => void;
}) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const saved = currentValues(track);
  const values = draft ?? saved;
  const title = displayTitle(track);
  const PlayIcon = isPlaying ? Pause : Play;
  const cellProps = { isDisabled, onBlur: () => draft && onChange(withoutBlanks(draft, track)) };

  const genreButton = (
    <button
      type="button"
      disabled={isDisabled}
      onClick={() => setIsMenuOpen(true)}
      aria-label={`Genre für ${title}: ${values.genre ?? track.detected_genre ?? "keins"}`}
      className={cn(
        "h-8 max-w-full truncate rounded-md px-2 text-left outline-none hover:bg-input/60 focus-visible:ring-1 focus-visible:ring-ring data-[state=open]:bg-input/60",
        !track.detected_genre && "text-muted-foreground",
        values.genre && "text-primary",
      )}
    >
      {values.genre ?? track.detected_genre ?? "Kein Genre"}
    </button>
  );

  return (
    <div
      role="row"
      onFocus={onActivate}
      className={cn(
        FOLDER_COLUMNS,
        "group h-14 rounded-lg [contain-intrinsic-size:auto_3.5rem] [content-visibility:auto] focus-within:bg-accent hover:bg-accent/40 focus-within:hover:bg-accent",
        isPicked && "bg-accent hover:bg-accent",
      )}
    >
      <div role="gridcell" className="flex">
        <Checkbox
          checked={isPicked}
          disabled={isDisabled}
          aria-label={`${title} auswählen`}
          onClick={(event) => {
            event.preventDefault();
            onPick(!isPicked, event.shiftKey);
          }}
        />
      </div>
      <div role="gridcell">
        <button
          type="button"
          onClick={onTogglePlay}
          draggable={!isDisabled}
          onDragStart={onDragStart}
          aria-label={`${title} ${isPlaying ? "pausieren" : "abspielen"}`}
          className="relative block size-10 overflow-hidden rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Cover track={track} className="size-10" />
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
      <TextCell
        {...cellProps}
        label={`Titel von ${title}`}
        value={values.title}
        savedValue={saved.title}
        onChange={(value) => onChange(withTitle(values, value))}
      />
      <TextCell
        {...cellProps}
        label={`Interpret von ${title}`}
        value={values.artist}
        savedValue={saved.artist}
        onChange={(artist) => onChange({ ...values, artist })}
      />
      <TextCell
        {...cellProps}
        label={`Dateiname von ${title}`}
        value={values.fileStem}
        savedValue={saved.fileStem}
        suffix={track.track_name.slice(track.file_stem.length)}
        hint={folder}
        onChange={(fileStem) => onChange({ ...values, fileStem })}
      />
      <div
        role="gridcell"
        title={track.is_low_quality ? "Niedrige Bitrate, auf großen Anlagen hörbar" : undefined}
        className={cn(
          "whitespace-nowrap text-xs tabular-nums text-muted-foreground",
          track.is_low_quality && "text-warning",
        )}
      >
        {qualityLabel(track)}
      </div>
      <div role="gridcell" className="min-w-0">
        {isMenuOpen ? (
          <GenreMenu
            knownGenres={knownGenres}
            hotkeys={[]}
            canClear={values.genre !== null}
            onChange={onGenreChange}
            onClose={() => setIsMenuOpen(false)}
          >
            {genreButton}
          </GenreMenu>
        ) : (
          genreButton
        )}
      </div>
      <div role="gridcell">
        {draft && (
          <Button
            variant="ghost"
            size="icon-xs"
            disabled={isDisabled}
            onClick={() => onChange(saved)}
            title="Änderungen an diesem Track verwerfen"
            aria-label={`Änderungen an ${title} verwerfen`}
          >
            <RotateCcw />
          </Button>
        )}
      </div>
    </div>
  );
}
