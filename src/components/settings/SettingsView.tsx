import type { ReactNode } from "react";
import { ViewHeader } from "@/components/ViewHeader";
import { BackupList } from "@/components/settings/BackupList";
import {
  Field,
  FolderField,
  HotkeyGrid,
  SwitchField,
  type SettingsChange,
} from "@/components/settings/fields";
import { Button } from "@/components/ui/button";
import type { Settings } from "@/types/dj-api";

const SHORTCUTS = [
  ["↑ ↓", "Track wechseln, mit Umschalt mehrere auswählen"],
  ["Leertaste", "Abspielen oder pausieren"],
  ["← →", "10 Sekunden spulen"],
  ["Enter", "Vorschlag übernehmen oder Genre wählen"],
  ["0", "Genre-Auswahl zurücksetzen"],
  ["X", "Track beim Einsortieren auslassen"],
  ["/", "Suchen"],
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-9 first:mt-2">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function SettingsView({
  settings,
  isRekordboxRunning,
  onChange,
  onSyncGenres,
  onRestoreBackup,
}: {
  settings: Settings;
  isRekordboxRunning: boolean;
  onChange: SettingsChange;
  onSyncGenres: () => void;
  onRestoreBackup: (id: string) => Promise<unknown>;
}) {
  return (
    <>
      <ViewHeader title="Einstellungen" />
      <div className="min-h-0 grow overflow-y-auto px-6 pb-10">
        <div className="max-w-2xl">
          <Section title="Ordner">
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
          </Section>

          <Section title="Einsortieren">
            <SwitchField
              id="auto-advance"
              label="Nach dem Zuordnen weiterspringen"
              description="Eine Taste setzt das Genre und geht direkt zum nächsten Track."
              checked={settings.auto_advance}
              onChange={(auto_advance) => onChange({ auto_advance })}
            />
            <SwitchField
              id="clean-names"
              label="Namen aufräumen"
              description="Entfernt Zusätze wie „Free Download“, trägt Interpret und Titel ein und benennt die Datei nach Titel und Version."
              checked={settings.clean_names}
              onChange={(clean_names) => onChange({ clean_names })}
            />
            <SwitchField
              id="dry-run"
              label="Probelauf"
              description="Einsortieren und Bearbeiten werden nur simuliert, Dateien und rekordbox bleiben unverändert."
              checked={settings.dry_run}
              onChange={(dry_run) => onChange({ dry_run })}
            />
            <Field
              label="Genres aus rekordbox"
              description={`${settings.known_genres.length} Einträge aus der MyTag-Kategorie „Genre“`}
            >
              <Button variant="outline" size="sm" onClick={onSyncGenres}>
                Neu laden
              </Button>
            </Field>
          </Section>

          <Section title="Backups">
            <BackupList isRekordboxRunning={isRekordboxRunning} onRestore={onRestoreBackup} />
          </Section>

          <Section title="Tasten für Genres">
            <p className="mt-1 mb-4 text-muted-foreground">Lege deine häufigsten Genres auf 1 bis 9.</p>
            <HotkeyGrid settings={settings} onChange={onChange} />
          </Section>

          <Section title="Weitere Tasten">
            <dl className="mt-3 grid grid-cols-[6rem_1fr] gap-y-2">
              {SHORTCUTS.map(([keys, action]) => (
                <div key={keys} className="contents">
                  <dt>{keys}</dt>
                  <dd className="text-muted-foreground">{action}</dd>
                </div>
              ))}
            </dl>
          </Section>
        </div>
      </div>
    </>
  );
}
