export interface Folder {
  id: number;
  name: string;
  parent_id: number | null;
  created_at: string;
}

export interface FileEntry {
  id: number;
  name: string;
  folder_id: number | null;
  size: number;
  mime: string;
  sha256: string;
  created_at: string;
}

export interface Contents {
  folder: Folder | null;
  breadcrumbs: Folder[];
  folders: Folder[];
  files: FileEntry[];
}

export class ApiError extends Error {
  status: number;
  body: { error?: string; existing?: FileEntry };

  constructor(status: number, body: ApiError["body"]) {
    super(body.error ?? `Request failed (${status})`);
    this.status = status;
    this.body = body;
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let body: ApiError["body"] = {};
  try {
    body = await res.json();
  } catch {
    body = { error: res.statusText };
  }
  return new ApiError(res.status, body);
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw await parseError(res);
  return res.status === 204 ? (undefined as T) : res.json();
}

const folderQuery = (folderId: number | null) =>
  folderId == null ? "" : `?folder_id=${folderId}`;

export const getContents = (folderId: number | null) =>
  request<Contents>(`/api/contents${folderQuery(folderId)}`);

export const createFolder = (name: string, parentId: number | null) =>
  request<Folder>("/api/folders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, parent_id: parentId }),
  });

export const deleteFolder = (id: number) =>
  request<void>(`/api/folders/${id}`, { method: "DELETE" });

export const deleteFile = (id: number) =>
  request<void>(`/api/files/${id}`, { method: "DELETE" });

export const fileUrl = (id: number, download = false) =>
  `/api/files/${id}/content${download ? "?download=1" : ""}`;

/** Uploads one file. Uses XHR (not fetch) so we can report upload progress. */
export function uploadFile(
  file: File,
  folderId: number | null,
  onProgress: (fraction: number) => void,
): Promise<FileEntry> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/files${folderQuery(folderId)}`);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.response);
      else reject(new ApiError(xhr.status, xhr.response ?? {}));
    };
    xhr.onerror = () => reject(new ApiError(0, { error: "Network error" }));
    const form = new FormData();
    form.append("file", file, file.name);
    xhr.send(form);
  });
}
