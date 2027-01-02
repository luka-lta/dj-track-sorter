import { useEffect, useState } from "react";
import { ChevronRight, History, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Message } from "@/components/Message";
import { ViewHeader } from "@/components/ViewHeader";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDayAndTime } from "@/lib/dates";
import { DOT, trackCount } from "@/lib/tracks";
import type { ExecuteResult, Run } from "@/types/dj-api";

const KIND_LABELS: Record<Run["kind"], string> = {
  sort: "einsortiert",
  edit: "bearbeitet",
  cover: "mit Cover ergänzt",
};

function genreSummary(run: Run) {
  const counts = new Map<string, number>();
  for (const { genre } of run.tracks) counts.set(genre, (counts.get(genre) ?? 0) + 1);
  return [...counts]
    .sort(([, a], [, b]) => b - a)
    .map(([genre, count]) => `${count} ${genre}`)
    .join(DOT);
}

function RunEntry({ run, onUndo }: { run: Run; onUndo?: () => void }) {
  return (
    <details className="group border-b">
      <summary className="flex h-16 list-none items-center gap-3 rounded-md px-3 outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-90" />
        <div className="min-w-0 grow">
          <p>
            {trackCount(run.tracks.length)} {KIND_LABELS[run.kind]}
            <span className="ml-2 text-muted-foreground">{formatDayAndTime(run.date)}</span>
          </p>
          <p className="truncate text-xs leading-5 text-muted-foreground">{genreSummary(run)}</p>
        </div>
        {onUndo && (
          <Button
            variant="outline"
            size="sm"
            onClick={(event) => {
              event.preventDefault();
              onUndo();
            }}
          >
            <Undo2 />
            Rückgängig
          </Button>
        )}
      </summary>
      <ul className="pr-3 pb-4 pl-10">
        {run.tracks.map((track) => (
          <li key={`${track.genre}/${track.track_name}`} className="flex justify-between gap-4 py-1">
            <span className="truncate select-text">{track.track_name}</span>
            <span className="shrink-0 text-muted-foreground">{track.genre}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function notifyUndone(results: ExecuteResult[]) {
  const restored = results.filter((result) => result.status === "restored").length;
  const problems = results.filter((result) => result.status !== "restored");
  if (problems.length === 0) {
    toast.success(`${trackCount(restored)} wiederhergestellt`);
    return;
  }
  toast.warning(`${restored} von ${trackCount(results.length)} wiederhergestellt`, {
    description: `${problems[0].track_name}: ${problems[0].error}`,
    duration: Infinity,
    closeButton: true,
  });
}

export function HistoryView({
  isRekordboxRunning,
  onUndo,
}: {
  isRekordboxRunning: boolean;
  onUndo: () => Promise<ExecuteResult[]>;
}) {
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isUndoing, setIsUndoing] = useState(false);

  async function loadRuns() {
    try {
      setRuns((await window.djApi.getHistory()).runs);
    } catch (err) {
      setRuns([]);
      toast.error("Verlauf nicht geladen", { description: (err as Error).message });
    }
  }

  useEffect(() => {
    loadRuns();
  }, []);

  async function undo() {
    setIsUndoing(true);
    try {
      notifyUndone(await onUndo());
    } catch (err) {
      toast.error("Nicht rückgängig gemacht", { description: (err as Error).message });
    }
    setIsUndoing(false);
    setIsConfirming(false);
    await loadRuns();
  }

  return (
    <>
      <ViewHeader title="Verlauf" description="Die letzten 20 Durchgänge lassen sich nacheinander zurücknehmen" />
      {runs?.length === 0 && (
        <Message icon={<History />} title="Noch nichts geändert">
          Nach dem ersten Durchgang siehst du hier, welche Tracks einsortiert oder bearbeitet wurden.
        </Message>
      )}
      {runs && runs.length > 0 && (
        <div className="min-h-0 grow overflow-y-auto px-3 pb-6">
          {runs.map((run, index) => (
            <RunEntry key={run.date} run={run} onUndo={index === 0 ? () => setIsConfirming(true) : undefined} />
          ))}
        </div>
      )}
      {runs && runs.length > 0 && (
        <Dialog open={isConfirming} onOpenChange={(open) => !isUndoing && setIsConfirming(open)}>
          <DialogContent showCloseButton={false}>
            <DialogHeader>
              <DialogTitle>{trackCount(runs[0].tracks.length)} zurücksetzen?</DialogTitle>
              <DialogDescription className="text-pretty">
                Dateien, Namen, Cover, Genre und Pfad werden so wiederhergestellt, wie sie vor diesem Durchgang waren.
              </DialogDescription>
            </DialogHeader>
            {isRekordboxRunning && <p className="text-warning">rekordbox läuft noch. Beende es zuerst.</p>}
            <DialogFooter>
              <Button variant="ghost" disabled={isUndoing} onClick={() => setIsConfirming(false)}>
                Abbrechen
              </Button>
              <Button disabled={isUndoing || isRekordboxRunning} onClick={undo}>
                {isUndoing ? "Wird zurückgesetzt" : "Zurücksetzen"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
