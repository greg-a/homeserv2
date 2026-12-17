import type { Folder } from "../api";
import { Icon } from "./Icon";

export function FolderCard({
  folder,
  onOpen,
  onDelete,
}: {
  folder: Folder;
  onOpen: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="card folder" onClick={onOpen} title={folder.name}>
      <div className="thumb folder-thumb">
        <Icon name="folder" size={56} />
      </div>
      <div className="meta">
        <span className="name">{folder.name}</span>
        <span className="sub">Folder</span>
      </div>
      <div className="hover-actions">
        <button
          title="Delete folder"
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
