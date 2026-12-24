use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum SourceType {
    Local,
    Webdav,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelSource {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub source_type: SourceType,
    #[serde(default)]
    pub path: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub sub_directory: String,
    #[serde(default)]
    pub read_only: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageCacheConfig {
    #[serde(default = "default_max_cache_mb")]
    pub max_cache_size_mb: u64,
}

fn default_max_cache_mb() -> u64 {
    200
}

impl Default for ImageCacheConfig {
    fn default() -> Self {
        Self {
            max_cache_size_mb: default_max_cache_mb(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    #[serde(default)]
    pub model_sources: Vec<ModelSource>,
    #[serde(default = "default_extensions")]
    pub supported_extensions: Vec<String>,
    #[serde(default)]
    pub blocked_tags: Vec<String>,
    #[serde(default = "default_true")]
    pub show_subdirectory_models: bool,
    #[serde(default = "default_theme")]
    pub theme: String, // "system" | "light" | "dark"
    #[serde(default = "default_locale")]
    pub locale: String, // "zh-CN" | "en-US"
    #[serde(default)]
    pub image_cache: ImageCacheConfig,
    #[serde(default)]
    pub civitai_api_key: String,
    #[serde(default)]
    pub civitai_username: String,
    #[serde(default)]
    pub civitai_bookmarks: Vec<CivitaiBookmark>,
    #[serde(default)]
    pub hf_token: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CivitaiBookmark {
    pub model_id: i64,
    pub name: String,
    pub model_type: String,
    pub base_model: String,
    pub preview_url: String,
    pub creator: String,
    pub saved_at: i64,
}

fn default_extensions() -> Vec<String> {
    vec![
        ".safetensors".into(),
        ".ckpt".into(),
        ".pt".into(),
        ".pth".into(),
        ".bin".into(),
    ]
}

fn default_true() -> bool {
    true
}

fn default_theme() -> String {
    "system".into()
}

fn default_locale() -> String {
    "zh-CN".into()
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            model_sources: Vec::new(),
            supported_extensions: default_extensions(),
            blocked_tags: Vec::new(),
            show_subdirectory_models: true,
            theme: default_theme(),
            locale: default_locale(),
            image_cache: ImageCacheConfig::default(),
            civitai_api_key: String::new(),
            civitai_username: String::new(),
            civitai_bookmarks: Vec::new(),
            hf_token: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelItem {
    pub id: String,
    pub name: String,
    pub file: String,
    pub json_path: String,
    pub image: String,
    pub source_id: String,
    pub model_type: String,
    pub base_model: String,
    pub description: String,
    pub trigger_word: String,
    pub tags: Vec<String>,
    pub size: u64,
    pub last_modified: Option<i64>,
    pub from_url: Option<String>,
    pub raw_json: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelMetadataUpdate {
    pub source_id: String,
    pub file: String,
    pub json_path: String,
    pub model_type: String,
    pub base_model: String,
    pub trigger_word: String,
    pub description: String,
    pub tags: Vec<String>,
    #[serde(default)]
    pub raw_json: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ModelFilters {
    pub search: Option<String>,
    pub model_type: Option<String>,
    pub base_model: Option<String>,
    pub tag: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FilterOptions {
    pub model_types: Vec<String>,
    pub base_models: Vec<String>,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubdirectoryItem {
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheStats {
    pub metadata_entries: usize,
    pub image_cache_bytes: u64,
    pub image_cache_files: usize,
    pub max_cache_size_mb: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum CrawlState {
    Idle,
    Running,
    Paused,
    Completed,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrawlLogEntry {
    pub model_name: String,
    pub status: String, // "success" | "skipped" | "not_found" | "error"
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrawlStatus {
    pub state: CrawlState,
    pub total: usize,
    pub processed: usize,
    pub succeeded: usize,
    pub skipped: usize,
    pub failed: usize,
    pub current_file: String,
    pub logs: Vec<CrawlLogEntry>,
}

impl Default for CrawlStatus {
    fn default() -> Self {
        Self {
            state: CrawlState::Idle,
            total: 0,
            processed: 0,
            succeeded: 0,
            skipped: 0,
            failed: 0,
            current_file: String::new(),
            logs: Vec::new(),
        }
    }
}
