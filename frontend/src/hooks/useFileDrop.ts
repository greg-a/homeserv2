import { useState, type DragEvent } from "react";

/**
 * Drag-and-drop of files onto an element. Dropped directories are skipped
 * (only plain files are passed on) and reported via `onSkipped`.
 */
export function useFileDrop(onFiles: (files: File[]) => void, onSkipped: () => void) {
  const [dragging, setDragging] = useState(false);

  const handlers = {
    onDragOver(e: DragEvent) {
      if (e.dataTransfer.types.includes("Files")) {
        e.preventDefault();
        setDragging(true);
      }
    },
    onDragLeave(e: DragEvent) {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
    },
    onDrop(e: DragEvent) {
      e.preventDefault();
      setDragging(false);
      const files: File[] = [];
      let skipped = 0;
      for (const item of Array.from(e.dataTransfer.items)) {
        if (item.kind !== "file") continue;
        const entry = item.webkitGetAsEntry?.();
        if (entry && !entry.isFile) {
          skipped++;
          continue;
        }
        const f = item.getAsFile();
        if (f) files.push(f);
      }
      if (skipped > 0) onSkipped();
      onFiles(files);
    },
  };

  return { dragging, handlers };
}
