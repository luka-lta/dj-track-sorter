import { AppHeader } from "@/components/AppHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { PlanItem } from "@/types/dj-api";

export function ConfirmDialog({
  plan,
  isDryRun,
  isRunning,
  onConfirm,
  onCancel,
}: {
  plan: PlanItem[];
  isDryRun: boolean;
  isRunning: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div>
      <AppHeader
        title="Vorschau"
        badge={isDryRun && <Badge variant="secondary">Simulation</Badge>}
      />
      <div className="flex flex-col gap-2 mb-4">
        {plan.map((item) => (
          <div
            key={item.track_name}
            className="rounded-lg border border-border bg-card p-3"
          >
            {item.warnings.length > 0 ? (
              <span className="text-destructive text-sm">
                {item.track_name} — übersprungen: {item.warnings.join(" ")}
              </span>
            ) : (
              <span>
                {item.track_name} → {item.target_path}
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <Button onClick={onConfirm} disabled={isRunning}>
          {isRunning ? "Läuft..." : isDryRun ? "Simulieren" : "Ausführen"}
        </Button>
        <Button variant="outline" onClick={onCancel} disabled={isRunning}>
          Zurück
        </Button>
      </div>
    </div>
  );
}
