import { useEffect, useState } from "react";

const POLL_INTERVAL_MS = 3 * 1000;

/** Prüft regelmäßig, ob rekordbox läuft. Während eines Laufs ist das Backend beschäftigt. */
export function useRekordboxStatus(isPaused: boolean) {
  const [isRunning, setIsRunning] = useState<boolean | null>(null);

  useEffect(() => {
    if (isPaused) return;
    let isCurrent = true;
    async function poll() {
      if (document.hidden) return;
      try {
        const status = await window.djApi.getStatus();
        if (isCurrent) setIsRunning(status.rekordbox_running);
      } catch (err) {
        console.error("rekordbox-Status konnte nicht gelesen werden", err);
      }
    }
    poll();
    const intervalId = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      isCurrent = false;
      clearInterval(intervalId);
    };
  }, [isPaused]);

  return isRunning;
}
