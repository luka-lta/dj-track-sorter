import { useEffect, useState } from "react";
import { ChevronRight, Folder as FolderIcon, FolderOpen } from "lucide-react";
import { toast } from "sonner";
import { Message } from "@/components/Message";
import { ViewHeader } from "@/components/ViewHeader";
import { Button } from "@/components/ui/button";
import { trackCount } from "@/lib/tracks";
import type { Folder } from "@/types/dj-api";

/** Auswahl zwischen den Ordnern im Musikordner und einem beliebigen anderen */
export function FolderPicker({ onOpen }: { onOpen: (path: string) => void }) {
  const [folders, setFolders] = useState<Folder[] | null>(null);

  useEffect(() => {
    window.djApi
      .listFolders()
      .then((result) => setFolders(result.folders))
      .catch((err: Error) => {
        setFolders([]);
        toast.error("Ordner nicht geladen", { description: err.message });
      });
  }, []);

  async function pick() {
    const picked = await window.djApi.pickFolder();
    if (picked) onOpen(picked);
  }

  const pickButton = (
    <Button variant="outline" onClick={pick}>
      <FolderOpen />
      Anderen Ordner wählen
    </Button>
  );

  if (folders?.length === 0) {
    return (
      <>
        <ViewHeader title="Bibliothek" />
        <Message icon={<FolderIcon />} title="Noch keine sortierten Ordner" actions={pickButton}>
          Im Musikordner liegen noch keine Ordner mit Tracks. Du kannst auch jeden anderen Ordner einlesen.
        </Message>
      </>
    );
  }

  return (
    <>
      <ViewHeader title="Bibliothek" description="Ordner einlesen und Namen oder Genre ändern">
        {pickButton}
      </ViewHeader>
      <ul className="min-h-0 grow overflow-y-auto px-3 pb-6">
        {folders?.map((folder) => (
          <li key={folder.path} className="border-b">
            <button
              type="button"
              title={folder.path}
              onClick={() => onOpen(folder.path)}
              className="flex h-12 w-full items-center gap-3 rounded-md px-3 text-left outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <FolderIcon className="size-4 shrink-0 text-muted-foreground" />
              <span className="grow truncate">{folder.name}</span>
              <span className="tabular-nums text-muted-foreground">{trackCount(folder.track_count)}</span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
