mod cache;
mod civitai;
mod civitai_browser;
mod config;
mod huggingface;
mod local_source;
mod models;
mod safetensors;
mod tools;
mod webdav_source;
mod web_server;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use cache::CacheManager;
use civitai::CrawlController;
use civitai_browser::{
    CivitaiModelSummary, CivitaiSearchParams, CivitaiSearchResponse, DownloadManager,
    DownloadRequest, DownloadTask,
};
use config::ConfigManager;
use models::{
    AppConfig, CacheStats, CrawlStatus, FilterOptions, ModelFilters, ModelItem,
    ModelMetadataUpdate, ModelSource, SourceType, SubdirectoryItem,
};
use serde_json::Value;
use std::collections::BTreeSet;
use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager, State};

pub struct AppState {
    pub config_manager: ConfigManager,
    pub config: Mutex<AppConfig>,
    pub cache: CacheManager,
    pub crawler: Arc<CrawlController>,
    pub downloads: Arc<DownloadManager>,
}

fn find_source(state: &State<AppState>, source_id: &str) -> Result<ModelSource, String> {
    let cfg = state.config.lock().map_err(|_| "Config lock poisoned")?;
    cfg.model_sources
        .iter()
        .find(|s| s.id == source_id)
        .cloned()
        .ok_or_else(|| format!("Source not found: {}", source_id))
}

fn mime_for_path(path: &str) -> &'static str {
    let lower = path.to_lowercase();
    if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".gif") {
        "image/gif"
    } else {
        "image/jpeg"
    }
}

#[tauri::command]
fn get_config(state: State<AppState>) -> Result<AppConfig, String> {
    let cfg = state.config.lock().map_err(|_| "Config lock poisoned")?;
    Ok(cfg.clone())
}

#[tauri::command]
fn save_config(state: State<AppState>, new_config: AppConfig) -> Result<(), String> {
    state.config_manager.save(&new_config)?;
    let mut cfg = state.config.lock().map_err(|_| "Config lock poisoned")?;
    *cfg = new_config;
    Ok(())
}

#[tauri::command]
async fn test_source_connection(source: ModelSource) -> Result<String, String> {
    match source.source_type {
        SourceType::Local => {
            let p = Path::new(&source.path);
            if p.exists() && p.is_dir() {
                Ok("Directory exists and is accessible".into())
            } else {
                Err("Directory does not exist or is not accessible".into())
            }
        }
        SourceType::Webdav => webdav_source::test_webdav_connection(&source).await,
    }
}

#[tauri::command]
async fn list_subdirectories(
    state: State<'_, AppState>,
    source_id: String,
) -> Result<Vec<SubdirectoryItem>, String> {
    let source = find_source(&state, &source_id)?;
    match source.source_type {
        SourceType::Local => {
            tokio::task::spawn_blocking(move || local_source::list_local_subdirectories(&source))
                .await
                .map_err(|e| e.to_string())?
        }
        SourceType::Webdav => webdav_source::list_webdav_subdirectories(&source).await,
    }
}

#[tauri::command]
async fn list_models(
    state: State<'_, AppState>,
    source_id: String,
    directory: Option<String>,
    filters: Option<ModelFilters>,
) -> Result<Vec<ModelItem>, String> {
    let source = find_source(&state, &source_id)?;
    let (extensions, show_subdirs, blocked_tags) = {
        let cfg = state.config.lock().map_err(|_| "Config lock poisoned")?;
        (
            cfg.supported_extensions.clone(),
            cfg.show_subdirectory_models,
            cfg.blocked_tags
                .iter()
                .map(|t| t.to_lowercase())
                .collect::<Vec<_>>(),
        )
    };

    let mut models = match source.source_type {
        SourceType::Local => {
            let dir_clone = directory.clone();
            tokio::task::spawn_blocking(move || {
                local_source::scan_local_models(
                    &source,
                    dir_clone.as_deref(),
                    &extensions,
                    show_subdirs,
                )
            })
            .await
            .map_err(|e| e.to_string())??
        }
        SourceType::Webdav => {
            webdav_source::scan_webdav_models(
                &source,
                directory.as_deref(),
                &extensions,
                &state.cache,
            )
            .await?
        }
    };

    // Apply blocked tags
    if !blocked_tags.is_empty() {
        models.retain(|m| {
            !m.tags
                .iter()
                .any(|t| blocked_tags.contains(&t.to_lowercase()))
        });
    }

    // Apply user filters
    if let Some(f) = filters {
        if let Some(search) = f.search.filter(|s| !s.trim().is_empty()) {
            let q = search.trim().to_lowercase();
            models.retain(|m| {
                m.name.to_lowercase().contains(&q)
                    || m.trigger_word.to_lowercase().contains(&q)
                    || m.description.to_lowercase().contains(&q)
                    || m.base_model.to_lowercase().contains(&q)
                    || m.tags.iter().any(|t| t.to_lowercase().contains(&q))
            });
        }
        if let Some(mt) = f.model_type.filter(|s| !s.is_empty()) {
            let mt_lower = mt.to_lowercase();
            models.retain(|m| m.model_type.to_lowercase() == mt_lower);
        }
        if let Some(bm) = f.base_model.filter(|s| !s.is_empty()) {
            let bm_lower = bm.to_lowercase();
            models.retain(|m| m.base_model.to_lowercase() == bm_lower);
        }
        if let Some(tag) = f.tag.filter(|s| !s.is_empty()) {
            let tag_lower = tag.to_lowercase();
            models.retain(|m| m.tags.iter().any(|t| t.to_lowercase() == tag_lower));
        }
    }

    Ok(models)
}

#[tauri::command]
fn extract_filter_options(models: Vec<ModelItem>) -> FilterOptions {
    let mut model_types = BTreeSet::new();
    let mut base_models = BTreeSet::new();
    let mut tags = BTreeSet::new();

    for m in models {
        if !m.model_type.is_empty() {
            model_types.insert(m.model_type);
        }
        if !m.base_model.is_empty() {
            base_models.insert(m.base_model);
        }
        for t in m.tags {
            if !t.is_empty() {
                tags.insert(t);
            }
        }
    }

    FilterOptions {
        model_types: model_types.into_iter().collect(),
        base_models: base_models.into_iter().collect(),
        tags: tags.into_iter().collect(),
    }
}

#[tauri::command]
async fn get_model_image(
    state: State<'_, AppState>,
    source_id: String,
    image_path: String,
) -> Result<String, String> {
    if image_path.is_empty() {
        return Ok(String::new());
    }
    let source = find_source(&state, &source_id)?;
    let mime = mime_for_path(&image_path);

    match source.source_type {
        SourceType::Local => {
            let path_clone = image_path.clone();
            let bytes = tokio::task::spawn_blocking(move || fs::read(&path_clone))
                .await
                .map_err(|e| e.to_string())?
                .map_err(|e| format!("Failed to read local image: {}", e))?;
            Ok(format!("data:{};base64,{}", mime, BASE64.encode(bytes)))
        }
        SourceType::Webdav => {
            if let Some(cached) = state.cache.get_cached_image(&source_id, &image_path) {
                return Ok(format!("data:{};base64,{}", mime, BASE64.encode(cached)));
            }
            let bytes = webdav_source::fetch_webdav_bytes(&source, &image_path).await?;
            state.cache.set_cached_image(&source_id, &image_path, &bytes);
            Ok(format!("data:{};base64,{}", mime, BASE64.encode(bytes)))
        }
    }
}

#[tauri::command]
async fn save_model_metadata(
    state: State<'_, AppState>,
    update: ModelMetadataUpdate,
) -> Result<String, String> {
    let source = find_source(&state, &update.source_id)?;
    match source.source_type {
        SourceType::Local => {
            let res = local_source::save_local_model_metadata(&source, &update)?;
            state.cache.invalidate_json(&update.source_id, &res);
            Ok(res)
        }
        SourceType::Webdav => {
            webdav_source::save_webdav_model_metadata(&source, &update, &state.cache).await
        }
    }
}

#[tauri::command]
async fn sync_model_civitai(
    state: State<'_, AppState>,
    source_id: String,
    model_file: String,
) -> Result<Value, String> {
    let source = find_source(&state, &source_id)?;
    if source.read_only {
        return Err("Source is read-only".into());
    }
    if source.source_type != SourceType::Local {
        return Err("Civitai sync is currently supported for local sources only".into());
    }
    civitai::sync_single_model_from_civitai(&model_file).await
}

#[tauri::command]
async fn start_batch_crawl(
    app: AppHandle,
    state: State<'_, AppState>,
    source_id: String,
    directory: Option<String>,
) -> Result<(), String> {
    let source = find_source(&state, &source_id)?;
    if source.read_only {
        return Err("Source is read-only".into());
    }
    if source.source_type != SourceType::Local {
        return Err("Batch Civitai crawl is supported for local sources only".into());
    }

    let (extensions, show_subdirs) = {
        let cfg = state.config.lock().map_err(|_| "Config lock poisoned")?;
        (cfg.supported_extensions.clone(), cfg.show_subdirectory_models)
    };

    let models = tokio::task::spawn_blocking(move || {
        local_source::scan_local_models(&source, directory.as_deref(), &extensions, show_subdirs)
    })
    .await
    .map_err(|e| e.to_string())??;

    let files: Vec<(String, String)> = models.into_iter().map(|m| (m.name, m.file)).collect();
    civitai::spawn_batch_crawl(app, Arc::clone(&state.crawler), files);
    Ok(())
}

#[tauri::command]
fn pause_crawl(state: State<AppState>) {
    state.crawler.pause();
}

#[tauri::command]
fn resume_crawl(state: State<AppState>) {
    state.crawler.resume();
}

#[tauri::command]
fn cancel_crawl(state: State<AppState>) {
    state.crawler.cancel();
}

#[tauri::command]
fn get_crawl_status(state: State<AppState>) -> CrawlStatus {
    state.crawler.get_status()
}

#[tauri::command]
fn get_cache_stats(state: State<AppState>) -> Result<CacheStats, String> {
    let max_mb = state
        .config
        .lock()
        .map(|c| c.image_cache.max_cache_size_mb)
        .unwrap_or(200);
    Ok(state.cache.get_stats(max_mb))
}

#[tauri::command]
fn clear_image_cache(state: State<AppState>) -> Result<(), String> {
    state.cache.clear_image_cache()
}

#[tauri::command]
fn clear_metadata_cache(state: State<AppState>) -> Result<(), String> {
    state.cache.clear_metadata_cache()
}

#[tauri::command]
async fn auto_scan_local_models(
    state: State<'_, AppState>,
) -> Result<Vec<local_source::DiscoveredModelDir>, String> {
    let extensions = state
        .config
        .lock()
        .map(|c| c.supported_extensions.clone())
        .unwrap_or_default();
    tokio::task::spawn_blocking(move || local_source::auto_scan_local_models(&extensions))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn inspect_safetensors_header(
    file_path: String,
) -> Result<safetensors::SafetensorsInfo, String> {
    tokio::task::spawn_blocking(move || safetensors::read_safetensors_header(Path::new(&file_path)))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn analyze_storage_insights(
    state: State<'_, AppState>,
) -> Result<tools::StorageInsights, String> {
    let (sources, extensions) = {
        let cfg = state.config.lock().map_err(|_| "Config lock poisoned")?;
        (cfg.model_sources.clone(), cfg.supported_extensions.clone())
    };
    tokio::task::spawn_blocking(move || {
        tools::analyze_storage_and_duplicates(&sources, &extensions)
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn generate_comfyui_yaml(state: State<'_, AppState>) -> Result<String, String> {
    let cfg = state.config.lock().map_err(|_| "Config lock poisoned")?;
    Ok(tools::generate_comfyui_yaml(&cfg.model_sources))
}

#[tauri::command]
async fn check_civitai_update(
    state: State<'_, AppState>,
    model_id: i64,
    current_version_id: i64,
) -> Result<tools::CivitaiUpdateInfo, String> {
    let api_key = state
        .config
        .lock()
        .map(|c| c.civitai_api_key.clone())
        .unwrap_or_default();
    tools::check_civitai_model_update(model_id, current_version_id, &api_key).await
}

#[tauri::command]
fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[tauri::command]
async fn civitai_search_models(
    state: State<'_, AppState>,
    params: CivitaiSearchParams,
) -> Result<CivitaiSearchResponse, String> {
    let api_key = state
        .config
        .lock()
        .map(|c| c.civitai_api_key.clone())
        .unwrap_or_default();
    civitai_browser::search_civitai_models(params, &api_key).await
}

#[tauri::command]
async fn civitai_get_model_detail(
    state: State<'_, AppState>,
    model_id: i64,
) -> Result<CivitaiModelSummary, String> {
    let api_key = state
        .config
        .lock()
        .map(|c| c.civitai_api_key.clone())
        .unwrap_or_default();
    civitai_browser::get_civitai_model_detail(model_id, &api_key).await
}

#[tauri::command]
async fn civitai_verify_key(api_key: String) -> Result<bool, String> {
    civitai_browser::verify_civitai_api_key(&api_key).await
}

#[tauri::command]
fn civitai_download_model(
    app: AppHandle,
    state: State<'_, AppState>,
    request: DownloadRequest,
) -> Result<String, String> {
    let api_key = state
        .config
        .lock()
        .map(|c| c.civitai_api_key.clone())
        .unwrap_or_default();
    let task_id = civitai_browser::spawn_model_download(
        app,
        Arc::clone(&state.downloads),
        request,
        api_key,
    );
    Ok(task_id)
}

#[tauri::command]
fn civitai_list_downloads(state: State<'_, AppState>) -> Vec<DownloadTask> {
    state.downloads.list_tasks()
}

#[tauri::command]
fn civitai_cancel_download(state: State<'_, AppState>, task_id: String) {
    state.downloads.cancel_task(&task_id);
}

#[tauri::command]
fn civitai_clear_downloads(state: State<'_, AppState>) {
    state.downloads.clear_finished();
}

#[tauri::command]
async fn hf_search_models(
    state: State<'_, AppState>,
    params: huggingface::HfSearchParams,
) -> Result<Vec<huggingface::HfModelSummary>, String> {
    let token = state
        .config
        .lock()
        .map(|c| c.hf_token.clone())
        .unwrap_or_default();
    huggingface::search_hf_models(params, &token).await
}

#[tauri::command]
async fn hf_get_model_detail(
    state: State<'_, AppState>,
    repo_id: String,
) -> Result<huggingface::HfModelDetail, String> {
    let token = state
        .config
        .lock()
        .map(|c| c.hf_token.clone())
        .unwrap_or_default();
    huggingface::get_hf_model_detail(&repo_id, &token).await
}

#[tauri::command]
fn hf_download_file(
    app: AppHandle,
    state: State<'_, AppState>,
    repo_id: String,
    file_path: String,
    download_url: String,
    target_dir: String,
    tags: Vec<String>,
) -> Result<String, String> {
    let token = state
        .config
        .lock()
        .map(|c| c.hf_token.clone())
        .unwrap_or_default();
    Ok(huggingface::download_hf_file(
        app,
        Arc::clone(&state.downloads),
        repo_id,
        file_path,
        download_url,
        target_dir,
        tags,
        token,
    ))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    env_logger::init();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("Failed to resolve app data dir");

            let config_manager = ConfigManager::new(&app_data_dir);
            let initial_config = config_manager.load();
            let cache = CacheManager::new(&app_data_dir).expect("Failed to initialize cache");
            let crawler = Arc::new(CrawlController::new());
            let downloads = Arc::new(DownloadManager::new());

            app.manage(AppState {
                config_manager,
                config: Mutex::new(initial_config),
                cache,
                crawler,
                downloads,
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_config,
            save_config,
            test_source_connection,
            list_subdirectories,
            list_models,
            extract_filter_options,
            get_model_image,
            save_model_metadata,
            sync_model_civitai,
            start_batch_crawl,
            pause_crawl,
            resume_crawl,
            cancel_crawl,
            get_crawl_status,
            get_cache_stats,
            clear_image_cache,
            clear_metadata_cache,
            get_app_version,
            civitai_search_models,
            civitai_get_model_detail,
            civitai_verify_key,
            civitai_download_model,
            civitai_list_downloads,
            civitai_cancel_download,
            civitai_clear_downloads,
            hf_search_models,
            hf_get_model_detail,
            hf_download_file,
            auto_scan_local_models,
            inspect_safetensors_header,
            analyze_storage_insights,
            generate_comfyui_yaml,
            check_civitai_update,
        ])
        .run(tauri::generate_context!())
        .expect("error while running ModelLens");
}

pub fn run_web() {
    web_server::run_web();
}
