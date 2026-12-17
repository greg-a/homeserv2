import type { FileEntry } from "../api";

export const isImage = (f: FileEntry) => f.mime.startsWith("image/");
export const isVideo = (f: FileEntry) => f.mime.startsWith("video/");
export const isMedia = (f: FileEntry) => isImage(f) || isVideo(f);

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let n = bytes / 1024;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(n < 10 ? 1 : 0)} ${units[i]}`;
}

// SQLite CURRENT_TIMESTAMP is UTC "YYYY-MM-DD HH:MM:SS".
export const formatDate = (s: string) => new Date(s.replace(" ", "T") + "Z").toLocaleString();

/** Short upper-case extension for the file-type badge, e.g. "PDF". */
export function extension(name: string) {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toUpperCase().slice(0, 4) : "";
}

export type Filter = "all" | "photos" | "other";

export function matchesFilter(f: FileEntry, filter: Filter) {
  if (filter === "photos") return isMedia(f);
  if (filter === "other") return !isMedia(f);
  return true;
}
