import { useState } from "react";
import { Icon } from "./Icon";

/** Inline "name your new folder" card. `onCreate` resolves to an error message, or nothing on success. */
export function NewFolderCard({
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
        {error ? (
          <span className="sub error">{error}</span>
        ) : (
          <span className="sub">Enter to create · Esc to cancel</span>
        )}
      </form>
    </div>
  );
}
