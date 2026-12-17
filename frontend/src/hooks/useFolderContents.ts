import { useCallback, useEffect, useRef, useState } from "react";
import { getContents, type Contents } from "../api";

/** Loads a folder's contents; `refresh` reloads whichever folder is current. */
export function useFolderContents(folderId: number | null) {
  const [contents, setContents] = useState<Contents | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Ignore responses for a folder the user has already left.
  const current = useRef(folderId);
  current.current = folderId;

  const refresh = useCallback(async () => {
    const id = current.current;
    try {
      const data = await getContents(id);
      if (current.current === id) {
        setContents(data);
        setError(null);
      }
    } catch (e) {
      if (current.current === id) setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    setContents(null);
    refresh();
  }, [folderId, refresh]);

  return { contents, error, refresh };
}
