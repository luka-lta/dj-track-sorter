import { useEffect, useState } from "react";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { fileName, shortPath, trackCount } from "@/lib/tracks";
import type { ExecuteResult, PlanItem, Progress } from "@/types/dj-api";

export interface Review {
  plan: PlanItem[];
  /** Anzeigenamen zum Zeitpunkt der Vorschau, da die Tracks nach dem Lauf nicht mehr im Eingang sind */
  titles: ReadonlyMap<string, string>;
}

type Phase = { name: "review" } | { name: "running" } | { name: "done"; results: ExecuteResult[] };

function groupByGenre(items: PlanItem[]) {
  const groups = new Map<string, PlanItem[]>();
  for (const item of items) {
    const genre = item.genre ?? "";
    groups.set(genre, [...(groups.get(genre) ?? []), item]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b, "de"));
}

function parentFolder(path: string) {
  return path.replace(/[\\/][^\\/]*$/, "");
}

function Leftovers({ conflicts, stayCount, titles }: {
  conflicts: PlanItem[];
  stayCount: number;
  titles: ReadonlyMap<string, string>;
}) {
  if (conflicts.length + stayCount === 0) return null;
  return (
    <section className="mt-7">
      <h3 className="font-medium">Bleibt im Eingang</h3>
      <ul className="mt-1">
        {conflicts.map((item) => (
          <li key={item.track_name} className="py-1.5">
            <p className="truncate">{titles.get(item.track_name)}</p>
            <p className="text-xs text-warning">Im Ordner {item.genre} liegt schon eine gleichnamige Datei</p>
          </li>
        ))}
        {stayCount > 0 && (
          <li className="py-1.5 text-muted-foreground">
            {conflicts.length > 0 && "Außerdem "}
            {trackCount(stayCount)} ohne Genre oder zurückgestellt
          </li>
        )}
      </ul>
    </section>
  );
}

function RunProgress({ total }: { total: number }) {
  const [progress, setProgress] = useState<Progress>({ done: 0, total });
  useEffect(() => window.djApi.onProgress(setProgress), []);

  return (
    <div className="flex grow flex-col justify-center px-8 pb-16">
      <p className="text-4xl font-semibold tracking-tight tabular-nums">
        {progress.done}
        <span className="text-muted-foreground"> / {progress.total}</span>
      </p>
      <p className="mt-1 text-muted-foreground">Tracks einsortiert</p>
      <div
        role="progressbar"
        aria-valuenow={progress.done}
        aria-valuemax={progress.total}
        aria-label="Fortschritt"
        className="mt-6 h-1.5 overflow-hidden rounded-full bg-input"
      >
        <div
          className="h-full origin-left bg-primary transition-transform duration-200"
          style={{ transform: `scaleX(${progress.total ? progress.done / progress.total : 0})` }}
        />
      </div>
    </div>
  );
}

function Outcome({ results, titles }: { results: ExecuteResult[]; titles: ReadonlyMap<string, string> }) {
  const failed = results.filter((result) => result.status === "failed");
  const isDryRun = results.some((result) => result.status === "dry_run");
  const count = results.filter((result) => ["moved", "dry_run"].includes(result.status)).length;

  return (
    <div className="flex min-h-0 grow flex-col overflow-y-auto px-8 py-10">
      <div className="my-auto">
        {failed.length === 0 && (
          <CircleCheck className="size-11 animate-in zoom-in-50 fade-in-0 text-success duration-300" strokeWidth={1.25} />
        )}
        <SheetTitle className="mt-5 text-2xl font-semibold tracking-tight">
          {trackCount(count)} {isDryRun ? "geprüft" : "einsortiert"}
        </SheetTitle>
        <SheetDescription className="mt-1.5 text-pretty text-muted-foreground">
          {isDryRun
            ? "Das war ein Probelauf, es wurde nichts verändert. Du kannst ihn in den Einstellungen ausschalten."
            : "Ordner, Genre und Pfad in rekordbox sind auf dem neuesten Stand."}
        </SheetDescription>
        {failed.length > 0 && (
          <section className="mt-7">
            <h3 className="font-medium text-destructive">{trackCount(failed.length)} nicht verschoben</h3>
            <ul className="mt-1 select-text">
              {failed.map((result) => (
                <li key={result.track_name} className="py-1.5">
                  <p className="truncate">{titles.get(result.track_name)}</p>
                  <p className="text-xs text-pretty text-muted-foreground">{result.error}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

export function ReviewSheet({
  review,
  isDryRun,
  isRekordboxRunning,
  onExecute,
  onShowHistory,
  onClose,
}: {
  review: Review;
  isDryRun: boolean;
  isRekordboxRunning: boolean;
  onExecute: (selectedTracks: string[]) => Promise<ExecuteResult[]>;
  onShowHistory: () => void;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>({ name: "review" });
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const assigned = review.plan.filter((item) => item.source !== "skip");
  const conflicts = assigned.filter((item) => item.warnings.length > 0);
  const movable = assigned.filter((item) => item.warnings.length === 0);
  const included = movable.filter((item) => !excluded.has(item.track_name));
  const isBlocked = isRekordboxRunning && !isDryRun;

  function toggle(items: PlanItem[], isIncluded: boolean) {
    const names = items.map((item) => item.track_name);
    const others = [...excluded].filter((name) => !names.includes(name));
    setExcluded(new Set(isIncluded ? others : [...others, ...names]));
  }

  async function execute() {
    setError(null);
    setPhase({ name: "running" });
    try {
      const results = await onExecute(included.map((item) => item.track_name));
      setPhase({ name: "done", results });
    } catch (err) {
      setError((err as Error).message);
      setPhase({ name: "review" });
    }
  }

  return (
    <Sheet open onOpenChange={(open) => !open && phase.name !== "running" && onClose()}>
      <SheetContent>
        {phase.name === "review" && (
          <>
            <div className="px-6 pt-6 pb-4">
              <SheetTitle className="text-xl font-semibold tracking-tight">
                {isDryRun ? "Probelauf prüfen" : "Einsortieren prüfen"}
              </SheetTitle>
              <SheetDescription className="text-muted-foreground">
                {isDryRun ? "Es wird nichts verändert." : "Dateien und die Einträge in rekordbox werden angepasst."}
              </SheetDescription>
            </div>
            <div className="min-h-0 grow overflow-y-auto border-t px-6 py-5">
              {groupByGenre(movable).map(([genre, items]) => {
                const count = items.filter((item) => !excluded.has(item.track_name)).length;
                return (
                  <section key={genre} className="not-first:mt-6">
                    <div className="flex items-baseline gap-2">
                      <h3 className="font-medium">{genre}</h3>
                      <span className="tabular-nums text-primary">{count}</span>
                      <span
                        className="ml-auto truncate text-xs text-muted-foreground"
                        title={parentFolder(items[0].target_path!)}
                      >
                        {shortPath(parentFolder(items[0].target_path!))}
                      </span>
                    </div>
                    <ul className="mt-1">
                      {items.map((item) => (
                        <li key={item.track_name}>
                          <label className="flex items-center gap-3 py-1.5">
                            <Checkbox
                              checked={!excluded.has(item.track_name)}
                              onCheckedChange={(checked) => toggle([item], checked === true)}
                            />
                            <span className="min-w-0">
                              <span className="block truncate">{review.titles.get(item.track_name)}</span>
                              {fileName(item.target_path!) !== item.track_name && (
                                <span className="block truncate text-xs text-muted-foreground" title={item.track_name}>
                                  Neuer Dateiname: {fileName(item.target_path!)}
                                </span>
                              )}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
              <Leftovers
                conflicts={conflicts}
                stayCount={review.plan.length - assigned.length + excluded.size}
                titles={review.titles}
              />
            </div>
            <div className="border-t p-6">
              {(isBlocked || error) && (
                <p role="status" className="mb-4 flex gap-2.5 text-pretty text-warning">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                  {isBlocked
                    ? "rekordbox läuft noch. Beende es, dann geht es hier sofort weiter."
                    : error}
                </p>
              )}
              <div className="flex gap-2">
                <Button size="lg" className="grow" disabled={isBlocked || included.length === 0} onClick={execute}>
                  {trackCount(included.length)} {isDryRun ? "simulieren" : "einsortieren"}
                </Button>
                <Button size="lg" variant="ghost" onClick={onClose}>
                  Abbrechen
                </Button>
              </div>
            </div>
          </>
        )}

        {phase.name === "running" && (
          <>
            <SheetTitle className="sr-only">Tracks werden einsortiert</SheetTitle>
            <SheetDescription className="sr-only">Bitte warten</SheetDescription>
            <RunProgress total={included.length} />
          </>
        )}

        {phase.name === "done" && (
          <>
            <Outcome results={phase.results} titles={review.titles} />
            <div className="flex gap-2 border-t p-6">
              <Button size="lg" className="grow" onClick={onClose} autoFocus>
                Fertig
              </Button>
              {phase.results.some((result) => result.status === "moved") && (
                <Button size="lg" variant="ghost" onClick={onShowHistory}>
                  Zum Verlauf
                </Button>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
