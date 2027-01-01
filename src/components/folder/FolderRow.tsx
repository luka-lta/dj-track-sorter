import { useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Cover } from "@/components/Cover";
import { GenreMenu } from "@/components/inbox/TrackRow";
import { Button } from "@/components/ui/button";
import { currentValues, withoutBlanks, withTitle, type Draft } from "@/lib/drafts";
import { displayTitle } from "@/lib/tracks";
import type { FolderTrack } from "@/types/dj-api";

/** Muss für Kopfzeile und Zeilen gleich sein. */
export const FOLDER_COLUMNS =
  "grid grid-cols-[2.5rem_minmax(0,5fr)_minmax(0,3fr)_minmax(0,5fr)_7.5rem_1.5rem] items-center gap-2 px-3";

function TextCell({
  label,
  value,
  savedValue,
  suffix,
  isDisabled,
  onChange,
  onBlur,
}: {
  label: string;
  value: string;
  savedValue: string;
  suffix?: string;
  isDisabled: boolean;
  onChange: (value: string) => void;
  onBlur: () => void;
}) {
  const isChanged = value !== savedValue;
  return (
    <div
      role="gridcell"
      title={isChanged ? `Bisher: ${savedValue || "leer"}` : value}
      className="flex h-8 min-w-0 items-center rounded-md px-2 hover:bg-input/40 focus-within:bg-input/60 focus-within:ring-1 focus-within:ring-ring"
    >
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
  );
}

export function FolderRow({
  track,
  draft,
  knownGenres,
  isPlaying,
  isDisabled,
  onChange,
  onActivate,
  onTogglePlay,
}: {
  track: FolderTrack;
  draft: Draft | undefined;
  knownGenres: string[];
  isPlaying: boolean;
  isDisabled: boolean;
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
      )}
    >
      <div role="gridcell">
        <button
          type="button"
          onClick={onTogglePlay}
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
        onChange={(fileStem) => onChange({ ...values, fileStem })}
      />
      <div role="gridcell" className="min-w-0">
        {isMenuOpen ? (
          <GenreMenu
            knownGenres={knownGenres}
            hotkeys={[]}
            canClear={values.genre !== null}
            onChange={(genre) => onChange({ ...values, genre: genre === track.detected_genre ? null : genre })}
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
