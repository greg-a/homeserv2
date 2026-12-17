import { useEffect, useState } from "react";
import {
  createFolder,
  deleteFile,
  deleteFolder,
  fileUrl,
  type FileEntry,
  type Folder,
} from "../api";
import { useFileDrop } from "../hooks/useFileDrop";
import { useFolderContents } from "../hooks/useFolderContents";
import { navigateToFolder, useFolderRoute } from "../hooks/useFolderRoute";
import { useToast } from "../hooks/useToast";
import { useUploads } from "../hooks/useUploads";
import { isMedia, matchesFilter, type Filter } from "../lib/files";
import { Breadcrumbs } from "./Breadcrumbs";
import { FileCard } from "./FileCard";
import { FilterTabs } from "./FilterTabs";
import { FolderCard } from "./FolderCard";
import { Icon } from "./Icon";
import { Lightbox } from "./Lightbox";
import { NewFolderCard } from "./NewFolderCard";
import { TopBar } from "./TopBar";
import { UploadPanel } from "./UploadPanel";

/** The main screen: one folder's contents plus upload, new-folder and preview. */
export function FileBrowser() {
  const folderId = useFolderRoute();
  const { contents, error, refresh } = useFolderContents(folderId);
  const { uploads, startUploads, clearFinished } = useUploads((target) => {
    if (target === folderId) refresh();
  });
  const [toast, showToast] = useToast();
  const [filter, setFilter] = useState<Filter>("all");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [preview, setPreview] = useState<FileEntry | null>(null);

  useEffect(() => setPreview(null), [folderId]);

  const upload = (files: File[]) => startUploads(files, folderId);
  const drop = useFileDrop(upload, () =>
    showToast("Folders can't be dropped — only files were uploaded."),
  );

  // ----- actions -----

  const onCreateFolder = async (name: string) => {
    try {
      await createFolder(name, folderId);
      setCreatingFolder(false);
      refresh();
    } catch (e) {
      return (e as Error).message;
    }
  };

  const onDeleteFolder = async (f: Folder) => {
    if (!confirm(`Delete folder "${f.name}"?`)) return;
    try {
      await deleteFolder(f.id);
      refresh();
    } catch (e) {
      showToast((e as Error).message);
    }
  };

  const onDeleteFile = async (f: FileEntry) => {
    if (!confirm(`Delete "${f.name}"? This cannot be undone.`)) return;
    try {
      await deleteFile(f.id);
      if (preview?.id === f.id) setPreview(null);
      refresh();
    } catch (e) {
      showToast((e as Error).message);
    }
  };

  const onOpenFile = (f: FileEntry) =>
    isMedia(f) ? setPreview(f) : window.open(fileUrl(f.id), "_blank", "noopener");

  // ----- what to show -----

  const files = (contents?.files ?? []).filter((f) => matchesFilter(f, filter));
  const folders = filter === "all" ? (contents?.folders ?? []) : [];
  const hasItems = creatingFolder || folders.length > 0 || files.length > 0;

  return (
    <div className="app" {...drop.handlers}>
      <TopBar onNewFolder={() => setCreatingFolder(true)} onUpload={upload} />

      <nav className="toolbar">
        <Breadcrumbs crumbs={contents?.breadcrumbs ?? []} />
        <FilterTabs value={filter} onChange={setFilter} />
      </nav>

      <main className="content">
        {error ? (
          <div className="empty">
            <p>{error}</p>
            <button className="btn" onClick={() => navigateToFolder(null)}>
              Go to root
            </button>
          </div>
        ) : !contents ? (
          <div className="empty muted">Loading…</div>
        ) : hasItems ? (
          <div className="grid">
            {creatingFolder && (
              <NewFolderCard onCreate={onCreateFolder} onCancel={() => setCreatingFolder(false)} />
            )}
            {folders.map((f) => (
              <FolderCard
                key={`d${f.id}`}
                folder={f}
                onOpen={() => navigateToFolder(f.id)}
                onDelete={() => onDeleteFolder(f)}
              />
            ))}
            {files.map((f) => (
              <FileCard
                key={`f${f.id}`}
                file={f}
                onOpen={() => onOpenFile(f)}
                onDelete={() => onDeleteFile(f)}
              />
            ))}
          </div>
        ) : (
          <div className="empty">
            <Icon name="upload" size={40} />
            <p>
              {filter === "all"
                ? "This folder is empty. Drop files here or use Upload."
                : "Nothing matches this filter."}
            </p>
          </div>
        )}
      </main>

      <UploadPanel uploads={uploads} onClear={clearFinished} />

      {drop.dragging && (
        <div className="drop-overlay">
          <div>
            <Icon name="upload" size={48} />
            <p>
              Drop files to upload to{" "}
              {contents?.folder ? `"${contents.folder.name}"` : "the root folder"}
            </p>
          </div>
        </div>
      )}

      {preview && (
        <Lightbox
          file={preview}
          items={files.filter(isMedia)}
          onNavigate={setPreview}
          onClose={() => setPreview(null)}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
