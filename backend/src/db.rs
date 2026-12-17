//! SQLite schema and queries.
//!
//! Folders are virtual (rows in `folders`). File contents live on disk under
//! `data/files/<sha256>`; the `files.sha256` UNIQUE constraint is what makes
//! duplicate content impossible.
//!
//! "Root" is represented as `NULL` parent/folder id. Lookups use
//! `IFNULL(col, 0)` so they match the expression indexes below.

use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
pub struct Folder {
    pub id: i64,
    pub name: String,
    pub parent_id: Option<i64>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct FileEntry {
    pub id: i64,
    pub name: String,
    pub folder_id: Option<i64>,
    pub size: i64,
    pub mime: String,
    pub sha256: String,
    pub created_at: String,
}

pub fn open(path: &Path) -> rusqlite::Result<Connection> {
    let conn = Connection::open(path)?;
    conn.execute_batch(
        r#"
        PRAGMA foreign_keys = ON;
        PRAGMA journal_mode = WAL;

        CREATE TABLE IF NOT EXISTS folders (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            name       TEXT    NOT NULL,
            parent_id  INTEGER REFERENCES folders(id),
            created_at TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE UNIQUE INDEX IF NOT EXISTS folders_unique_name
            ON folders (IFNULL(parent_id, 0), name);

        CREATE TABLE IF NOT EXISTS files (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            name       TEXT    NOT NULL,
            folder_id  INTEGER REFERENCES folders(id),
            size       INTEGER NOT NULL,
            mime       TEXT    NOT NULL,
            sha256     TEXT    NOT NULL UNIQUE,
            created_at TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE UNIQUE INDEX IF NOT EXISTS files_unique_name
            ON files (IFNULL(folder_id, 0), name);
        "#,
    )?;
    Ok(conn)
}

fn folder_from_row(row: &Row) -> rusqlite::Result<Folder> {
    Ok(Folder {
        id: row.get("id")?,
        name: row.get("name")?,
        parent_id: row.get("parent_id")?,
        created_at: row.get("created_at")?,
    })
}

fn file_from_row(row: &Row) -> rusqlite::Result<FileEntry> {
    Ok(FileEntry {
        id: row.get("id")?,
        name: row.get("name")?,
        folder_id: row.get("folder_id")?,
        size: row.get("size")?,
        mime: row.get("mime")?,
        sha256: row.get("sha256")?,
        created_at: row.get("created_at")?,
    })
}

const FOLDER_COLS: &str = "id, name, parent_id, created_at";
const FILE_COLS: &str = "id, name, folder_id, size, mime, sha256, created_at";

pub fn folder(conn: &Connection, id: i64) -> rusqlite::Result<Option<Folder>> {
    conn.query_row(
        &format!("SELECT {FOLDER_COLS} FROM folders WHERE id = ?1"),
        [id],
        folder_from_row,
    )
    .optional()
}

/// Folder chain from the root down to (and including) `id`.
pub fn breadcrumbs(conn: &Connection, id: Option<i64>) -> rusqlite::Result<Vec<Folder>> {
    let mut chain = Vec::new();
    let mut current = id;
    while let Some(fid) = current {
        match folder(conn, fid)? {
            Some(f) => {
                current = f.parent_id;
                chain.push(f);
            }
            None => break,
        }
    }
    chain.reverse();
    Ok(chain)
}

/// Human-readable path like `/Photos/2024/` for a folder id (root = `/`).
pub fn path_string(conn: &Connection, id: Option<i64>) -> rusqlite::Result<String> {
    let mut path = String::from("/");
    for f in breadcrumbs(conn, id)? {
        path.push_str(&f.name);
        path.push('/');
    }
    Ok(path)
}

pub fn list_folders(conn: &Connection, parent: Option<i64>) -> rusqlite::Result<Vec<Folder>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {FOLDER_COLS} FROM folders WHERE IFNULL(parent_id, 0) = ?1 ORDER BY name COLLATE NOCASE"
    ))?;
    stmt.query_map([parent.unwrap_or(0)], folder_from_row)?
        .collect()
}

pub fn list_files(conn: &Connection, folder: Option<i64>) -> rusqlite::Result<Vec<FileEntry>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {FILE_COLS} FROM files WHERE IFNULL(folder_id, 0) = ?1 ORDER BY name COLLATE NOCASE"
    ))?;
    stmt.query_map([folder.unwrap_or(0)], file_from_row)?
        .collect()
}

/// True if a folder or file with this name already exists directly inside `parent`.
pub fn name_taken(conn: &Connection, parent: Option<i64>, name: &str) -> rusqlite::Result<bool> {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM folders WHERE IFNULL(parent_id, 0) = ?1 AND name = ?2)
             OR EXISTS(SELECT 1 FROM files   WHERE IFNULL(folder_id, 0) = ?1 AND name = ?2)",
        params![parent.unwrap_or(0), name],
        |r| r.get(0),
    )
}

/// `name` if free, otherwise `name (1).ext`, `name (2).ext`, ...
pub fn unique_name(conn: &Connection, parent: Option<i64>, name: &str) -> rusqlite::Result<String> {
    if !name_taken(conn, parent, name)? {
        return Ok(name.to_string());
    }
    let (stem, ext) = match name.rsplit_once('.') {
        Some((stem, ext)) if !stem.is_empty() => (stem, format!(".{ext}")),
        _ => (name, String::new()),
    };
    let mut n = 1;
    loop {
        let candidate = format!("{stem} ({n}){ext}");
        if !name_taken(conn, parent, &candidate)? {
            return Ok(candidate);
        }
        n += 1;
    }
}

pub fn create_folder(conn: &Connection, name: &str, parent: Option<i64>) -> rusqlite::Result<Folder> {
    conn.query_row(
        &format!("INSERT INTO folders (name, parent_id) VALUES (?1, ?2) RETURNING {FOLDER_COLS}"),
        params![name, parent],
        folder_from_row,
    )
}

pub fn folder_is_empty(conn: &Connection, id: i64) -> rusqlite::Result<bool> {
    conn.query_row(
        "SELECT NOT EXISTS(SELECT 1 FROM folders WHERE parent_id = ?1)
            AND NOT EXISTS(SELECT 1 FROM files WHERE folder_id = ?1)",
        [id],
        |r| r.get(0),
    )
}

pub fn delete_folder(conn: &Connection, id: i64) -> rusqlite::Result<usize> {
    conn.execute("DELETE FROM folders WHERE id = ?1", [id])
}

pub fn file(conn: &Connection, id: i64) -> rusqlite::Result<Option<FileEntry>> {
    conn.query_row(
        &format!("SELECT {FILE_COLS} FROM files WHERE id = ?1"),
        [id],
        file_from_row,
    )
    .optional()
}

pub fn file_by_hash(conn: &Connection, sha256: &str) -> rusqlite::Result<Option<FileEntry>> {
    conn.query_row(
        &format!("SELECT {FILE_COLS} FROM files WHERE sha256 = ?1"),
        [sha256],
        file_from_row,
    )
    .optional()
}

pub fn insert_file(
    conn: &Connection,
    name: &str,
    folder: Option<i64>,
    size: i64,
    mime: &str,
    sha256: &str,
) -> rusqlite::Result<FileEntry> {
    conn.query_row(
        &format!(
            "INSERT INTO files (name, folder_id, size, mime, sha256) VALUES (?1, ?2, ?3, ?4, ?5)
             RETURNING {FILE_COLS}"
        ),
        params![name, folder, size, mime, sha256],
        file_from_row,
    )
}

pub fn delete_file(conn: &Connection, id: i64) -> rusqlite::Result<usize> {
    conn.execute("DELETE FROM files WHERE id = ?1", [id])
}
