import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CircleCheck, ImageOff, ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { Message } from "@/components/Message";
import { ViewHeader } from "@/components/ViewHeader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { displayTitle, DOT, trackCount } from "@/lib/tracks";
import type { CoverlessTrack, CoverMatch, CoverResult } from "@/types/dj-api";

/** So viele Suchen laufen gleichzeitig. Den Mindestabstand regelt der Hauptprozess. */
const PARALLEL_SEARCHES = 3;

/** Nach so vielen Fehlern in Folge ist vermutlich die Verbindung weg. */
const MAX_FAILURES = 3;

interface Found {
  track: CoverlessTrack;
  match: CoverMatch;
}

type Phase = "idle" | "searching" | "done" | "saving";

function CoverEntry({ found, isPicked, isDisabled, onPick }: {
  found: Found;
  isPicked: boolean;
  isDisabled: boolean;
  onPick: (isPicked: boolean) => void;
}) {
  const { track, match } = found;
  return (
    <li>
      <label className="flex h-20 items-center gap-4 rounded-lg px-3 hover:bg-accent/40">
        <Checkbox checked={isPicked} disabled={isDisabled} onCheckedChange={(checked) => onPick(checked === true)} />
        <img src={match.preview} alt="" className="size-16 shrink-0 rounded-sm object-cover" />
        <span className="min-w-0">
          <span className="block truncate" title={track.track_path}>
            {[displayTitle(track), track.artist].filter(Boolean).join(DOT)}
          </span>
          <span className="block truncate text-xs leading-5 text-muted-foreground">
            Gefunden: {[match.title, match.artist, match.album].filter(Boolean).join(DOT)}
          </span>
        </span>
      </label>
    </li>
  );
}

function CoverGroup({ title, hint, items, picked, isDisabled, onPick }: {
  title: string;
  hint: string;
  items: Found[];
  picked: ReadonlySet<string>;
  isDisabled: boolean;
  onPick: (items: Found[], isPicked: boolean) => void;
}) {
  if (items.length === 0) return null;
  const pickedCount = items.filter((item) => picked.has(item.track.track_path)).length;
  return (
    <section className="not-first:mt-6">
      <label className="flex items-center gap-4 border-b px-3 py-2">
        <Checkbox
          checked={pickedCount === items.length || (pickedCount > 0 && "indeterminate")}
          disabled={isDisabled}
          onCheckedChange={(checked) => onPick(items, checked === true)}
        />
        <span>
          {title} <span className="ml-1 tabular-nums text-primary">{items.length}</span>
          <span className="block text-xs leading-5 text-muted-foreground">{hint}</span>
        </span>
      </label>
      <ul className="py-1.5">
        {items.map((item) => (
          <CoverEntry
            key={item.track.track_path}
            found={item}
            isPicked={picked.has(item.track.track_path)}
            isDisabled={isDisabled}
            onPick={(isPicked) => onPick([item], isPicked)}
          />
        ))}
      </ul>
    </section>
  );
}

function notifyAdded(results: CoverResult[]) {
  const failed = results.filter((result) => result.status === "failed");
  if (results.some((result) => result.status === "dry_run")) {
    toast.info("Probelauf: Es wurde nichts verändert");
    return;
  }
  if (failed.length === 0) {
    toast.success(`${trackCount(results.length)} mit Cover ergänzt`, {
      description: "Im Verlauf lässt es sich zurücknehmen.",
    });
    return;
  }
  toast.warning(`${results.length - failed.length} von ${trackCount(results.length)} mit Cover ergänzt`, {
    description: `${failed[0].track_name}: ${failed[0].error}`,
    duration: Infinity,
    closeButton: true,
  });
}

/** Sucht fehlende Cover und trägt nur die bestätigten ein. */
export function CoverView({ isDryRun, isRekordboxRunning, onAdd, onBack }: {
  isDryRun: boolean;
  isRekordboxRunning: boolean;
  onAdd: (covers: { trackPath: string; coverId: string }[]) => Promise<{ results: CoverResult[] }>;
  onBack: () => void;
}) {
  const [tracks, setTracks] = useState<CoverlessTrack[] | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [searchedCount, setSearchedCount] = useState(0);
  const [found, setFound] = useState<Found[]>([]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const isStoppedRef = useRef(false);

  useEffect(() => {
    window.djApi
      .listMissingCovers()
      .then((result) => setTracks(result.tracks))
      .catch((err: Error) => {
        setTracks([]);
        toast.error("Tracks nicht gelesen", { description: err.message });
      });
    return () => {
      isStoppedRef.current = true;
    };
  }, []);

  const searchable = tracks?.filter((track) => track.query !== null) ?? [];
  const exact = found.filter(({ match }) => match.is_exact);
  const similar = found.filter(({ match }) => !match.is_exact);
  const chosen = found.filter(({ track }) => picked.has(track.track_path));
  const isBlocked = isRekordboxRunning && !isDryRun;

  function pick(items: Found[], isPicked: boolean) {
    const next = new Set(picked);
    for (const { track } of items) {
      next.delete(track.track_path);
      if (isPicked) next.add(track.track_path);
    }
    setPicked(next);
  }

  async function search() {
    const queue = [...searchable];
    let failures = 0;
    isStoppedRef.current = false;
    setFound([]);
    setPicked(new Set());
    setSearchedCount(0);
    setPhase("searching");

    async function work() {
      while (queue.length > 0 && !isStoppedRef.current) {
        const track = queue.shift()!;
        try {
          const match = await window.djApi.findCover({
            query: track.query!,
            title: track.title,
            artist: track.artist,
          });
          failures = 0;
          if (match) {
            setFound((prev) => [...prev, { track, match }]);
            if (match.is_exact) setPicked((prev) => new Set(prev).add(track.track_path));
          }
        } catch (err) {
          failures += 1;
          if (failures >= MAX_FAILURES && !isStoppedRef.current) {
            isStoppedRef.current = true;
            toast.error("Suche abgebrochen", { description: (err as Error).message });
          }
        }
        setSearchedCount((count) => count + 1);
      }
    }
    await Promise.all(Array.from({ length: PARALLEL_SEARCHES }, work));
    setPhase("done");
  }

  async function save() {
    setPhase("saving");
    try {
      const { results } = await onAdd(
        chosen.map(({ track, match }) => ({ trackPath: track.track_path, coverId: match.cover_id })),
      );
      notifyAdded(results);
      const added = new Set(
        results.filter((result) => result.status === "moved").map((result) => result.track_path),
      );
      setFound((prev) => prev.filter(({ track }) => !added.has(track.track_path)));
      setTracks((prev) => prev && prev.filter((track) => !added.has(track.track_path)));
      setPicked((prev) => new Set([...prev].filter((path) => !added.has(path))));
    } catch (err) {
      toast.error("Cover nicht eingetragen", { description: (err as Error).message });
    }
    setPhase("done");
  }

  const description = {
    idle: tracks ? `${trackCount(tracks.length)} ohne Cover` : "Tracks werden gelesen",
    searching: `${searchedCount} von ${searchable.length} gesucht, ${found.length} gefunden`,
    done: `${found.length} gefunden, ${trackCount(tracks?.length ?? 0)} ohne Cover`,
    saving: "Cover werden eingetragen",
  }[phase];

  return (
    <>
      <ViewHeader title="Cover ergänzen" description={description}>
        <Button variant="ghost" disabled={phase === "saving"} onClick={onBack}>
          <ArrowLeft />
          Zurück
        </Button>
        {phase === "searching" && (
          <Button
            variant="outline"
            onClick={() => {
              isStoppedRef.current = true;
            }}
          >
            Suche beenden
          </Button>
        )}
        {(phase === "done" || phase === "saving") && found.length > 0 && (
          <Button
            disabled={chosen.length === 0 || phase === "saving" || isBlocked}
            onClick={save}
            className="tabular-nums"
          >
            {chosen.length} {isDryRun ? "simulieren" : "eintragen"}
          </Button>
        )}
      </ViewHeader>
      {isBlocked && phase === "done" && found.length > 0 && (
        <p role="status" className="px-6 pb-3 text-warning">
          Zum Eintragen rekordbox beenden
        </p>
      )}
      {phase === "idle" && tracks?.length === 0 && (
        <Message icon={<CircleCheck />} title="Alle Tracks haben ein Cover">
          In deinem Musikordner gibt es nichts zu ergänzen.
        </Message>
      )}
      {phase === "idle" && tracks !== null && tracks.length > 0 && (
        <Message
          icon={<ImagePlus />}
          title={`Cover für ${trackCount(searchable.length)} suchen`}
          actions={
            <Button disabled={searchable.length === 0} onClick={search}>
              Suche starten
            </Button>
          }
        >
          <p>
            Dafür gehen Interpret und Titel dieser Tracks an den Musikdienst Deezer. Eingetragen wird erst, was du
            danach bestätigst.
          </p>
          {searchable.length < tracks.length && (
            <p className="mt-2">{trackCount(tracks.length - searchable.length)} ohne Interpret werden ausgelassen.</p>
          )}
        </Message>
      )}
      {phase === "done" && found.length === 0 && (
        <Message
          icon={<ImageOff />}
          title="Keine weiteren Cover"
          actions={
            <Button variant="outline" disabled={searchable.length === 0} onClick={search}>
              Erneut suchen
            </Button>
          }
        >
          Edits und Bootlegs, die nur auf SoundCloud erschienen sind, kennt Deezer meist nicht.
        </Message>
      )}
      {found.length > 0 && (
        <div className="min-h-0 grow overflow-y-auto px-3 pb-6">
          <CoverGroup
            title="Passt"
            hint="Interpret, Titel und Fassung stimmen überein."
            items={exact}
            picked={picked}
            isDisabled={phase === "saving"}
            onPick={pick}
          />
          <CoverGroup
            title="Bitte prüfen"
            hint="Andere Fassung desselben Titels, das Cover kann abweichen."
            items={similar}
            picked={picked}
            isDisabled={phase === "saving"}
            onPick={pick}
          />
        </div>
      )}
    </>
  );
}
