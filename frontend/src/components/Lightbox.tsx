import { useEffect } from "react";
import { fileUrl, type FileEntry } from "../api";
import { formatDate, formatSize, isVideo } from "../lib/files";
import { Icon } from "./Icon";

/** Full-screen photo/video viewer. ← / → step through `items`, Esc closes. */
export function Lightbox({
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

  const stop = (e: React.MouseEvent) => e.stopPropagation();

  return (
    <div className="lightbox" onClick={onClose}>
      <div className="lb-top" onClick={stop}>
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
      <div className="lb-body" onClick={stop}>
        {isVideo(file) ? (
          <video key={file.id} src={fileUrl(file.id)} controls autoPlay />
        ) : (
          <img key={file.id} src={fileUrl(file.id)} alt={file.name} />
        )}
      </div>
      {prev && (
        <button className="lb-nav left" onClick={(e) => (stop(e), onNavigate(prev))}>
          <Icon name="left" size={28} />
        </button>
      )}
      {next && (
        <button className="lb-nav right" onClick={(e) => (stop(e), onNavigate(next))}>
          <Icon name="right" size={28} />
        </button>
      )}
    </div>
  );
}
