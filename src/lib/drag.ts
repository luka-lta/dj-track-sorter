import type { DragEvent } from "react";
import { trackCount } from "@/lib/tracks";

const DRAG_TYPE = "application/x-dj-tracks";

export function startTrackDrag(event: DragEvent, names: string[], label: string) {
  event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(names));
  event.dataTransfer.effectAllowed = "move";

  // Der Browser bildet das Element einmalig ab, danach wird es nicht mehr gebraucht.
  const preview = document.createElement("div");
  preview.className =
    "fixed -top-20 left-0 max-w-60 truncate rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground";
  preview.textContent = names.length === 1 ? label : trackCount(names.length);
  document.body.append(preview);
  event.dataTransfer.setDragImage(preview, -8, 16);
  setTimeout(() => preview.remove());
}

export function hasDraggedTracks(event: DragEvent) {
  return event.dataTransfer.types.includes(DRAG_TYPE);
}

export function readDraggedTracks(event: DragEvent): string[] {
  return JSON.parse(event.dataTransfer.getData(DRAG_TYPE) || "[]");
}
