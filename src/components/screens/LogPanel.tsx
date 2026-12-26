import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import type { ExecuteResult, ExecuteStatus } from "@/types/dj-api";

const STATUS_LABELS: Record<ExecuteStatus, string> = {
  moved: "Verschoben",
  restored: "Zurückgesetzt",
  dry_run: "Simuliert",
  skipped: "Übersprungen",
  failed: "Fehlgeschlagen",
};

const STATUS_CLASSES: Record<ExecuteStatus, string> = {
  moved: "text-success",
  restored: "text-success",
  dry_run: "text-muted-foreground",
  skipped: "text-muted-foreground",
  failed: "text-destructive",
};

export function LogPanel({
  results,
  onRestart,
  children,
}: {
  results: ExecuteResult[];
  onRestart: () => void;
  children?: ReactNode;
}) {
  return (
    <div>
      <AppHeader title="Ergebnis">{children}</AppHeader>
      <ul className="mb-4 divide-y divide-border rounded-lg border border-border text-sm">
        {results.map((result) => (
          <li key={result.track_name} className="flex items-start justify-between gap-4 px-3 py-2">
            <div className="min-w-0">
              <div className="truncate">{result.track_name}</div>
              {result.error && <div className="text-xs text-muted-foreground">{result.error}</div>}
            </div>
            <span className={cn("shrink-0", STATUS_CLASSES[result.status])}>
              {STATUS_LABELS[result.status]}
            </span>
          </li>
        ))}
      </ul>
      <Button onClick={onRestart}>Neu scannen</Button>
    </div>
  );
}
