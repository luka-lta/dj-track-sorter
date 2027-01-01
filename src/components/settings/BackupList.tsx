import { useEffect, useState } from "react";
import { toast } from "sonner";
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
import type { Backup } from "@/types/dj-api";

export function BackupList({ isRekordboxRunning, onRestore }: {
  isRekordboxRunning: boolean;
  onRestore: (id: string) => Promise<unknown>;
}) {
  const [backups, setBackups] = useState<Backup[] | null>(null);
  const [selected, setSelected] = useState<Backup | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  async function loadBackups() {
    try {
      setBackups((await window.djApi.listBackups()).backups);
    } catch (err) {
      toast.error("Backups nicht geladen", { description: (err as Error).message });
    }
  }

  useEffect(() => {
    loadBackups();
  }, []);

  async function restore(backup: Backup) {
    setIsRestoring(true);
    try {
      await onRestore(backup.id);
      toast.success("rekordbox-Datenbank zurückgespielt", {
        description: "Der Stand davor liegt als neuestes Backup in der Liste.",
      });
    } catch (err) {
      toast.error("Nicht zurückgespielt", { description: (err as Error).message });
    }
    setIsRestoring(false);
    setSelected(null);
    await loadBackups();
  }

  return (
    <>
      <p className="mt-1 mb-2 text-pretty text-muted-foreground">
        Vor jeder Änderung sichert die App die rekordbox-Datenbank. Audiodateien sind nicht enthalten.
      </p>
      {backups?.length === 0 && <p className="py-3 text-muted-foreground">Noch keine Backups vorhanden.</p>}
      <ul>
        {backups?.map((backup) => (
          <li key={backup.id} className="flex items-center justify-between border-b py-2 last:border-b-0">
            <span className="tabular-nums">{formatDayAndTime(backup.date)}</span>
            <Button variant="outline" size="sm" onClick={() => setSelected(backup)}>
              Zurückspielen
            </Button>
          </li>
        ))}
      </ul>
      {selected && (
        <Dialog open onOpenChange={(open) => !open && !isRestoring && setSelected(null)}>
          <DialogContent showCloseButton={false}>
            <DialogHeader>
              <DialogTitle>Backup zurückspielen?</DialogTitle>
              <DialogDescription className="text-pretty">
                rekordbox ist danach auf dem Stand: {formatDayAndTime(selected.date)}. Alles, was du seitdem in
                rekordbox geändert hast, geht dort verloren, auch Cues und Playlists.
              </DialogDescription>
            </DialogHeader>
            <p className="text-pretty text-muted-foreground">
              Dateien, die seitdem verschoben oder umbenannt wurden, bleiben am neuen Ort. rekordbox findet sie dann
              nicht mehr. Um nur den letzten Durchgang zurückzunehmen, nutze besser den Verlauf.
            </p>
            {isRekordboxRunning && <p className="text-warning">rekordbox läuft noch. Beende es zuerst.</p>}
            <DialogFooter>
              <Button variant="ghost" disabled={isRestoring} onClick={() => setSelected(null)}>
                Abbrechen
              </Button>
              <Button disabled={isRestoring || isRekordboxRunning} onClick={() => restore(selected)}>
                {isRestoring ? "Wird zurückgespielt" : "Zurückspielen"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
