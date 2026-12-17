import { useEffect, useState } from "react";

// The current folder lives in the URL hash (#/folder/12), so back/forward and reload work.

function folderFromHash(): number | null {
  const m = window.location.hash.match(/^#\/folder\/(\d+)$/);
  return m ? Number(m[1]) : null;
}

export function navigateToFolder(id: number | null) {
  window.location.hash = id == null ? "#/" : `#/folder/${id}`;
}

/** The folder id from the URL (null = root), kept in sync with the hash. */
export function useFolderRoute(): number | null {
  const [folderId, setFolderId] = useState(folderFromHash);
  useEffect(() => {
    const onHash = () => setFolderId(folderFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return folderId;
}
