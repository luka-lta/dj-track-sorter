import { useEffect, useState, type ReactNode } from "react";
import { ChevronRight, CircleCheck, FolderSearch, ImagePlus, Pause, PencilLine, Play, Unplug } from "lucide-react";
import { Message } from "@/components/Message";
import { ViewHeader } from "@/components/ViewHeader";
import { Button } from "@/components/ui/button";
import type { Player } from "@/hooks/use-player";
import { displayTitle, DOT, folderName, qualityLabel, trackCount } from "@/lib/tracks";
import type { LibraryCheck, MissingTrack, Track } from "@/types/dj-api";

function Finding({ title, hint, count, children }: {
  title: string;
  hint: string;
  count: number;
  children: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <details className="group/finding border-b">
      <summary className="flex h-16 list-none items-center gap-3 rounded-md px-3 outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open/finding:rotate-90" />
        <div className="min-w-0 grow">
          <p>{title}</p>
          <p className="truncate text-xs leading-5 text-muted-foreground">{hint}</p>
        </div>
        <span className="tabular-nums text-warning">{count}</span>
      </summary>
      <ul className="pb-4 pl-7">{children}</ul>
    </details>
  );
}

function TrackEntry({ track, detail, player, onEdit }: {
  track: Track;
  detail: ReactNode;
  player: Player;
  onEdit: (track: Track) => void;
}) {
  const isPlaying = player.isPlaying && player.track?.track_path === track.track_path;
  const title = displayTitle(track);
  return (
    <li className="group flex h-12 items-center gap-2 rounded-md px-3 hover:bg-accent/40">
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => player.toggle(track)}
        aria-label={`${title} ${isPlaying ? "pausieren" : "abspielen"}`}
      >
        {isPlaying ? <Pause /> : <Play />}
      </Button>
      <div className="min-w-0 grow" title={track.track_path}>
        <p className="truncate leading-5">
          {title}
          {track.artist && (
            <span className="text-muted-foreground">
              {DOT}
              {track.artist}
            </span>
          )}
        </p>
        <p className="truncate text-xs leading-5 text-muted-foreground">{detail}</p>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => window.djApi.showFile(track.track_path)}
        title="Datei im Ordner zeigen"
        aria-label={`${title} im Ordner zeigen`}
      >
        <FolderSearch />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => onEdit(track)}
        title="In der Bibliothek bearbeiten"
        aria-label={`${title} bearbeiten`}
      >
        <PencilLine />
      </Button>
    </li>
  );
}

function MissingEntry({ track }: { track: MissingTrack }) {
  return (
    <li className="px-3 py-1.5 select-text">
      <p className="truncate">{[track.title, track.artist].filter(Boolean).join(DOT) || "Ohne Titel"}</p>
      <p className="truncate text-xs leading-5 text-muted-foreground" title={track.track_path}>
        {track.track_path}
      </p>
    </li>
  );
}

function fileDetail(track: Track) {
  return [folderName(track.track_path), track.track_name, qualityLabel(track)].join(DOT);
}

/** Zeigt Probleme im Bestand. Verändert selbst nichts. */
export function CheckView({ player, onEdit, onOpenCovers }: {
  player: Player;
  onEdit: (track: Track) => void;
  onOpenCovers: () => void;
}) {
  const [check, setCheck] = useState<LibraryCheck | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setCheck(null);
    setError(null);
    try {
      setCheck(await window.djApi.checkLibrary());
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    run();
  }, []);

  const entryProps = { player, onEdit };
  const findingCount = check
    ? check.duplicates.length +
      check.misplaced.length +
      check.missing.length +
      check.not_imported.length +
      check.low_quality.length
    : 0;
  const isRunning = !check && !error;

  return (
    <>
      <ViewHeader
        title="Prüfen"
        description={check ? `${trackCount(check.track_count)} geprüft, nichts verändert` : "Bibliothek wird geprüft"}
      >
        <Button variant="outline" onClick={onOpenCovers}>
          <ImagePlus />
          Cover ergänzen
        </Button>
        <Button variant="outline" disabled={isRunning} onClick={run}>
          Erneut prüfen
        </Button>
      </ViewHeader>
      {error && (
        <Message icon={<Unplug />} title="Prüfung nicht möglich">
          {error}
        </Message>
      )}
      {check && findingCount === 0 && (
        <Message icon={<CircleCheck />} title="Alles in Ordnung">
          Keine Duplikate, keine fehlenden Dateien und alle Tracks liegen im richtigen Ordner.
        </Message>
      )}
      {check && findingCount > 0 && (
        <div className="min-h-0 grow overflow-y-auto px-3 pb-6">
          <Finding
            title="Duplikate"
            hint="Derselbe Track liegt mehrfach vor. Vergleiche Qualität und Ordner."
            count={check.duplicates.length}
          >
            {check.duplicates.map((group) => (
              <li key={group[0].track_path} className="not-first:mt-2 not-first:border-t not-first:pt-2">
                <ul>
                  {group.map((track) => (
                    <TrackEntry key={track.track_path} track={track} detail={fileDetail(track)} {...entryProps} />
                  ))}
                </ul>
              </li>
            ))}
          </Finding>
          <Finding
            title="Falscher Ordner"
            hint="Der Ordner passt nicht zum Genre in rekordbox."
            count={check.misplaced.length}
          >
            {check.misplaced.map((track) => (
              <TrackEntry
                key={track.track_path}
                track={track}
                detail={`Liegt in ${folderName(track.track_path)}, Genre ist ${track.detected_genre}`}
                {...entryProps}
              />
            ))}
          </Finding>
          <Finding
            title="Datei fehlt"
            hint="Steht in rekordbox, liegt aber nicht mehr am angegebenen Ort. Streaming-Tracks zählen nicht dazu."
            count={check.missing.length}
          >
            {check.missing.map((track) => (
              <MissingEntry key={track.content_id} track={track} />
            ))}
          </Finding>
          <Finding
            title="Nicht in rekordbox"
            hint="Liegt im Musikordner, wurde aber nie importiert."
            count={check.not_imported.length}
          >
            {check.not_imported.map((track) => (
              <TrackEntry key={track.track_path} track={track} detail={fileDetail(track)} {...entryProps} />
            ))}
          </Finding>
          <Finding
            title="Niedrige Qualität"
            hint="MP3 unter 256 kbps, mit variabler Bitrate unter 190, AAC unter 160."
            count={check.low_quality.length}
          >
            {check.low_quality.map((track) => (
              <TrackEntry key={track.track_path} track={track} detail={fileDetail(track)} {...entryProps} />
            ))}
          </Finding>
        </div>
      )}
    </>
  );
}
