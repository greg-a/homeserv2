import type { UploadItem, UploadStatus } from "../hooks/useUploads";

const LABELS: Record<UploadStatus, string> = {
  queued: "Waiting",
  uploading: "Uploading",
  done: "Uploaded",
  duplicate: "Duplicate — not saved",
  error: "Failed",
};

export function UploadPanel({ uploads, onClear }: { uploads: UploadItem[]; onClear: () => void }) {
  if (uploads.length === 0) return null;
  const active = uploads.filter((u) => u.status === "queued" || u.status === "uploading").length;

  return (
    <aside className="upload-panel">
      <header>
        <strong>
          {active > 0 ? `Uploading ${active} file${active > 1 ? "s" : ""}…` : "Uploads"}
        </strong>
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
                {u.status === "uploading" ? `${Math.round(u.progress * 100)}%` : LABELS[u.status]}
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
