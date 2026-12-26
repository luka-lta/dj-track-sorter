import { useEffect, useState } from "react";

const readPosition = (audio: HTMLAudioElement) => ({
  position: audio.currentTime,
  duration: Number.isFinite(audio.duration) ? audio.duration : 0,
});

/** Position in Sekunden. Läuft bei Wiedergabe pro Bild mit, damit sich die Waveform flüssig füllt. */
export function useAudioPosition(audio: HTMLAudioElement, isPlaying: boolean) {
  const [state, setState] = useState(() => readPosition(audio));

  useEffect(() => {
    const update = () => setState(readPosition(audio));
    const events = ["timeupdate", "seeked", "durationchange", "emptied"];
    events.forEach((event) => audio.addEventListener(event, update));
    return () => events.forEach((event) => audio.removeEventListener(event, update));
  }, [audio]);

  useEffect(() => {
    if (!isPlaying) return;
    let frame = requestAnimationFrame(function tick() {
      setState(readPosition(audio));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [audio, isPlaying]);

  return state;
}
