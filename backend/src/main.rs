mod db;
mod error;
mod routes;

use std::{
    path::PathBuf,
    sync::{Arc, Mutex},
};

use axum::{
    Router,
    extract::DefaultBodyLimit,
    routing::{delete, get, post},
};
use tower_http::services::{ServeDir, ServeFile};

use routes::AppState;

/// Maximum size of a single upload request.
const MAX_UPLOAD_BYTES: usize = 2 * 1024 * 1024 * 1024; // 2 GiB

fn env_or(key: &str, default: &str) -> String {
    std::env::var(key).unwrap_or_else(|_| default.to_string())
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let data_dir = PathBuf::from(env_or("DATA_DIR", "data"));
    let static_dir = PathBuf::from(env_or("STATIC_DIR", "../frontend/dist"));
    let addr = env_or("BIND_ADDR", "127.0.0.1:8080");

    std::fs::create_dir_all(&data_dir)?;
    let state = AppState {
        db: Arc::new(Mutex::new(db::open(&data_dir.join("app.db"))?)),
        data_dir: data_dir.clone(),
    };
    std::fs::create_dir_all(state.files_dir())?;
    // Leftovers from interrupted uploads.
    let _ = std::fs::remove_dir_all(state.tmp_dir());
    std::fs::create_dir_all(state.tmp_dir())?;

    let api = Router::new()
        .route("/api/contents", get(routes::contents))
        .route("/api/folders", post(routes::create_folder))
        .route("/api/folders/{id}", delete(routes::delete_folder))
        .route("/api/files", post(routes::upload))
        .route("/api/files/{id}", delete(routes::delete_file))
        .route("/api/files/{id}/content", get(routes::file_content))
        .layer(DefaultBodyLimit::max(MAX_UPLOAD_BYTES))
        .with_state(state);

    // Serve the built React app (if present) for everything that isn't /api.
    let app = api.fallback_service(
        ServeDir::new(&static_dir).fallback(ServeFile::new(static_dir.join("index.html"))),
    );

    let listener = tokio::net::TcpListener::bind(&addr).await?;
    println!("File server listening on http://{addr}");
    println!("  data dir:   {}", std::fs::canonicalize(&data_dir)?.display());
    println!("  static dir: {}", static_dir.display());
    axum::serve(listener, app).await?;
    Ok(())
}
