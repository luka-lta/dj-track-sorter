import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { LastRun } from "@/types/dj-api";

export function UndoDialog({
  lastRun,
  onUndo,
}: {
  lastRun: LastRun;
  onUndo: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const date = new Date(lastRun.date).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" });
  const tracks = lastRun.track_count === 1 ? "1 Track wird" : `${lastRun.track_count} Tracks werden`;

  async function confirm() {
    setIsRunning(true);
    await onUndo();
    setIsRunning(false);
    setOpen(false);
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Rückgängig
      </Button>
      <Dialog open={open} onOpenChange={(next) => !isRunning && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Letzten Lauf rückgängig machen?</DialogTitle>
            <DialogDescription>
              Lauf vom {date}: {tracks} zurück in den Neu-Ordner verschoben. Pfad und Genre in
              rekordbox werden zurückgesetzt. rekordbox muss dafür beendet sein.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={isRunning} onClick={() => setOpen(false)}>
              Abbrechen
            </Button>
            <Button disabled={isRunning} onClick={confirm}>
              {isRunning ? "Läuft..." : "Rückgängig machen"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
