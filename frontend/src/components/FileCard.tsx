import { fileUrl, type FileEntry } from "../api";
import { extension, formatDate, formatSize, isImage, isVideo } from "../lib/files";
import { Icon } from "./Icon";

function Thumbnail({ file }: { file: FileEntry }) {
  if (isImage(file)) {
    return <img src={fileUrl(file.id)} alt={file.name} loading="lazy" />;
  }
  if (isVideo(file)) {
    return (
      <>
        <video src={fileUrl(file.id) + "#t=0.1"} preload="metadata" muted />
        <span className="play-badge">
          <Icon name="play" size={18} />
        </span>
      </>
    );
  }
  return (
    <div className="file-icon">
      <Icon name="file" size={48} />
      <span className="ext">{extension(file.name)}</span>
    </div>
  );
}

export function FileCard({
  file,
  onOpen,
  onDelete,
}: {
  file: FileEntry;
  onOpen: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className="card"
      title={`${file.name}\n${formatSize(file.size)} · ${formatDate(file.created_at)}`}
      onClick={onOpen}
    >
      <div className="thumb">
        <Thumbnail file={file} />
      </div>
      <div className="meta">
        <span className="name">{file.name}</span>
        <span className="sub">{formatSize(file.size)}</span>
      </div>
      <div className="hover-actions">
        <a href={fileUrl(file.id, true)} title="Download" onClick={(e) => e.stopPropagation()}>
          <Icon name="download" size={16} />
        </a>
        <button
          title="Delete"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
        >
          <Icon name="trash" size={16} />
        </button>
      </div>
    </div>
  );
}
