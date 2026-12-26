import { Disc3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { toFileUrl } from "@/lib/tracks";
import type { ScanTrack } from "@/types/dj-api";

const HUE_STEPS = 12;
const DEGREES_PER_STEP = 360 / HUE_STEPS;

/** Gleicher Artist, gleicher Farbton: hilft beim Wiedererkennen von Tracks ohne Cover. */
function coverHue(track: ScanTrack) {
  const text = track.artist ?? track.track_name;
  const sum = [...text].reduce((total, char) => total + char.charCodeAt(0), 0);
  return (sum % HUE_STEPS) * DEGREES_PER_STEP;
}

export function Cover({ track, className }: { track: ScanTrack; className?: string }) {
  if (track.artwork_path) {
    return (
      <img
        src={toFileUrl(track.artwork_path)}
        alt=""
        loading="lazy"
        draggable={false}
        className={cn("rounded-sm object-cover", className)}
      />
    );
  }
  const hue = coverHue(track);
  return (
    <span
      className={cn("flex items-center justify-center rounded-sm", className)}
      style={{ background: `oklch(0.33 0.045 ${hue})`, color: `oklch(0.76 0.07 ${hue})` }}
    >
      <Disc3 className="size-[45%]" strokeWidth={1.5} />
    </span>
  );
}
