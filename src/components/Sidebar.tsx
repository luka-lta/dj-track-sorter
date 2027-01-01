import { useState, type DragEvent, type ReactNode } from "react";
import { FolderPen, History, Inbox, ListChecks, Settings2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { hasDraggedTracks, readDraggedTracks } from "@/lib/drag";

export type View = "inbox" | "library" | "check" | "covers" | "history" | "settings";

export interface GenreEntry {
  name: string;
  count: number;
  hotkey: number | null;
}

function NavItem({
  icon,
  label,
  count,
  isCurrent,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  count?: number;
  isCurrent: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-current={isCurrent ? "page" : undefined}
      onClick={onClick}
      className={cn(
        "flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4 [&_svg]:text-muted-foreground",
        isCurrent && "bg-accent hover:bg-accent [&_svg]:text-foreground",
      )}
    >
      {icon}
      <span className="grow text-left">{label}</span>
      {count !== undefined && <span className="tabular-nums text-muted-foreground">{count}</span>}
    </button>
  );
}

function GenreItem({
  genre,
  isCurrent,
  pulseKey,
  onClick,
  onDropTracks,
}: {
  genre: GenreEntry;
  isCurrent: boolean;
  /** Ändert sich mit jeder Zuordnung und startet damit das Aufleuchten neu */
  pulseKey: number | null;
  onClick: () => void;
  onDropTracks: (names: string[]) => void;
}) {
  const [isDropTarget, setIsDropTarget] = useState(false);

  function handleDragOver(event: DragEvent) {
    if (!hasDraggedTracks(event)) return;
    event.preventDefault();
    setIsDropTarget(true);
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    setIsDropTarget(false);
    onDropTracks(readDraggedTracks(event));
  }

  return (
    <button
      key={pulseKey}
      type="button"
      aria-current={isCurrent ? "page" : undefined}
      onClick={onClick}
      onDragOver={handleDragOver}
      onDragLeave={() => setIsDropTarget(false)}
      onDrop={handleDrop}
      className={cn(
        "flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring",
        isCurrent && "bg-accent hover:bg-accent",
        pulseKey !== null && "animate-assigned",
        isDropTarget && "bg-primary text-primary-foreground hover:bg-primary",
      )}
    >
      <kbd
        className={cn(
          "w-4 text-center font-sans text-xs tabular-nums text-muted-foreground",
          isDropTarget && "text-inherit",
        )}
      >
        {genre.hotkey}
      </kbd>
      <span className="grow truncate text-left">{genre.name}</span>
      {genre.count > 0 && (
        <span className={cn("tabular-nums text-primary", isDropTarget && "text-inherit")}>
          {genre.count}
        </span>
      )}
    </button>
  );
}

function RekordboxStatus({ isRunning }: { isRunning: boolean | null }) {
  if (isRunning === null) return null;
  return (
    <p
      className="flex items-center gap-2.5 px-2.5 py-1.5 text-xs text-muted-foreground"
      title={isRunning ? "Zum Einsortieren muss rekordbox beendet sein." : undefined}
    >
      <span className={cn("mx-1 size-2 shrink-0 rounded-full", isRunning ? "bg-warning" : "bg-success")} />
      {isRunning ? "rekordbox läuft" : "Bereit zum Einsortieren"}
    </p>
  );
}

export function Sidebar({
  view,
  genreFilter,
  inboxCount,
  genres,
  pulse,
  isRekordboxRunning,
  onViewChange,
  onGenreFilterChange,
  onDropTracks,
}: {
  view: View;
  genreFilter: string | null;
  inboxCount: number;
  genres: GenreEntry[];
  pulse: { genre: string; key: number } | null;
  isRekordboxRunning: boolean | null;
  onViewChange: (view: View) => void;
  onGenreFilterChange: (genre: string) => void;
  onDropTracks: (genre: string, names: string[]) => void;
}) {
  return (
    <nav className="flex min-h-0 flex-col border-r bg-sidebar" aria-label="Bereiche">
      <div className="drag-region h-5 shrink-0 [[data-platform=darwin]_&]:h-13" />
      <div className="px-3">
        <NavItem
          icon={<Inbox />}
          label="Eingang"
          count={inboxCount}
          isCurrent={view === "inbox" && !genreFilter}
          onClick={() => onViewChange("inbox")}
        />
        <NavItem
          icon={<FolderPen />}
          label="Bibliothek"
          isCurrent={view === "library"}
          onClick={() => onViewChange("library")}
        />
        <NavItem
          icon={<ListChecks />}
          label="Prüfen"
          isCurrent={view === "check" || view === "covers"}
          onClick={() => onViewChange("check")}
        />
        <NavItem
          icon={<History />}
          label="Verlauf"
          isCurrent={view === "history"}
          onClick={() => onViewChange("history")}
        />
      </div>
      <h2 className="px-5.5 pt-6 pb-1.5 text-xs text-muted-foreground">Genres</h2>
      <div className="min-h-0 grow overflow-y-auto px-3 pb-3">
        {genres.map((genre) => (
          <GenreItem
            key={genre.name}
            genre={genre}
            isCurrent={view === "inbox" && genreFilter === genre.name}
            pulseKey={pulse?.genre === genre.name ? pulse.key : null}
            onClick={() => onGenreFilterChange(genre.name)}
            onDropTracks={(names) => onDropTracks(genre.name, names)}
          />
        ))}
        {genres.length === 0 && (
          <p className="px-2.5 text-xs text-muted-foreground">
            Lege in rekordbox die MyTag-Kategorie „Genre“ an, dann erscheinen ihre Einträge hier.
          </p>
        )}
      </div>
      <div className="border-t p-3">
        <RekordboxStatus isRunning={isRekordboxRunning} />
        <NavItem
          icon={<Settings2 />}
          label="Einstellungen"
          isCurrent={view === "settings"}
          onClick={() => onViewChange("settings")}
        />
      </div>
    </nav>
  );
}
