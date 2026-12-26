const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** "Heute", "Gestern" oder das Datum, das Jahr nur wenn es nicht das aktuelle ist */
export function formatDay(iso: string, now = new Date()) {
  const date = new Date(iso);
  const daysAgo = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
  if (daysAgo === 0) return "Heute";
  if (daysAgo === 1) return "Gestern";
  const isThisYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString("de-DE", {
    day: "numeric",
    month: "short",
    year: isThisYear ? undefined : "numeric",
  });
}

export function formatDayAndTime(iso: string) {
  const time = new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return `${formatDay(iso)}, ${time} Uhr`;
}
