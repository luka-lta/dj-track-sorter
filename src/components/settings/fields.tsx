import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { assignHotkey, HOTKEY_COUNT, hotkeyGenres } from "@/lib/tracks";
import type { Settings } from "@/types/dj-api";

const NO_GENRE_VALUE = "__none__";

export type SettingsChange = (changes: Partial<Settings>) => void;

export function Field({
  label,
  description,
  children,
}: {
  label: ReactNode;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-8 border-b py-4 last:border-b-0">
      <div className="min-w-0">
        <div>{label}</div>
        <div className="text-pretty text-muted-foreground">{description}</div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function FolderField({
  label,
  path,
  hint,
  onChange,
}: {
  label: string;
  path: string;
  hint: string;
  onChange: (path: string) => void;
}) {
  async function pick() {
    const picked = await window.djApi.pickFolder();
    if (picked) onChange(picked);
  }

  return (
    <Field
      label={label}
      description={
        <>
          <p>{hint}</p>
          <p className="mt-1 truncate text-foreground/80 select-text" title={path}>
            {path}
          </p>
        </>
      }
    >
      <Button variant="outline" size="sm" onClick={pick} aria-label={`${label} ändern`}>
        Ändern
      </Button>
    </Field>
  );
}

export function SwitchField({
  id,
  label,
  description,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Field label={<label htmlFor={id}>{label}</label>} description={description}>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </Field>
  );
}

export function HotkeyGrid({ settings, onChange }: { settings: Settings; onChange: SettingsChange }) {
  const current = hotkeyGenres(settings);
  const hotkeys = Array.from({ length: HOTKEY_COUNT }, (_, i) => current[i] ?? "");

  return (
    <div className="grid grid-cols-3 gap-x-5 gap-y-2.5">
      {hotkeys.map((genre, index) => (
        <div key={index} className="flex min-w-0 items-center gap-2.5">
          <kbd className="w-3 shrink-0 font-sans tabular-nums text-muted-foreground">{index + 1}</kbd>
          <Select
            value={genre || NO_GENRE_VALUE}
            onValueChange={(value) =>
              onChange({ genre_hotkeys: assignHotkey(hotkeys, index, value === NO_GENRE_VALUE ? "" : value) })
            }
          >
            <SelectTrigger size="sm" className="w-full min-w-0" aria-label={`Genre für Taste ${index + 1}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value={NO_GENRE_VALUE}>Nicht belegt</SelectItem>
              {settings.known_genres.map((known) => (
                <SelectItem key={known} value={known}>
                  {known}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ))}
    </div>
  );
}
