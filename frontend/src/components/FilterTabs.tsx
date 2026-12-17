import type { Filter } from "../lib/files";

const LABELS: Record<Filter, string> = {
  all: "All",
  photos: "Photos & videos",
  other: "Other files",
};

export function FilterTabs({ value, onChange }: { value: Filter; onChange: (f: Filter) => void }) {
  return (
    <div className="segmented" role="tablist">
      {(Object.keys(LABELS) as Filter[]).map((f) => (
        <button
          key={f}
          role="tab"
          aria-selected={value === f}
          className={value === f ? "active" : ""}
          onClick={() => onChange(f)}
        >
          {LABELS[f]}
        </button>
      ))}
    </div>
  );
}
