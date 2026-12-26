import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { displayTitle, toFileUrl } from "@/lib/tracks";
import type { ScanTrack } from "@/types/dj-api";

export interface Player {
  audio: HTMLAudioElement;
  track: ScanTrack | null;
  isPlaying: boolean;
  toggle(track: ScanTrack): void;
  play(track: ScanTrack): void;
  seekTo(position: number): void;
  seekBy(offset: number): void;
  stop(): void;
}

export function usePlayer(): Player {
  const audio = useMemo(() => new Audio(), []);
  const trackRef = useRef<ScanTrack | null>(null);
  const [track, setTrack] = useState<ScanTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    const listeners = {
      play: () => setIsPlaying(true),
      pause: () => setIsPlaying(false),
      error: () => {
        if (!trackRef.current) return;
        toast.error(`„${displayTitle(trackRef.current)}“ lässt sich nicht abspielen`, {
          description: "Die Datei ist beschädigt oder das Format wird nicht unterstützt.",
        });
      },
    };
    const entries = Object.entries(listeners);
    entries.forEach(([event, listener]) => audio.addEventListener(event, listener));
    return () => {
      entries.forEach(([event, listener]) => audio.removeEventListener(event, listener));
      audio.pause();
    };
  }, [audio]);

  function select(next: ScanTrack | null) {
    trackRef.current = next;
    setTrack(next);
  }

  function resume() {
    // Abbrüche durch schnelles Weiterschalten sind normal, echte Fehler meldet das error-Event.
    audio.play().catch(() => {});
  }

  function play(next: ScanTrack) {
    select(next);
    audio.src = toFileUrl(next.track_path);
    resume();
  }

  function toggle(next: ScanTrack) {
    if (trackRef.current?.track_path !== next.track_path) return play(next);
    if (audio.paused) return resume();
    audio.pause();
  }

  function seekTo(target: number) {
    if (!trackRef.current || !Number.isFinite(audio.duration)) return;
    audio.currentTime = Math.min(Math.max(0, target), audio.duration);
  }

  function stop() {
    audio.pause();
    select(null);
    audio.removeAttribute("src");
  }

  return {
    audio,
    track,
    isPlaying,
    toggle,
    play,
    seekTo,
    seekBy: (offset) => seekTo(audio.currentTime + offset),
    stop,
  };
}
