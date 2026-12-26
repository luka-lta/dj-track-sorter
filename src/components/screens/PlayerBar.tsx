import { useEffect, useId, useState } from "react";
import { Pause, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Player } from "@/hooks/use-player";
import { displayTitle, formatDuration, toFileUrl } from "@/lib/tracks";

/** Höchster Wert der rekordbox-Vorschau-Waveform */
const MAX_WAVEFORM_HEIGHT = 31;

function useWaveform(contentId: string | null) {
  const [waveform, setWaveform] = useState<number[] | null>(null);

  useEffect(() => {
    let isCurrent = true;
    setWaveform(null);
    if (!contentId) return;
    window.djApi
      .getWaveform(contentId)
      .then((result) => isCurrent && setWaveform(result.waveform))
      .catch((err) => console.error("Waveform konnte nicht geladen werden", err));
    return () => {
      isCurrent = false;
    };
  }, [contentId]);

  return waveform;
}

function waveformPath(waveform: number[]) {
  const bars = waveform.map((height, x) => {
    const half = Math.max(1, height) / 2;
    return `M${x} ${MAX_WAVEFORM_HEIGHT / 2 - half}h0.7v${half * 2}h-0.7z`;
  });
  return bars.join("");
}

function Waveform({ waveform, progress }: { waveform: number[] | null; progress: number }) {
  const clipId = useId();
  if (!waveform) {
    return (
      <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-primary" style={{ width: `${progress * 100}%` }} />
      </div>
    );
  }

  const path = waveformPath(waveform);
  return (
    <svg
      className="absolute inset-0 size-full"
      viewBox={`0 0 ${waveform.length} ${MAX_WAVEFORM_HEIGHT}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      <clipPath id={clipId}>
        <rect width={waveform.length * progress} height={MAX_WAVEFORM_HEIGHT} />
      </clipPath>
      <path d={path} className="fill-muted-foreground/50" />
      <path d={path} className="fill-primary" clipPath={`url(#${clipId})`} />
    </svg>
  );
}

export function PlayerBar({ player }: { player: Player }) {
  const { track, isPlaying, position, duration } = player;
  const waveform = useWaveform(track?.content_id ?? null);
  if (!track) return null;

  return (
    <div className="mb-3 flex items-center gap-3 rounded-lg border border-border bg-card p-2">
      <Button
        size="icon"
        onClick={() => player.toggle(track)}
        aria-label={isPlaying ? "Pause" : "Abspielen"}
      >
        {isPlaying ? <Pause className="size-4" /> : <Play className="size-4" />}
      </Button>
      {track.artwork_path && (
        <img src={toFileUrl(track.artwork_path)} alt="" className="size-9 rounded-sm object-cover" />
      )}
      <div className="w-44 shrink-0 text-sm">
        <div className="truncate" title={displayTitle(track)}>
          {displayTitle(track)}
        </div>
        <div className="truncate text-xs text-muted-foreground">{track.artist}</div>
      </div>
      <div className="relative h-10 grow">
        <Waveform waveform={waveform} progress={duration > 0 ? position / duration : 0} />
        <input
          type="range"
          min={0}
          max={duration}
          step={0.1}
          value={position}
          onChange={(event) => player.seek(Number(event.target.value))}
          onPointerUp={(event) => event.currentTarget.blur()}
          disabled={duration === 0}
          aria-label="Position im Track"
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </div>
      <span className="w-22 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
        {formatDuration(position)} / {formatDuration(duration)}
      </span>
      <Button variant="ghost" size="icon-sm" onClick={player.stop} aria-label="Player schließen">
        <X className="size-4" />
      </Button>
    </div>
  );
}
