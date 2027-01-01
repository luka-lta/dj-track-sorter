import { useEffect, useState, type ReactNode } from "react";
import { ChevronRight, Folder as FolderIcon, FolderOpen, Library, Search } from "lucide-react";
import { toast } from "sonner";
import { Message } from "@/components/Message";
import { ViewHeader } from "@/components/ViewHeader";
import { Button } from "@/components/ui/button";
import { trackCount } from "@/lib/tracks";
import type { Folder } from "@/types/dj-api";

function FolderEntry({ folder, icon, onOpen }: {
  folder: Folder;
  icon: ReactNode;
  onOpen: (path: string) => void;
}) {
  return (
    <li className="border-b">
      <button
        type="button"
        title={folder.path}
        onClick={() => onOpen(folder.path)}
        className="flex h-12 w-full items-center gap-3 rounded-md px-3 text-left outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="shrink-0 text-muted-foreground [&_svg]:size-4">{icon}</span>
        <span className="grow truncate">{folder.name}</span>
        <span className="tabular-nums text-muted-foreground">{trackCount(folder.track_count)}</span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </button>
    </li>
  );
}

/** Auswahl zwischen den Ordnern im Musikordner und einem beliebigen anderen */
export function FolderPicker({ onOpen }: { onOpen: (path: string, search?: string) => void }) {
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [root, setRoot] = useState<Folder | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    window.djApi
      .listFolders()
      .then((result) => {
        setFolders(result.folders);
        setRoot(result.root);
      })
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
        <form
          className="relative"
          onSubmit={(event) => {
            event.preventDefault();
            if (root) onOpen(root.path, search.trim());
          }}
        >
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="In allen Ordnern suchen"
            aria-label="In allen Ordnern suchen, Enter startet die Suche"
            className="h-9 w-60 rounded-md bg-secondary pr-2 pl-8.5 outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
        </form>
        {pickButton}
      </ViewHeader>
      <ul className="min-h-0 grow overflow-y-auto px-3 pb-6">
        {root && <FolderEntry folder={{ ...root, name: "Alle Ordner" }} icon={<Library />} onOpen={onOpen} />}
        {folders?.map((folder) => (
          <FolderEntry key={folder.path} folder={folder} icon={<FolderIcon />} onOpen={onOpen} />
        ))}
      </ul>
    </>
  );
}
