import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  createFolder,
  deleteFile,
  deleteFolder,
  fileUrl,
  getContents,
  uploadFile,
  type Contents,
  type FileEntry,
  type Folder,
} from "./api";
import { Icon } from "./icons";

// ---------- helpers ----------

const isImage = (f: FileEntry) => f.mime.startsWith("image/");
const isVideo = (f: FileEntry) => f.mime.startsWith("video/");
const isMedia = (f: FileEntry) => isImage(f) || isVideo(f);

function formatSize(bytes: number) {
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
const formatDate = (s: string) => new Date(s.replace(" ", "T") + "Z").toLocaleString();

function extension(name: string) {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toUpperCase().slice(0, 4) : "";
}

// Current folder lives in the URL hash (#/folder/12) so back/forward and reload work.
function folderFromHash(): number | null {
  const m = window.location.hash.match(/^#\/folder\/(\d+)$/);
  return m ? Number(m[1]) : null;
}
function navigate(id: number | null) {
  window.location.hash = id == null ? "#/" : `#/folder/${id}`;
}

type UploadStatus = "queued" | "uploading" | "done" | "duplicate" | "error";
interface UploadItem {
  key: number;
  name: string;
  progress: number;
  status: UploadStatus;
  message?: string;
}

type Filter = "all" | "photos" | "other";

// ---------- app ----------

export default function App() {
  const [folderId, setFolderId] = useState<number | null>(folderFromHash);
  const [contents, setContents] = useState<Contents | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [preview, setPreview] = useState<FileEntry | null>(null);
  const [dragging, setDragging] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const fileInput = useRef<HTMLInputElement>(null);
  const folderIdRef = useRef(folderId);
  folderIdRef.current = folderId;
  const uploadKey = useRef(0);
  const uploadChain = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    const onHash = () => setFolderId(folderFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const refresh = useCallback(async () => {
    const id = folderIdRef.current;
    try {
      const data = await getContents(id);
      if (folderIdRef.current === id) {
        setContents(data);
        setLoadError(null);
      }
    } catch (e) {
      if (folderIdRef.current === id) setLoadError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    setContents(null);
    setPreview(null);
    refresh();
  }, [folderId, refresh]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // ----- uploads -----

  const updateUpload = (key: number, patch: Partial<UploadItem>) =>
    setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...patch } : u)));

  const startUploads = (files: File[]) => {
    if (files.length === 0) return;
    const target = folderIdRef.current;
    const items: UploadItem[] = files.map((f) => ({
      key: ++uploadKey.current,
      name: f.name,
      progress: 0,
      status: "queued",
    }));
    setUploads((list) => [...items, ...list]);

    // Upload one at a time (chained after any batch already running), so
    // duplicates inside the same batch are detected deterministically.
    uploadChain.current = uploadChain.current.then(async () => {
      for (const [i, file] of files.entries()) {
        const { key } = items[i];
        updateUpload(key, { status: "uploading" });
        try {
          const entry = await uploadFile(file, target, (p) => updateUpload(key, { progress: p }));
          updateUpload(key, {
            status: "done",
            progress: 1,
            message: entry.name !== file.name ? `Saved as "${entry.name}"` : undefined,
          });
          if (folderIdRef.current === target) refresh();
        } catch (e) {
          const err = e as ApiError;
          updateUpload(key, {
            status: err.status === 409 ? "duplicate" : "error",
            message: err.message,
          });
        }
      }
    });
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    // Skip dropped directories: only plain files are uploaded.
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
    if (skipped > 0) {
      setToast("Folders can't be dropped — only files were uploaded.");
    }
    startUploads(files);
  };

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
      setToast((e as Error).message);
    }
  };

  const onDeleteFile = async (f: FileEntry) => {
    if (!confirm(`Delete "${f.name}"? This cannot be undone.`)) return;
    try {
      await deleteFile(f.id);
      if (preview?.id === f.id) setPreview(null);
      refresh();
    } catch (e) {
      setToast((e as Error).message);
    }
  };

  // ----- derived -----

  const files = (contents?.files ?? []).filter((f) =>
    filter === "all" ? true : filter === "photos" ? isMedia(f) : !isMedia(f),
  );
  const folders = filter === "all" ? contents?.folders ?? [] : [];
  const mediaFiles = files.filter(isMedia);
  const isEmpty = contents && folders.length === 0 && files.length === 0;

  return (
    <div
      className="app"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <header className="topbar">
        <div className="brand">
          <Icon name="folder" size={22} /> File Vault
        </div>
        <div className="actions">
          <button className="btn" onClick={() => setCreatingFolder(true)}>
            <Icon name="folderPlus" /> New folder
          </button>
          <button className="btn primary" onClick={() => fileInput.current?.click()}>
            <Icon name="upload" /> Upload
          </button>
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              startUploads(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </div>
      </header>

      <nav className="toolbar">
        <Breadcrumbs crumbs={contents?.breadcrumbs ?? []} />
        <div className="segmented" role="tablist">
          {(["all", "photos", "other"] as const).map((f) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              className={filter === f ? "active" : ""}
              onClick={() => setFilter(f)}
            >
              {f === "all" ? "All" : f === "photos" ? "Photos & videos" : "Other files"}
            </button>
          ))}
        </div>
      </nav>

      <main className="content">
        {loadError && (
          <div className="empty">
            <p>{loadError}</p>
            <button className="btn" onClick={() => navigate(null)}>
              Go to root
            </button>
          </div>
        )}

        {!contents && !loadError && <div className="empty muted">Loading…</div>}

        {(creatingFolder || folders.length > 0 || files.length > 0) && (
          <div className="grid">
            {creatingFolder && (
              <NewFolderCard onCreate={onCreateFolder} onCancel={() => setCreatingFolder(false)} />
            )}
            {folders.map((f) => (
              <div
                key={`d${f.id}`}
                className="card folder"
                onClick={() => navigate(f.id)}
                title={f.name}
              >
                <div className="thumb folder-thumb">
                  <Icon name="folder" size={56} />
                </div>
                <div className="meta">
                  <span className="name">{f.name}</span>
                  <span className="sub">Folder</span>
                </div>
                <div className="hover-actions">
                  <button
                    title="Delete folder"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteFolder(f);
                    }}
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              </div>
            ))}
            {files.map((f) => (
              <div
                key={`f${f.id}`}
                className="card"
                title={`${f.name}\n${formatSize(f.size)} · ${formatDate(f.created_at)}`}
                onClick={() =>
                  isMedia(f) ? setPreview(f) : window.open(fileUrl(f.id), "_blank", "noopener")
                }
              >
                <div className="thumb">
                  {isImage(f) ? (
                    <img src={fileUrl(f.id)} alt={f.name} loading="lazy" />
                  ) : isVideo(f) ? (
                    <>
                      <video src={fileUrl(f.id) + "#t=0.1"} preload="metadata" muted />
                      <span className="play-badge">
                        <Icon name="play" size={18} />
                      </span>
                    </>
                  ) : (
                    <div className="file-icon">
                      <Icon name="file" size={48} />
                      <span className="ext">{extension(f.name)}</span>
                    </div>
                  )}
                </div>
                <div className="meta">
                  <span className="name">{f.name}</span>
                  <span className="sub">{formatSize(f.size)}</span>
                </div>
                <div className="hover-actions">
                  <a
                    href={fileUrl(f.id, true)}
                    title="Download"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Icon name="download" size={16} />
                  </a>
                  <button
                    title="Delete"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteFile(f);
                    }}
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {isEmpty && !creatingFolder && (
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

      {uploads.length > 0 && (
        <UploadPanel uploads={uploads} onClear={() => setUploads((l) => l.filter((u) => u.status === "queued" || u.status === "uploading"))} />
      )}

      {dragging && (
        <div className="drop-overlay">
          <div>
            <Icon name="upload" size={48} />
            <p>Drop files to upload to {contents?.folder ? `"${contents.folder.name}"` : "the root folder"}</p>
          </div>
        </div>
      )}

      {preview && (
        <Lightbox
          file={preview}
          items={mediaFiles}
          onNavigate={setPreview}
          onClose={() => setPreview(null)}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

// ---------- components ----------

function Breadcrumbs({ crumbs }: { crumbs: Folder[] }) {
  return (
    <ol className="breadcrumbs">
      <li>
        <button onClick={() => navigate(null)}>
          <Icon name="home" size={16} /> Home
        </button>
      </li>
      {crumbs.map((c, i) => (
        <li key={c.id}>
          <span className="sep">/</span>
          {i === crumbs.length - 1 ? (
            <span className="current">{c.name}</span>
          ) : (
            <button onClick={() => navigate(c.id)}>{c.name}</button>
          )}
        </li>
      ))}
    </ol>
  );
}

function NewFolderCard({
  onCreate,
  onCancel,
}: {
  onCreate: (name: string) => Promise<string | undefined>;
  onCancel: () => void;
}) {
  const [name, setName] = useState("New folder");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    const err = await onCreate(name);
    setBusy(false);
    if (err) setError(err);
  };

  return (
    <div className="card folder editing">
      <div className="thumb folder-thumb">
        <Icon name="folder" size={56} />
      </div>
      <form
        className="meta"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          autoFocus
          value={name}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => e.key === "Escape" && onCancel()}
          onBlur={() => !name.trim() && onCancel()}
        />
        {error ? <span className="sub error">{error}</span> : <span className="sub">Enter to create · Esc to cancel</span>}
      </form>
    </div>
  );
}

function UploadPanel({ uploads, onClear }: { uploads: UploadItem[]; onClear: () => void }) {
  const active = uploads.filter((u) => u.status === "queued" || u.status === "uploading").length;
  const label: Record<UploadStatus, string> = {
    queued: "Waiting",
    uploading: "Uploading",
    done: "Uploaded",
    duplicate: "Duplicate — not saved",
    error: "Failed",
  };
  return (
    <aside className="upload-panel">
      <header>
        <strong>{active > 0 ? `Uploading ${active} file${active > 1 ? "s" : ""}…` : "Uploads"}</strong>
        {active === 0 && (
          <button className="link" onClick={onClear}>
            Clear
          </button>
        )}
      </header>
      <ul>
        {uploads.map((u) => (
          <li key={u.key} className={`status-${u.status}`}>
            <div className="row">
              <span className="name" title={u.name}>
                {u.name}
              </span>
              <span className="badge">
                {u.status === "uploading" ? `${Math.round(u.progress * 100)}%` : label[u.status]}
              </span>
            </div>
            {u.status === "uploading" && (
              <div className="bar">
                <div style={{ width: `${u.progress * 100}%` }} />
              </div>
            )}
            {u.message && <div className="msg">{u.message}</div>}
          </li>
        ))}
      </ul>
    </aside>
  );
}

function Lightbox({
  file,
  items,
  onNavigate,
  onClose,
}: {
  file: FileEntry;
  items: FileEntry[];
  onNavigate: (f: FileEntry) => void;
  onClose: () => void;
}) {
  const index = items.findIndex((f) => f.id === file.id);
  const prev = index > 0 ? items[index - 1] : null;
  const next = index >= 0 && index < items.length - 1 ? items[index + 1] : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && prev) onNavigate(prev);
      if (e.key === "ArrowRight" && next) onNavigate(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prev, next, onNavigate, onClose]);

  return (
    <div className="lightbox" onClick={onClose}>
      <div className="lb-top" onClick={(e) => e.stopPropagation()}>
        <span className="name">{file.name}</span>
        <span className="sub">
          {formatSize(file.size)} · {formatDate(file.created_at)}
        </span>
        <a className="icon-btn" href={fileUrl(file.id, true)} title="Download">
          <Icon name="download" />
        </a>
        <button className="icon-btn" onClick={onClose} title="Close (Esc)">
          <Icon name="close" />
        </button>
      </div>
      <div className="lb-body" onClick={(e) => e.stopPropagation()}>
        {isVideo(file) ? (
          <video key={file.id} src={fileUrl(file.id)} controls autoPlay />
        ) : (
          <img key={file.id} src={fileUrl(file.id)} alt={file.name} />
        )}
      </div>
      {prev && (
        <button
          className="lb-nav left"
          onClick={(e) => {
            e.stopPropagation();
            onNavigate(prev);
          }}
        >
          <Icon name="left" size={28} />
        </button>
      )}
      {next && (
        <button
          className="lb-nav right"
          onClick={(e) => {
            e.stopPropagation();
            onNavigate(next);
          }}
        >
          <Icon name="right" size={28} />
        </button>
      )}
    </div>
  );
}
