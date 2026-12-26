import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TableCell, TableRow } from "@/components/ui/table";
import { displayTitle, effectiveGenre, openSuggestion, toFileUrl } from "@/lib/tracks";
import type { GenreChoices, ScanTrack } from "@/types/dj-api";

const SKIP_VALUE = "__skip__";

function formatDateAdded(iso: string) {
  return new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" });
}

function formatBpm(bpm: number | null) {
  if (bpm === null) return "–";
  return bpm.toLocaleString("de-DE", { maximumFractionDigits: 1 });
}

function PreviewButton({
  track,
  isPlaying,
  onClick,
}: {
  track: ScanTrack;
  isPlaying: boolean;
  onClick: () => void;
}) {
  const Icon = isPlaying ? Pause : Play;
  return (
    <Button
      variant="outline"
      size="icon"
      tabIndex={-1}
      className="relative overflow-hidden"
      onClick={onClick}
      aria-label={`${displayTitle(track)} ${isPlaying ? "pausieren" : "abspielen"}`}
    >
      {track.artwork_path && (
        <>
          <img
            src={toFileUrl(track.artwork_path)}
            alt=""
            loading="lazy"
            className="absolute inset-0 size-full object-cover"
          />
          <span className="absolute inset-0 bg-background/50" />
        </>
      )}
      <Icon className="relative size-4" />
    </Button>
  );
}

function GenreSelect({
  track,
  genre,
  knownGenres,
  hotkeys,
  onChange,
  onClose,
}: {
  track: ScanTrack;
  genre: string | null;
  knownGenres: string[];
  hotkeys: (string | null)[];
  onChange: (genre: string | null) => void;
  onClose: () => void;
}) {
  return (
    <Select
      value={genre ?? SKIP_VALUE}
      onValueChange={(value) => onChange(value === SKIP_VALUE ? null : value)}
    >
      <SelectTrigger
        className={genre ? "text-success" : undefined}
        size="sm"
        aria-label={`Genre für ${displayTitle(track)}`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent
        onCloseAutoFocus={(event) => {
          // Fokus zurück auf die Zeile, damit die Tastenkürzel weiter funktionieren.
          event.preventDefault();
          onClose();
        }}
      >
        {!track.detected_genre && <SelectItem value={SKIP_VALUE}>Überspringen</SelectItem>}
        {knownGenres.map((known) => {
          const hotkey = hotkeys.indexOf(known) + 1;
          return (
            <SelectItem key={known} value={known}>
              {known}
              {hotkey > 0 && <span className="text-xs text-muted-foreground">{hotkey}</span>}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

export function TrackRow({
  track,
  choices,
  knownGenres,
  hotkeys,
  isSelected,
  isActive,
  isPlaying,
  onActivate,
  onToggleSelected,
  onTogglePreview,
  onGenreChange,
}: {
  track: ScanTrack;
  choices: GenreChoices;
  knownGenres: string[];
  hotkeys: (string | null)[];
  isSelected: boolean;
  isActive: boolean;
  isPlaying: boolean;
  onActivate: () => void;
  onToggleSelected: () => void;
  onTogglePreview: () => void;
  onGenreChange: (genre: string | null) => void;
}) {
  const suggestion = openSuggestion(track, choices);
  return (
    <TableRow
      tabIndex={isActive ? 0 : -1}
      data-active={isActive}
      aria-current={isActive}
      onClick={(event) => {
        // Klicks auf das Genre-Menü (auch im Portal) dürfen ihm nicht den Fokus nehmen.
        const target = event.target as HTMLElement;
        if (!event.currentTarget.contains(target) || target.closest("[role=combobox]")) return;
        onActivate();
      }}
      className={cn(
        "outline-none",
        !isSelected && "opacity-50",
        isActive && "bg-accent shadow-[inset_2px_0_0_var(--primary)] hover:bg-accent",
      )}
    >
      <TableCell>
        <Checkbox
          tabIndex={-1}
          checked={isSelected}
          onCheckedChange={onToggleSelected}
          aria-label={`${displayTitle(track)} auswählen`}
        />
      </TableCell>
      <TableCell>
        <PreviewButton track={track} isPlaying={isPlaying} onClick={onTogglePreview} />
      </TableCell>
      <TableCell className="w-full max-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate" title={track.track_name}>
            {displayTitle(track)}
          </span>
          {track.duplicates.length > 0 && (
            <Badge variant="destructive" title={track.duplicates.join("\n")}>
              Duplikat?
            </Badge>
          )}
          {!track.found_in_rekordbox && <Badge variant="outline">Nicht in rekordbox</Badge>}
        </div>
        {track.artist && <div className="truncate text-xs text-muted-foreground">{track.artist}</div>}
      </TableCell>
      <TableCell className="text-right tabular-nums">{formatBpm(track.bpm)}</TableCell>
      <TableCell>{track.key ?? "–"}</TableCell>
      <TableCell className="whitespace-nowrap text-muted-foreground">
        {formatDateAdded(track.date_added)}
      </TableCell>
      <TableCell>
        <div className="flex items-center justify-end gap-2">
          {suggestion && (
            <Button
              variant="outline"
              size="sm"
              tabIndex={-1}
              className="border-dashed"
              title={`Vorschlag übernehmen: ${suggestion.reason}`}
              onClick={() => onGenreChange(suggestion.genre)}
            >
              {suggestion.genre}?
            </Button>
          )}
          <GenreSelect
            track={track}
            genre={effectiveGenre(track, choices)}
            knownGenres={knownGenres}
            hotkeys={hotkeys}
            onChange={onGenreChange}
            onClose={onActivate}
          />
        </div>
      </TableCell>
    </TableRow>
  );
}
