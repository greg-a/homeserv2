import { useRef, useState } from "react";
import { uploadFile, type ApiError } from "../api";

export type UploadStatus = "queued" | "uploading" | "done" | "duplicate" | "error";

export interface UploadItem {
  key: number;
  name: string;
  progress: number;
  status: UploadStatus;
  message?: string;
}

const isActive = (u: UploadItem) => u.status === "queued" || u.status === "uploading";

/**
 * Upload queue. Files go up one at a time (later batches wait for earlier
 * ones), so duplicates inside a single batch are detected deterministically.
 * `onUploaded` is called with the target folder after each successful upload.
 */
export function useUploads(onUploaded: (folderId: number | null) => void) {
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const nextKey = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const onUploadedRef = useRef(onUploaded);
  onUploadedRef.current = onUploaded;

  const update = (key: number, patch: Partial<UploadItem>) =>
    setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...patch } : u)));

  const startUploads = (files: File[], folderId: number | null) => {
    if (files.length === 0) return;
    const items: UploadItem[] = files.map((f) => ({
      key: ++nextKey.current,
      name: f.name,
      progress: 0,
      status: "queued",
    }));
    setUploads((list) => [...items, ...list]);

    queue.current = queue.current.then(async () => {
      for (const [i, file] of files.entries()) {
        const { key } = items[i];
        update(key, { status: "uploading" });
        try {
          const entry = await uploadFile(file, folderId, (p) => update(key, { progress: p }));
          update(key, {
            status: "done",
            progress: 1,
            message: entry.name !== file.name ? `Saved as "${entry.name}"` : undefined,
          });
          onUploadedRef.current(folderId);
        } catch (e) {
          const err = e as ApiError;
          update(key, {
            status: err.status === 409 ? "duplicate" : "error",
            message: err.message,
          });
        }
      }
    });
  };

  const clearFinished = () => setUploads((list) => list.filter(isActive));

  return { uploads, startUploads, clearFinished };
}
