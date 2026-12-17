# File Vault

A local file/photo server: **Rust (axum) backend**, **SQLite** metadata, **React (Vite + TypeScript)** frontend.

- Upload files and photos (button or drag & drop, multiple at once, with progress)
- Create folders (nested), browse with breadcrumbs
- Thumbnail grid for images/videos, full-screen preview with ← / → navigation
- Filter: All / Photos & videos / Other files
- Download and delete files; delete empty folders
- **No duplicates**: every upload is SHA-256 hashed; if identical content already exists anywhere, the server rejects it with `409 Conflict` and tells you where the existing copy is. A *different* file with the same name in the same folder is saved as `name (1).ext`.

## Layout

```
backend/    Rust server (src/main.rs, routes.rs, db.rs, error.rs)
frontend/   React app (src/App.tsx, api.ts, index.css)
```

Data lives in `backend/data/` by default:

```
data/app.db          SQLite database (folders + file metadata)
data/files/<sha256>  file contents, stored by hash
```

Folders are virtual (rows in SQLite); file bytes are stored by content hash, which is what makes duplicates impossible (`files.sha256` is `UNIQUE`).

## Run

Requires Rust (cargo) and Node.js.

**Production-style (one server on :8080):**

```bash
cd frontend && npm install && npm run build
```

```bash
cd backend && cargo run --release
```

Open http://127.0.0.1:8080 on this computer, or http://<this-computer's-LAN-IP>:8080 from your phone or another device on the same network. The backend serves the built UI from `../frontend/dist`.

**Development (hot reload):** run `cargo run` in `backend/` and `npm run dev` in `frontend/`, then open http://localhost:5173 (Vite proxies `/api` to :8080).

### Configuration (env vars)

| Variable     | Default            | Meaning                         |
|--------------|--------------------|---------------------------------|
| `DATA_DIR`   | `data`             | Where the DB and files are kept |
| `BIND_ADDR`  | `0.0.0.0:8080`     | Listen address (all interfaces, so it's reachable on your LAN; use `127.0.0.1:8080` for this computer only) |
| `STATIC_DIR` | `../frontend/dist` | Built frontend to serve         |

Max upload size is 2 GiB per file (`MAX_UPLOAD_BYTES` in `main.rs`). There is no authentication: anyone on your network can view, upload and delete files, so only run it on a network you trust.

## API

| Method | Path | Notes |
|---|---|---|
| GET    | `/api/contents?folder_id=N` | Folder, breadcrumbs, subfolders and files (omit `folder_id` for root) |
| POST   | `/api/folders` | JSON `{"name": "...", "parent_id": null}`; 409 if the name exists |
| DELETE | `/api/folders/{id}` | Only if empty (409 otherwise) |
| POST   | `/api/files?folder_id=N` | multipart field `file`; 201 or 409 `{"error", "existing"}` for duplicates |
| GET    | `/api/files/{id}/content[?download=1]` | Streams the file |
| DELETE | `/api/files/{id}` | Removes the row and the stored bytes |
