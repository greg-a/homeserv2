import { useRef } from "react";
import { Icon } from "./Icon";

export function TopBar({
  onNewFolder,
  onUpload,
}: {
  onNewFolder: () => void;
  onUpload: (files: File[]) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);

  return (
    <header className="topbar">
      <div className="brand">
        <Icon name="folder" size={22} /> File Vault
      </div>
      <div className="actions">
        <button className="btn" onClick={onNewFolder}>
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
            onUpload(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>
    </header>
  );
}
