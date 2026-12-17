import type { Folder } from "../api";
import { navigateToFolder } from "../hooks/useFolderRoute";
import { Icon } from "./Icon";

export function Breadcrumbs({ crumbs }: { crumbs: Folder[] }) {
  return (
    <ol className="breadcrumbs">
      <li>
        <button onClick={() => navigateToFolder(null)}>
          <Icon name="home" size={16} /> Home
        </button>
      </li>
      {crumbs.map((c, i) => (
        <li key={c.id}>
          <span className="sep">/</span>
          {i === crumbs.length - 1 ? (
            <span className="current">{c.name}</span>
          ) : (
            <button onClick={() => navigateToFolder(c.id)}>{c.name}</button>
          )}
        </li>
      ))}
    </ol>
  );
}
