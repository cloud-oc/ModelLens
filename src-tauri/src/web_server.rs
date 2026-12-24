use crate::cache::CacheManager;
use crate::civitai_browser::{
    self, CivitaiSearchParams, DownloadManager,
};
use crate::config::ConfigManager;
use crate::huggingface;
use crate::local_source;
use crate::models::{
    AppConfig, FilterOptions, ModelFilters, ModelItem, ModelMetadataUpdate, ModelSource,
    SourceType,
};
use crate::webdav_source;
use crate::{AppState, CrawlController};
use axum::{
    extract::{Path, Query, State},
    http::{header, StatusCode},
    response::{IntoResponse, Json, Response},
    routing::{get, post},
    Router,
};
use serde::Deserialize;
use std::collections::BTreeSet;
use std::sync::{Arc, Mutex};
use tower_http::services::ServeDir;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ListModelsRequest {
    source_id: String,
    directory: Option<String>,
    filters: Option<ModelFilters>,
}

fn error(status: StatusCode, message: impl Into<String>) -> (StatusCode, String) {
    (status, message.into())
}

fn find_source(state: &AppState, source_id: &str) -> Result<ModelSource, (StatusCode, String)> {
    let cfg = state
        .config
        .lock()
        .map_err(|_| error(StatusCode::INTERNAL_SERVER_ERROR, "Config lock poisoned"))?;
    cfg.model_sources
        .iter()
        .find(|source| source.id == source_id)
        .cloned()
        .ok_or_else(|| error(StatusCode::NOT_FOUND, "Source not found"))
}

async fn get_config(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    match state.config.lock() {
        Ok(config) => Json(config.clone()).into_response(),
        Err(_) => error(StatusCode::INTERNAL_SERVER_ERROR, "Config lock poisoned").into_response(),
    }
}

async fn save_config(State(state): State<Arc<AppState>>, Json(config): Json<AppConfig>) -> impl IntoResponse {
    if let Err(message) = state.config_manager.save(&config) {
        return error(StatusCode::INTERNAL_SERVER_ERROR, message).into_response();
    }
    match state.config.lock() {
        Ok(mut current) => {
            *current = config;
            (StatusCode::OK).into_response()
        }
        Err(_) => error(StatusCode::INTERNAL_SERVER_ERROR, "Config lock poisoned").into_response(),
    }
}

async fn test_source(Json(source): Json<ModelSource>) -> impl IntoResponse {
    let result = match source.source_type {
        SourceType::Local => {
            let path = std::path::Path::new(&source.path);
            if path.exists() && path.is_dir() {
                Ok("Directory exists and is accessible".to_string())
            } else {
                Err("Directory does not exist or is not accessible".to_string())
            }
        }
        SourceType::Webdav => webdav_source::test_webdav_connection(&source).await,
    };
    match result {
        Ok(value) => (StatusCode::OK, value).into_response(),
        Err(value) => error(StatusCode::BAD_REQUEST, value).into_response(),
    }
}

async fn list_subdirectories(
    State(state): State<Arc<AppState>>,
    Path(source_id): Path<String>,
) -> impl IntoResponse {
    let source = match find_source(&state, &source_id) {
        Ok(source) => source,
        Err(err) => return err.into_response(),
    };
    let result = match source.source_type {
        SourceType::Local => local_source::list_local_subdirectories(&source),
        SourceType::Webdav => webdav_source::list_webdav_subdirectories(&source).await,
    };
    match result {
        Ok(items) => Json(items).into_response(),
        Err(message) => error(StatusCode::BAD_REQUEST, message).into_response(),
    }
}

async fn list_models(
    State(state): State<Arc<AppState>>,
    Json(request): Json<ListModelsRequest>,
) -> impl IntoResponse {
    let source = match find_source(&state, &request.source_id) {
        Ok(source) => source,
        Err(err) => return err.into_response(),
    };
    let (extensions, show_subdirs, blocked_tags) = match state.config.lock() {
        Ok(config) => (
            config.supported_extensions.clone(),
            config.show_subdirectory_models,
            config
                .blocked_tags
                .iter()
                .map(|tag| tag.to_lowercase())
                .collect::<Vec<_>>(),
        ),
        Err(_) => {
            return error(StatusCode::INTERNAL_SERVER_ERROR, "Config lock poisoned")
                .into_response()
        }
    };

    let models = match source.source_type {
        SourceType::Local => local_source::scan_local_models(
            &source,
            request.directory.as_deref(),
            &extensions,
            show_subdirs,
        ),
        SourceType::Webdav => {
            webdav_source::scan_webdav_models(
                &source,
                request.directory.as_deref(),
                &extensions,
                &state.cache,
            )
            .await
        }
    };

    let mut models = match models {
        Ok(models) => models,
        Err(message) => return error(StatusCode::BAD_REQUEST, message).into_response(),
    };

    if !blocked_tags.is_empty() {
        models.retain(|model| {
            !model
                .tags
                .iter()
                .any(|tag| blocked_tags.contains(&tag.to_lowercase()))
        });
    }
    if let Some(filters) = request.filters {
        if let Some(search) = filters.search.filter(|value| !value.trim().is_empty()) {
            let query = search.trim().to_lowercase();
            models.retain(|model| {
                model.name.to_lowercase().contains(&query)
                    || model.trigger_word.to_lowercase().contains(&query)
                    || model.description.to_lowercase().contains(&query)
                    || model.base_model.to_lowercase().contains(&query)
                    || model.tags.iter().any(|tag| tag.to_lowercase().contains(&query))
            });
        }
        if let Some(model_type) = filters.model_type.filter(|value| !value.is_empty()) {
            let value = model_type.to_lowercase();
            models.retain(|model| model.model_type.to_lowercase() == value);
        }
        if let Some(base_model) = filters.base_model.filter(|value| !value.is_empty()) {
            let value = base_model.to_lowercase();
            models.retain(|model| model.base_model.to_lowercase() == value);
        }
        if let Some(tag) = filters.tag.filter(|value| !value.is_empty()) {
            let value = tag.to_lowercase();
            models.retain(|model| model.tags.iter().any(|item| item.to_lowercase() == value));
        }
    }
    Json(models).into_response()
}

async fn extract_filter_options(Json(models): Json<Vec<ModelItem>>) -> Json<FilterOptions> {
    let mut model_types = BTreeSet::new();
    let mut base_models = BTreeSet::new();
    let mut tags = BTreeSet::new();
    for model in models {
        if !model.model_type.is_empty() {
            model_types.insert(model.model_type);
        }
        if !model.base_model.is_empty() {
            base_models.insert(model.base_model);
        }
        for tag in model.tags {
            if !tag.is_empty() {
                tags.insert(tag);
            }
        }
    }
    Json(FilterOptions {
        model_types: model_types.into_iter().collect(),
        base_models: base_models.into_iter().collect(),
        tags: tags.into_iter().collect(),
    })
}

#[derive(Deserialize)]
struct ImageQuery {
    path: String,
}

async fn get_model_image(
    State(state): State<Arc<AppState>>,
    Path(source_id): Path<String>,
    Query(query): Query<ImageQuery>,
) -> Response {
    let source = match find_source(&state, &source_id) {
        Ok(source) => source,
        Err(err) => return err.into_response(),
    };
    if query.path.is_empty() {
        return (StatusCode::NO_CONTENT).into_response();
    }

    match source.source_type {
        SourceType::Local => match std::fs::read(&query.path) {
            Ok(bytes) => image_response(&query.path, bytes),
            Err(message) => error(StatusCode::NOT_FOUND, message.to_string()).into_response(),
        },
        SourceType::Webdav => match webdav_source::fetch_webdav_bytes(&source, &query.path).await {
            Ok(bytes) => image_response(&query.path, bytes),
            Err(message) => error(StatusCode::BAD_REQUEST, message).into_response(),
        },
    }
}

async fn get_local_image(Query(query): Query<ImageQuery>) -> Response {
    if query.path.is_empty() {
        return (StatusCode::NO_CONTENT).into_response();
    }
    match std::fs::read(&query.path) {
        Ok(bytes) => image_response(&query.path, bytes),
        Err(message) => error(StatusCode::NOT_FOUND, message.to_string()).into_response(),
    }
}

fn image_response(path: &str, bytes: Vec<u8>) -> Response {
    let lower = path.to_lowercase();
    let content_type = if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".gif") {
        "image/gif"
    } else {
        "image/jpeg"
    };
    ([(header::CONTENT_TYPE, content_type)], bytes).into_response()
}

async fn save_metadata(
    State(state): State<Arc<AppState>>,
    Json(update): Json<ModelMetadataUpdate>,
) -> impl IntoResponse {
    let source = match find_source(&state, &update.source_id) {
        Ok(source) => source,
        Err(err) => return err.into_response(),
    };
    let result = match source.source_type {
        SourceType::Local => local_source::save_local_model_metadata(&source, &update),
        SourceType::Webdav => webdav_source::save_webdav_model_metadata(&source, &update, &state.cache).await,
    };
    match result {
        Ok(path) => (StatusCode::OK, Json(path)).into_response(),
        Err(message) => error(StatusCode::BAD_REQUEST, message).into_response(),
    }
}

async fn civitai_search(
    State(state): State<Arc<AppState>>,
    Json(params): Json<CivitaiSearchParams>,
) -> impl IntoResponse {
    let api_key = state
        .config
        .lock()
        .map(|config| config.civitai_api_key.clone())
        .unwrap_or_default();
    match civitai_browser::search_civitai_models(params, &api_key).await {
        Ok(response) => Json(response).into_response(),
        Err(message) => error(StatusCode::BAD_GATEWAY, message).into_response(),
    }
}

async fn civitai_detail(
    State(state): State<Arc<AppState>>,
    Path(model_id): Path<i64>,
) -> impl IntoResponse {
    let api_key = state
        .config
        .lock()
        .map(|config| config.civitai_api_key.clone())
        .unwrap_or_default();
    match civitai_browser::get_civitai_model_detail(model_id, &api_key).await {
        Ok(response) => Json(response).into_response(),
        Err(message) => error(StatusCode::BAD_GATEWAY, message).into_response(),
    }
}

async fn hf_search(
    State(state): State<Arc<AppState>>,
    Json(params): Json<huggingface::HfSearchParams>,
) -> impl IntoResponse {
    let token = state
        .config
        .lock()
        .map(|config| config.hf_token.clone())
        .unwrap_or_default();
    match huggingface::search_hf_models(params, &token).await {
        Ok(response) => Json(response).into_response(),
        Err(message) => error(StatusCode::BAD_GATEWAY, message).into_response(),
    }
}

async fn hf_detail(
    State(state): State<Arc<AppState>>,
    Query(query): Query<std::collections::HashMap<String, String>>,
) -> impl IntoResponse {
    let Some(repo_id) = query.get("repoId") else {
        return error(StatusCode::BAD_REQUEST, "repoId is required").into_response();
    };
    let token = state
        .config
        .lock()
        .map(|config| config.hf_token.clone())
        .unwrap_or_default();
    match huggingface::get_hf_model_detail(repo_id, &token).await {
        Ok(response) => Json(response).into_response(),
        Err(message) => error(StatusCode::BAD_GATEWAY, message).into_response(),
    }
}

pub fn run_web() {
    tauri::async_runtime::block_on(async {
        let data_dir = std::env::var("MODEL_LENS_DATA_DIR")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|_| std::env::current_dir().unwrap_or_default().join(".model-lens"));
        let config_manager = ConfigManager::new(&data_dir);
        let initial_config = config_manager.load();
        let cache = CacheManager::new(&data_dir).expect("Failed to initialize cache");
        let state = Arc::new(AppState {
            config_manager,
            config: Mutex::new(initial_config),
            cache,
            crawler: Arc::new(CrawlController::new()),
            downloads: Arc::new(DownloadManager::new()),
        });

        let dist_dir = std::env::var("MODEL_LENS_DIST_DIR")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|_| std::env::current_dir().unwrap_or_default().join("dist"));

        let api = Router::new()
            .route("/config", get(get_config).put(save_config))
            .route("/test-source", post(test_source))
            .route("/subdirectories/{source_id}", get(list_subdirectories))
            .route("/models", post(list_models))
            .route("/filter-options", post(extract_filter_options))
            .route("/images/{source_id}", get(get_model_image))
            .route("/local-image", get(get_local_image))
            .route("/metadata", post(save_metadata))
            .route("/civitai/search", post(civitai_search))
            .route("/civitai/detail/{model_id}", get(civitai_detail))
            .route("/hf/search", post(hf_search))
            .route("/hf/detail", get(hf_detail))
            .with_state(state);

        let app = Router::new()
            .nest("/api", api)
            .fallback_service(ServeDir::new(dist_dir));

        let host = std::env::var("MODEL_LENS_HOST").unwrap_or_else(|_| "0.0.0.0".to_string());
        let port = std::env::var("MODEL_LENS_PORT").unwrap_or_else(|_| "1420".to_string());
        let address = format!("{host}:{port}");
        let listener = tokio::net::TcpListener::bind(&address)
            .await
            .expect("Failed to bind ModelLens web server");
        println!("ModelLens Web is running at http://{address}");
        axum::serve(listener, app)
            .await
            .expect("ModelLens web server stopped unexpectedly");
    });
}
