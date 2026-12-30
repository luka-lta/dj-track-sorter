import { useEffect, useId, useMemo, useState, type PointerEvent } from "react";
import { Pause, Play } from "lucide-react";
import { Cover } from "@/components/Cover";
import { useAudioPosition } from "@/hooks/use-audio-position";
import type { Player } from "@/hooks/use-player";
import { artistAndAlbum, displayTitle, DOT, formatDuration } from "@/lib/tracks";
import type { ScanTrack } from "@/types/dj-api";

/** Höchster Wert der rekordbox-Vorschau-Waveform */
const MAX_HEIGHT = 31;

/** So viele Messwerte ergeben einen Balken, damit zwischen den Balken Luft bleibt. */
const VALUES_PER_BAR = 2;
const BAR_WIDTH = 0.62;

/** Verhindert eine Abfrage pro Track, wenn man schnell durch die Liste läuft. */
const WAVEFORM_DELAY_MS = 120;

function useWaveform(contentId: string | null) {
  const [waveform, setWaveform] = useState<number[] | null>(null);

  useEffect(() => {
    let isCurrent = true;
    setWaveform(null);
    if (!contentId) return;
    const timeoutId = setTimeout(async () => {
      try {
        const result = await window.djApi.getWaveform(contentId);
        if (isCurrent) setWaveform(result.waveform);
      } catch (err) {
        console.error("Waveform konnte nicht geladen werden", err);
      }
    }, WAVEFORM_DELAY_MS);
    return () => {
      isCurrent = false;
      clearTimeout(timeoutId);
    };
  }, [contentId]);

  return waveform;
}

function toBars(waveform: number[]) {
  const count = Math.ceil(waveform.length / VALUES_PER_BAR);
  return Array.from({ length: count }, (_, i) =>
    Math.max(1, ...waveform.slice(i * VALUES_PER_BAR, (i + 1) * VALUES_PER_BAR)),
  );
}

function Waveform({ waveform, progress }: { waveform: number[] | null; progress: number }) {
  const clipId = useId();
  const shape = useMemo(() => {
    if (!waveform) return null;
    const bars = toBars(waveform);
    const path = bars
      .map((height, x) => `M${x} ${(MAX_HEIGHT - height) / 2}h${BAR_WIDTH}v${height}h-${BAR_WIDTH}z`)
      .join("");
    return { width: bars.length, path };
  }, [waveform]);

  if (!shape) {
    return (
      <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-input">
        <div className="h-full bg-primary" style={{ width: `${progress * 100}%` }} />
      </div>
    );
  }
  return (
    <svg
      className="absolute inset-0 size-full animate-in fade-in-0 duration-200"
      viewBox={`0 0 ${shape.width} ${MAX_HEIGHT}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      <clipPath id={clipId}>
        <rect width={shape.width * progress} height={MAX_HEIGHT} />
      </clipPath>
      <path d={shape.path} className="fill-input" />
      <path d={shape.path} className="fill-primary" clipPath={`url(#${clipId})`} />
    </svg>
  );
}

/** Player am unteren Rand. Zeigt den laufenden Track, sonst den in der Liste ausgewählten. */
export function Deck({ player, preview }: { player: Player; preview: ScanTrack | null }) {
  const track = player.track ?? preview;
  const isLoaded = player.track !== null;
  const audio = useAudioPosition(player.audio, player.isPlaying);
  const waveform = useWaveform(track?.content_id ?? null);
  const [hover, setHover] = useState<number | null>(null);
  if (!track) return null;

  const duration = (isLoaded && audio.duration) || track.duration || 0;
  const position = isLoaded ? audio.position : 0;

  function handlePointerMove(event: PointerEvent<HTMLElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    setHover(Math.min(1, Math.max(0, (event.clientX - left) / width)));
  }

  return (
    <section
      aria-label="Player"
      className="col-span-2 grid grid-cols-[17rem_minmax(0,1fr)_auto] items-center gap-6 border-t bg-sidebar py-4 pr-6 pl-4"
    >
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => player.toggle(track)}
          aria-label={player.isPlaying ? "Pause" : "Abspielen"}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none transition-[scale,filter] duration-150 hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-3 focus-visible:ring-offset-sidebar active:scale-95"
        >
          {player.isPlaying ? (
            <Pause className="size-5 fill-current" strokeWidth={0} />
          ) : (
            <Play className="ml-0.5 size-5 fill-current" strokeWidth={0} />
          )}
        </button>
        <Cover track={track} className="size-11 shrink-0" />
        <div className="min-w-0">
          <p className="truncate font-medium" title={displayTitle(track)}>
            {displayTitle(track)}
          </p>
          <p className="truncate text-muted-foreground">{artistAndAlbum(track).join(DOT) || "Unbekannter Artist"}</p>
        </div>
      </div>

      <div
        className="group relative h-14"
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHover(null)}
      >
        <Waveform waveform={waveform} progress={duration > 0 ? position / duration : 0} />
        {hover !== null && isLoaded && duration > 0 && (
          <div
            className="pointer-events-none absolute inset-y-0 w-px bg-foreground"
            style={{ left: `${hover * 100}%` }}
          >
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-sm bg-foreground px-1.5 text-xs tabular-nums text-background">
              {formatDuration(hover * duration)}
            </span>
          </div>
        )}
        <input
          type="range"
          min={0}
          max={duration}
          step={0.1}
          value={position}
          onChange={(event) => player.seekTo(Number(event.target.value))}
          onPointerUp={(event) => event.currentTarget.blur()}
          disabled={!isLoaded}
          aria-label="Position im Track"
          className="absolute inset-0 size-full opacity-0"
        />
      </div>

      <div className="text-right tabular-nums">
        <p>
          {formatDuration(position)}
          <span className="text-muted-foreground"> / {formatDuration(duration)}</span>
        </p>
        <p className="text-muted-foreground">
          {[track.bpm && `${Math.round(track.bpm)} BPM`, track.key].filter(Boolean).join(DOT)}
        </p>
      </div>
    </section>
  );
}
