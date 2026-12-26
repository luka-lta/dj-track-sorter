import { FolderField, HotkeyGrid, SwitchField, type SettingsChange } from "@/components/settings/fields";
import { Button } from "@/components/ui/button";
import type { Settings } from "@/types/dj-api";

export function WelcomeView({ settings, onChange }: { settings: Settings; onChange: SettingsChange }) {
  return (
    <main className="h-full overflow-y-auto">
      <div className="drag-region h-13" />
      <div className="mx-auto max-w-xl px-6 pt-4 pb-12">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">Neue Tracks hören, Taste drücken, fertig</h1>
        <p className="mt-2 text-pretty text-muted-foreground">
          DJ Track Sorter verschiebt deine Tracks in Genre-Ordner und hält rekordbox dabei auf dem neuesten Stand.
        </p>
        <div className="mt-7 border-t">
          <FolderField
            label="Eingang"
            hint="Hier landen deine neuen Tracks."
            path={settings.neu_dir}
            onChange={(neu_dir) => onChange({ neu_dir })}
          />
          <FolderField
            label="Musikordner"
            hint="Hier entsteht für jedes Genre ein Unterordner."
            path={settings.dj_root}
            onChange={(dj_root) => onChange({ dj_root })}
          />
          <SwitchField
            id="dry-run"
            label="Mit einem Probelauf starten"
            description="Du siehst, was passieren würde, ohne dass sich etwas ändert."
            checked={settings.dry_run}
            onChange={(dry_run) => onChange({ dry_run })}
          />
        </div>
        <section className="mt-3 border-t pt-5">
          <h2>Tasten für deine Genres</h2>
          {settings.known_genres.length > 0 ? (
            <>
              <p className="mb-4 text-muted-foreground">
                {settings.known_genres.length} Genres in rekordbox gefunden. Lege die häufigsten auf 1 bis 9.
              </p>
              <HotkeyGrid settings={settings} onChange={onChange} />
            </>
          ) : (
            <p className="text-pretty text-warning">
              Keine Genres gefunden. Lege in rekordbox die MyTag-Kategorie „Genre“ an und lade die Genres danach in den
              Einstellungen neu.
            </p>
          )}
        </section>
        <Button size="lg" className="mt-9 min-w-40" onClick={() => onChange({ setup_done: true })}>
          Loslegen
        </Button>
      </div>
    </main>
  );
}
