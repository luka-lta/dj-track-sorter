import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { displayTitle, toFileUrl } from "@/lib/tracks";
import type { ScanTrack } from "@/types/dj-api";

export interface Player {
  track: ScanTrack | null;
  isPlaying: boolean;
  /** Position in Sekunden */
  position: number;
  /** Länge in Sekunden, 0 solange unbekannt */
  duration: number;
  toggle(track: ScanTrack): void;
  play(track: ScanTrack): void;
  seek(position: number): void;
  stop(): void;
}

export function usePlayer(): Player {
  const audio = useMemo(() => new Audio(), []);
  const trackRef = useRef<ScanTrack | null>(null);
  const [track, setTrack] = useState<ScanTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const listeners = {
      play: () => setIsPlaying(true),
      pause: () => setIsPlaying(false),
      timeupdate: () => setPosition(audio.currentTime),
      seeked: () => setPosition(audio.currentTime),
      durationchange: () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0),
      error: () => {
        if (!trackRef.current) return;
        toast.error(`„${displayTitle(trackRef.current)}“ kann nicht abgespielt werden`);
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
    setPosition(0);
    setDuration(next?.duration ?? 0);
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

  function seek(target: number) {
    if (!trackRef.current || !Number.isFinite(audio.duration)) return;
    audio.currentTime = Math.min(Math.max(0, target), audio.duration);
  }

  function stop() {
    audio.pause();
    select(null);
    audio.removeAttribute("src");
  }

  return { track, isPlaying, position, duration, toggle, play, seek, stop };
}
