use crate::models::CacheStats;
use rusqlite::{params, Connection};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub struct CacheManager {
    db: Mutex<Connection>,
    image_cache_dir: PathBuf,
}

impl CacheManager {
    pub fn new(app_data_dir: &Path) -> Result<Self, String> {
        let cache_dir = app_data_dir.join("cache");
        let image_cache_dir = cache_dir.join("images");
        fs::create_dir_all(&image_cache_dir)
            .map_err(|e| format!("Failed to create cache dirs: {}", e))?;

        let db_path = cache_dir.join("model_cache.sqlite");
        let conn = Connection::open(&db_path)
            .map_err(|e| format!("Failed to open SQLite cache: {}", e))?;

        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS model_json_cache (
                cache_key TEXT PRIMARY KEY,
                source_id TEXT NOT NULL,
                json_content TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );",
        )
        .map_err(|e| format!("Failed to initialize cache schema: {}", e))?;

        Ok(Self {
            db: Mutex::new(conn),
            image_cache_dir,
        })
    }

    pub fn get_cached_json(&self, source_id: &str, json_path: &str) -> Option<String> {
        let key = format!("{}:{}", source_id, json_path);
        let conn = self.db.lock().ok()?;
        conn.query_row(
            "SELECT json_content FROM model_json_cache WHERE cache_key = ?1",
            params![key],
            |row| row.get(0),
        )
        .ok()
    }

    pub fn set_cached_json(&self, source_id: &str, json_path: &str, json_content: &str) {
        let key = format!("{}:{}", source_id, json_path);
        let now = chrono::Utc::now().timestamp();
        if let Ok(conn) = self.db.lock() {
            let _ = conn.execute(
                "INSERT OR REPLACE INTO model_json_cache (cache_key, source_id, json_content, updated_at)
                 VALUES (?1, ?2, ?3, ?4)",
                params![key, source_id, json_content, now],
            );
        }
    }

    pub fn invalidate_json(&self, source_id: &str, json_path: &str) {
        let key = format!("{}:{}", source_id, json_path);
        if let Ok(conn) = self.db.lock() {
            let _ = conn.execute(
                "DELETE FROM model_json_cache WHERE cache_key = ?1",
                params![key],
            );
        }
    }

    pub fn clear_metadata_cache(&self) -> Result<(), String> {
        let conn = self.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
        conn.execute("DELETE FROM model_json_cache", [])
            .map_err(|e| format!("Failed to clear metadata cache: {}", e))?;
        Ok(())
    }

    fn image_cache_path(&self, source_id: &str, image_path: &str) -> PathBuf {
        let mut hasher = Sha256::new();
        hasher.update(source_id.as_bytes());
        hasher.update(b":");
        hasher.update(image_path.as_bytes());
        let hash = hex::encode(hasher.finalize());
        let ext = Path::new(image_path)
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("bin");
        self.image_cache_dir.join(format!("{}.{}", hash, ext))
    }

    pub fn get_cached_image(&self, source_id: &str, image_path: &str) -> Option<Vec<u8>> {
        let path = self.image_cache_path(source_id, image_path);
        if path.exists() {
            fs::read(path).ok()
        } else {
            None
        }
    }

    pub fn set_cached_image(&self, source_id: &str, image_path: &str, bytes: &[u8]) {
        let path = self.image_cache_path(source_id, image_path);
        let _ = fs::write(path, bytes);
    }

    pub fn clear_image_cache(&self) -> Result<(), String> {
        if self.image_cache_dir.exists() {
            for entry in fs::read_dir(&self.image_cache_dir)
                .map_err(|e| format!("Failed to read image cache dir: {}", e))?
            {
                if let Ok(entry) = entry {
                    let _ = fs::remove_file(entry.path());
                }
            }
        }
        Ok(())
    }

    pub fn get_stats(&self, max_cache_size_mb: u64) -> CacheStats {
        let metadata_entries = self
            .db
            .lock()
            .ok()
            .and_then(|conn| {
                conn.query_row("SELECT COUNT(*) FROM model_json_cache", [], |row| {
                    row.get::<_, usize>(0)
                })
                .ok()
            })
            .unwrap_or(0);

        let mut image_cache_bytes = 0u64;
        let mut image_cache_files = 0usize;
        if let Ok(entries) = fs::read_dir(&self.image_cache_dir) {
            for entry in entries.flatten() {
                if let Ok(meta) = entry.metadata() {
                    if meta.is_file() {
                        image_cache_bytes += meta.len();
                        image_cache_files += 1;
                    }
                }
            }
        }

        CacheStats {
            metadata_entries,
            image_cache_bytes,
            image_cache_files,
            max_cache_size_mb,
        }
    }
}
