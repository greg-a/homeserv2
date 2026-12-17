use std::{
    path::PathBuf,
    sync::{Arc, Mutex},
};

use axum::{
    Json,
    body::Body,
    extract::{Multipart, Path, Query, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use tokio::io::AsyncWriteExt;
use tokio_util::io::ReaderStream;

use crate::{
    db::{self, FileEntry, Folder},
    error::{AppError, AppResult},
};

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Mutex<Connection>>,
    pub data_dir: PathBuf,
}

impl AppState {
    pub fn files_dir(&self) -> PathBuf {
        self.data_dir.join("files")
    }
    pub fn tmp_dir(&self) -> PathBuf {
        self.data_dir.join("tmp")
    }
    fn conn(&self) -> std::sync::MutexGuard<'_, Connection> {
        self.db.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

#[derive(Deserialize)]
pub struct FolderQuery {
    folder_id: Option<i64>,
}

fn ensure_folder_exists(conn: &Connection, id: Option<i64>) -> AppResult<()> {
    if let Some(id) = id {
        if db::folder(conn, id)?.is_none() {
            return Err(AppError::not_found(format!("Folder {id} not found")));
        }
    }
    Ok(())
}

// ---------- listing ----------

#[derive(Serialize)]
pub struct Contents {
    folder: Option<Folder>,
    breadcrumbs: Vec<Folder>,
    folders: Vec<Folder>,
    files: Vec<FileEntry>,
}

/// GET /api/contents?folder_id=N  (omit folder_id for the root)
pub async fn contents(
    State(st): State<AppState>,
    Query(q): Query<FolderQuery>,
) -> AppResult<Json<Contents>> {
    let conn = st.conn();
    let folder = match q.folder_id {
        Some(id) => Some(
            db::folder(&conn, id)?
                .ok_or_else(|| AppError::not_found(format!("Folder {id} not found")))?,
        ),
        None => None,
    };
    Ok(Json(Contents {
        breadcrumbs: db::breadcrumbs(&conn, q.folder_id)?,
        folders: db::list_folders(&conn, q.folder_id)?,
        files: db::list_files(&conn, q.folder_id)?,
        folder,
    }))
}

// ---------- folders ----------

fn validate_name(raw: &str) -> AppResult<String> {
    let name = raw.trim();
    if name.is_empty() {
        return Err(AppError::bad_request("Name cannot be empty"));
    }
    if name == "." || name == ".." {
        return Err(AppError::bad_request("Invalid name"));
    }
    if name.chars().any(|c| c == '/' || c == '\\' || c.is_control()) {
        return Err(AppError::bad_request("Name cannot contain / or \\"));
    }
    if name.len() > 255 {
        return Err(AppError::bad_request("Name is too long (max 255 bytes)"));
    }
    Ok(name.to_string())
}

#[derive(Deserialize)]
pub struct NewFolder {
    name: String,
    parent_id: Option<i64>,
}

/// POST /api/folders  {"name": "...", "parent_id": null}
pub async fn create_folder(
    State(st): State<AppState>,
    Json(body): Json<NewFolder>,
) -> AppResult<(StatusCode, Json<Folder>)> {
    let name = validate_name(&body.name)?;
    let conn = st.conn();
    ensure_folder_exists(&conn, body.parent_id)?;
    if db::name_taken(&conn, body.parent_id, &name)? {
        return Err(AppError::conflict(format!(
            "\"{name}\" already exists in this folder"
        )));
    }
    let folder = db::create_folder(&conn, &name, body.parent_id)?;
    Ok((StatusCode::CREATED, Json(folder)))
}

/// DELETE /api/folders/{id}  (only empty folders)
pub async fn delete_folder(State(st): State<AppState>, Path(id): Path<i64>) -> AppResult<StatusCode> {
    let conn = st.conn();
    ensure_folder_exists(&conn, Some(id))?;
    if !db::folder_is_empty(&conn, id)? {
        return Err(AppError::conflict("Folder is not empty"));
    }
    db::delete_folder(&conn, id)?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- files ----------

/// Removes the wrapped path on drop unless it has already been moved away.
struct TempFile(PathBuf);
impl Drop for TempFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn clean_file_name(raw: &str) -> String {
    // Browsers normally send a bare name, but strip any path just in case.
    let base = raw.rsplit(['/', '\\']).next().unwrap_or("").trim();
    let cleaned: String = base.chars().filter(|c| !c.is_control()).collect();
    if cleaned.is_empty() || cleaned == "." || cleaned == ".." {
        "file".to_string()
    } else {
        cleaned
    }
}

/// POST /api/files?folder_id=N   multipart/form-data with a single `file` field.
///
/// The body is streamed to a temp file while its SHA-256 is computed. If a file
/// with identical content already exists anywhere, the upload is rejected with
/// 409 Conflict and the existing file is returned under `existing`.
pub async fn upload(
    State(st): State<AppState>,
    Query(q): Query<FolderQuery>,
    mut multipart: Multipart,
) -> AppResult<(StatusCode, Json<FileEntry>)> {
    ensure_folder_exists(&st.conn(), q.folder_id)?;

    while let Some(mut field) = multipart.next_field().await? {
        if field.name() != Some("file") {
            continue;
        }
        let original_name = clean_file_name(field.file_name().unwrap_or("file"));

        // Stream to disk + hash.
        let tmp = TempFile(st.tmp_dir().join(uuid::Uuid::new_v4().to_string()));
        let mut out = tokio::fs::File::create(&tmp.0).await?;
        let mut hasher = Sha256::new();
        let mut size: i64 = 0;
        while let Some(chunk) = field.chunk().await? {
            hasher.update(&chunk);
            size += chunk.len() as i64;
            out.write_all(&chunk).await?;
        }
        out.flush().await?;
        out.sync_all().await?;
        drop(out);
        let hash = hex::encode(hasher.finalize());

        // Everything below happens under the DB lock, so check-then-insert is race-free.
        let conn = st.conn();
        if let Some(existing) = db::file_by_hash(&conn, &hash)? {
            let location = db::path_string(&conn, existing.folder_id)?;
            return Err(AppError::with_body(
                StatusCode::CONFLICT,
                json!({
                    "error": format!(
                        "Duplicate file: identical content already exists as \"{location}{}\"",
                        existing.name
                    ),
                    "existing": existing,
                }),
            ));
        }

        let name = db::unique_name(&conn, q.folder_id, &original_name)?;
        let mime = mime_guess::from_path(&name)
            .first_or_octet_stream()
            .essence_str()
            .to_string();

        let final_path = st.files_dir().join(&hash);
        std::fs::rename(&tmp.0, &final_path)?;
        match db::insert_file(&conn, &name, q.folder_id, size, &mime, &hash) {
            Ok(entry) => return Ok((StatusCode::CREATED, Json(entry))),
            Err(e) => {
                let _ = std::fs::remove_file(&final_path);
                return Err(e.into());
            }
        }
    }

    Err(AppError::bad_request("Missing multipart field \"file\""))
}

#[derive(Deserialize)]
pub struct ContentQuery {
    download: Option<String>,
}

fn content_disposition(kind: &str, name: &str) -> String {
    // RFC 5987 encoding so non-ASCII names survive.
    let mut encoded = String::new();
    for b in name.bytes() {
        if b.is_ascii_alphanumeric() || b"-._~".contains(&b) {
            encoded.push(b as char);
        } else {
            encoded.push_str(&format!("%{b:02X}"));
        }
    }
    let ascii_fallback: String = name
        .chars()
        .map(|c| if c.is_ascii_graphic() && c != '"' && c != '\\' || c == ' ' { c } else { '_' })
        .collect();
    format!("{kind}; filename=\"{ascii_fallback}\"; filename*=UTF-8''{encoded}")
}

/// GET /api/files/{id}/content[?download=1]
pub async fn file_content(
    State(st): State<AppState>,
    Path(id): Path<i64>,
    Query(q): Query<ContentQuery>,
) -> AppResult<Response> {
    let entry = db::file(&st.conn(), id)?
        .ok_or_else(|| AppError::not_found(format!("File {id} not found")))?;
    let file = tokio::fs::File::open(st.files_dir().join(&entry.sha256))
        .await
        .map_err(|_| AppError::not_found("File content is missing on disk"))?;

    let kind = if q.download.is_some() { "attachment" } else { "inline" };
    Ok((
        [
            (header::CONTENT_TYPE, entry.mime.clone()),
            (header::CONTENT_LENGTH, entry.size.to_string()),
            (header::CONTENT_DISPOSITION, content_disposition(kind, &entry.name)),
            (header::ETAG, format!("\"{}\"", entry.sha256)),
            // Uploaded HTML/SVG must never run script in our origin.
            (header::CONTENT_SECURITY_POLICY, "sandbox".to_string()),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff".to_string()),
        ],
        Body::from_stream(ReaderStream::new(file)),
    )
        .into_response())
}

/// DELETE /api/files/{id}
pub async fn delete_file(State(st): State<AppState>, Path(id): Path<i64>) -> AppResult<StatusCode> {
    let conn = st.conn();
    let entry = db::file(&conn, id)?
        .ok_or_else(|| AppError::not_found(format!("File {id} not found")))?;
    db::delete_file(&conn, id)?;
    match std::fs::remove_file(st.files_dir().join(&entry.sha256)) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(e.into()),
    }
    Ok(StatusCode::NO_CONTENT)
}
