use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CivitaiSearchParams {
    pub query: Option<String>,
    pub model_type: Option<String>,
    pub sort: Option<String>,
    pub period: Option<String>,
    pub base_model: Option<String>,
    pub nsfw: Option<bool>,
    pub favorites: Option<bool>,
    pub limit: Option<u32>,
    pub cursor: Option<String>,
    pub page: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CivitaiFileSummary {
    pub id: i64,
    pub name: String,
    pub size_kb: f64,
    pub download_url: String,
    pub sha256: String,
    pub primary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CivitaiVersionSummary {
    pub id: i64,
    pub name: String,
    pub base_model: String,
    pub trained_words: Vec<String>,
    pub description: String,
    pub download_url: String,
    pub images: Vec<String>,
    pub files: Vec<CivitaiFileSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CivitaiModelSummary {
    pub id: i64,
    pub name: String,
    pub model_type: String,
    pub description: String,
    pub creator: String,
    pub nsfw: bool,
    pub tags: Vec<String>,
    pub download_count: i64,
    pub thumbs_up_count: i64,
    pub rating: f64,
    pub preview_url: String,
    pub base_model: String,
    pub versions: Vec<CivitaiVersionSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CivitaiSearchResponse {
    pub items: Vec<CivitaiModelSummary>,
    pub next_cursor: Option<String>,
    pub current_page: Option<u32>,
    pub total_pages: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadTask {
    pub id: String,
    pub model_id: i64,
    pub model_name: String,
    pub file_name: String,
    pub target_dir: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub speed_bytes_per_sec: u64,
    pub eta_seconds: Option<u64>,
    pub status: String, // "downloading" | "completed" | "failed" | "cancelled"
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadRequest {
    pub model_id: i64,
    pub version_id: i64,
    pub model_name: String,
    pub model_type: String,
    pub base_model: String,
    pub trigger_word: String,
    pub description: String,
    pub tags: Vec<String>,
    pub preview_url: String,
    pub file_name: String,
    pub download_url: String,
    pub target_dir: String,
}

pub struct DownloadManager {
    pub tasks: Arc<Mutex<Vec<DownloadTask>>>,
    pub cancelled: Arc<Mutex<HashMap<String, bool>>>,
}

impl DownloadManager {
    pub fn new() -> Self {
        Self {
            tasks: Arc::new(Mutex::new(Vec::new())),
            cancelled: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub fn list_tasks(&self) -> Vec<DownloadTask> {
        self.tasks.lock().map(|t| t.clone()).unwrap_or_default()
    }

    pub fn cancel_task(&self, task_id: &str) {
        if let Ok(mut map) = self.cancelled.lock() {
            map.insert(task_id.to_string(), true);
        }
    }

    pub fn clear_finished(&self) {
        if let Ok(mut list) = self.tasks.lock() {
            list.retain(|t| t.status == "downloading");
        }
    }
}

fn build_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .user_agent("ModelLens/2.0")
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {}", e))
}

fn strip_html(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut in_tag = false;
    for ch in input.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out.replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .trim()
        .to_string()
}

fn parse_model_item(v: &Value) -> Option<CivitaiModelSummary> {
    let id = v.get("id")?.as_i64()?;
    let name = v.get("name")?.as_str()?.to_string();
    let model_type = v
        .get("type")
        .and_then(|x| x.as_str())
        .unwrap_or("LORA")
        .to_string();
    let description = v
        .get("description")
        .and_then(|x| x.as_str())
        .map(strip_html)
        .unwrap_or_default();
    let creator = v
        .get("creator")
        .and_then(|c| c.get("username"))
        .and_then(|x| x.as_str())
        .unwrap_or("Unknown")
        .to_string();
    let nsfw = v.get("nsfw").and_then(|x| x.as_bool()).unwrap_or(false);
    let tags = v
        .get("tags")
        .and_then(|x| x.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|t| t.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();

    let stats = v.get("stats");
    let download_count = stats
        .and_then(|s| s.get("downloadCount"))
        .and_then(|x| x.as_i64())
        .unwrap_or(0);
    let thumbs_up_count = stats
        .and_then(|s| s.get("thumbsUpCount"))
        .and_then(|x| x.as_i64())
        .unwrap_or(0);
    let rating = stats
        .and_then(|s| s.get("rating"))
        .and_then(|x| x.as_f64())
        .unwrap_or(0.0);

    let versions: Vec<CivitaiVersionSummary> = v
        .get("modelVersions")
        .and_then(|x| x.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|ver| {
                    let vid = ver.get("id")?.as_i64()?;
                    let vname = ver
                        .get("name")
                        .and_then(|x| x.as_str())
                        .unwrap_or("v1")
                        .to_string();
                    let base_model = ver
                        .get("baseModel")
                        .and_then(|x| x.as_str())
                        .unwrap_or("")
                        .to_string();
                    let trained_words = ver
                        .get("trainedWords")
                        .and_then(|x| x.as_array())
                        .map(|w| {
                            w.iter()
                                .filter_map(|s| s.as_str().map(|ss| ss.to_string()))
                                .collect()
                        })
                        .unwrap_or_default();
                    let vdesc = ver
                        .get("description")
                        .and_then(|x| x.as_str())
                        .map(strip_html)
                        .unwrap_or_default();
                    let download_url = ver
                        .get("downloadUrl")
                        .and_then(|x| x.as_str())
                        .unwrap_or("")
                        .to_string();
                    let images = ver
                        .get("images")
                        .and_then(|x| x.as_array())
                        .map(|imgs| {
                            imgs.iter()
                                .filter(|img| {
                                    img.get("type")
                                        .and_then(|t| t.as_str())
                                        .map(|t| t == "image")
                                        .unwrap_or(true)
                                })
                                .filter_map(|img| {
                                    img.get("url").and_then(|u| u.as_str()).map(|s| s.to_string())
                                })
                                .take(6)
                                .collect()
                        })
                        .unwrap_or_default();
                    let files = ver
                        .get("files")
                        .and_then(|x| x.as_array())
                        .map(|fs| {
                            fs.iter()
                                .filter_map(|f| {
                                    Some(CivitaiFileSummary {
                                        id: f.get("id")?.as_i64()?,
                                        name: f.get("name")?.as_str()?.to_string(),
                                        size_kb: f
                                            .get("sizeKB")
                                            .and_then(|x| x.as_f64())
                                            .unwrap_or(0.0),
                                        download_url: f
                                            .get("downloadUrl")
                                            .and_then(|x| x.as_str())
                                            .unwrap_or("")
                                            .to_string(),
                                        sha256: f
                                            .get("hashes")
                                            .and_then(|h| h.get("SHA256"))
                                            .and_then(|x| x.as_str())
                                            .unwrap_or("")
                                            .to_string(),
                                        primary: f
                                            .get("primary")
                                            .and_then(|x| x.as_bool())
                                            .unwrap_or(false),
                                    })
                                })
                                .collect()
                        })
                        .unwrap_or_default();

                    Some(CivitaiVersionSummary {
                        id: vid,
                        name: vname,
                        base_model,
                        trained_words,
                        description: vdesc,
                        download_url,
                        images,
                        files,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let first_ver = versions.first();
    let preview_url = first_ver
        .and_then(|ver| ver.images.first())
        .cloned()
        .unwrap_or_default();
    let base_model = first_ver
        .map(|ver| ver.base_model.clone())
        .unwrap_or_default();

    Some(CivitaiModelSummary {
        id,
        name,
        model_type,
        description,
        creator,
        nsfw,
        tags,
        download_count,
        thumbs_up_count,
        rating,
        preview_url,
        base_model,
        versions,
    })
}

pub async fn search_civitai_models(
    params: CivitaiSearchParams,
    api_key: &str,
) -> Result<CivitaiSearchResponse, String> {
    let client = build_client()?;
    let mut query_pairs: Vec<(String, String)> = Vec::new();

    let limit = params.limit.unwrap_or(24).min(100);
    query_pairs.push(("limit".into(), limit.to_string()));

    let has_query = params
        .query
        .as_ref()
        .map(|q| !q.trim().is_empty())
        .unwrap_or(false);

    if let Some(q) = params.query.filter(|s| !s.trim().is_empty()) {
        query_pairs.push(("query".into(), q.trim().to_string()));
        if let Some(page) = params.page {
            query_pairs.push(("page".into(), page.to_string()));
        }
    } else if let Some(cursor) = params.cursor.filter(|s| !s.is_empty()) {
        query_pairs.push(("cursor".into(), cursor));
    }

    if let Some(mt) = params.model_type.filter(|s| !s.is_empty()) {
        query_pairs.push(("types".into(), mt));
    }
    if let Some(sort) = params.sort.filter(|s| !s.is_empty()) {
        query_pairs.push(("sort".into(), sort));
    }
    if let Some(period) = params.period.filter(|s| !s.is_empty()) {
        query_pairs.push(("period".into(), period));
    }
    if let Some(bm) = params.base_model.filter(|s| !s.is_empty()) {
        query_pairs.push(("baseModels".into(), bm));
    }
    if let Some(nsfw) = params.nsfw {
        query_pairs.push(("nsfw".into(), if nsfw { "true" } else { "false" }.into()));
    } else {
        query_pairs.push(("nsfw".into(), "false".into()));
    }
    if params.favorites.unwrap_or(false) {
        query_pairs.push(("favorites".into(), "true".into()));
    }

    let mut req = client
        .get("https://civitai.com/api/v1/models")
        .query(&query_pairs);

    if !api_key.trim().is_empty() {
        req = req.bearer_auth(api_key.trim());
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("CivitAI request failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("CivitAI API returned HTTP {}", resp.status()));
    }

    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("Failed to parse CivitAI response: {}", e))?;

    let items = body
        .get("items")
        .and_then(|x| x.as_array())
        .map(|arr| arr.iter().filter_map(parse_model_item).collect())
        .unwrap_or_default();

    let meta = body.get("metadata");
    let next_cursor = if !has_query {
        meta.and_then(|m| m.get("nextCursor"))
            .and_then(|x| x.as_str())
            .map(|s| s.to_string())
    } else {
        None
    };
    let current_page = meta
        .and_then(|m| m.get("currentPage"))
        .and_then(|x| x.as_u64())
        .map(|n| n as u32);
    let total_pages = meta
        .and_then(|m| m.get("totalPages"))
        .and_then(|x| x.as_u64())
        .map(|n| n as u32);

    Ok(CivitaiSearchResponse {
        items,
        next_cursor,
        current_page,
        total_pages,
    })
}

pub async fn get_civitai_model_detail(
    model_id: i64,
    api_key: &str,
) -> Result<CivitaiModelSummary, String> {
    let client = build_client()?;
    let url = format!("https://civitai.com/api/v1/models/{}", model_id);
    let mut req = client.get(&url);
    if !api_key.trim().is_empty() {
        req = req.bearer_auth(api_key.trim());
    }
    let resp = req
        .send()
        .await
        .map_err(|e| format!("CivitAI detail request failed: {}", e))?;
    if !resp.status().is_success() {
        return Err(format!("CivitAI API returned HTTP {}", resp.status()));
    }
    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("Invalid CivitAI JSON: {}", e))?;
    parse_model_item(&body).ok_or_else(|| "Failed to parse model detail".into())
}

pub async fn verify_civitai_api_key(api_key: &str) -> Result<bool, String> {
    if api_key.trim().is_empty() {
        return Err("API Key cannot be empty".into());
    }
    let client = build_client()?;
    let resp = client
        .get("https://civitai.com/api/v1/models?limit=1&favorites=true")
        .bearer_auth(api_key.trim())
        .send()
        .await
        .map_err(|e| format!("Verification failed: {}", e))?;
    if resp.status().is_success() {
        Ok(true)
    } else {
        Err(format!("Invalid API Key (HTTP {})", resp.status()))
    }
}

pub fn spawn_model_download(
    app: AppHandle,
    manager: Arc<DownloadManager>,
    req: DownloadRequest,
    api_key: String,
) -> String {
    let task_id = uuid::Uuid::new_v4().to_string();
    let initial_task = DownloadTask {
        id: task_id.clone(),
        model_id: req.model_id,
        model_name: req.model_name.clone(),
        file_name: req.file_name.clone(),
        target_dir: req.target_dir.clone(),
        downloaded_bytes: 0,
        total_bytes: 0,
        speed_bytes_per_sec: 0,
        eta_seconds: None,
        status: "downloading".into(),
        error: None,
    };

    if let Ok(mut list) = manager.tasks.lock() {
        list.insert(0, initial_task.clone());
    }
    let _ = app.emit("download-progress", manager.list_tasks());

    let id_clone = task_id.clone();
    tokio::spawn(async move {
        let result = run_download(&app, &manager, &id_clone, &req, &api_key).await;
        if let Err(err) = result {
            let is_cancelled = manager
                .cancelled
                .lock()
                .ok()
                .and_then(|m| m.get(&id_clone).copied())
                .unwrap_or(false);
            if let Ok(mut list) = manager.tasks.lock() {
                if let Some(t) = list.iter_mut().find(|x| x.id == id_clone) {
                    t.status = if is_cancelled {
                        "cancelled".into()
                    } else {
                        "failed".into()
                    };
                    t.error = if is_cancelled { None } else { Some(err) };
                }
            }
            let _ = app.emit("download-progress", manager.list_tasks());
        }
    });

    task_id
}

async fn run_download(
    app: &AppHandle,
    manager: &Arc<DownloadManager>,
    task_id: &str,
    req: &DownloadRequest,
    api_key: &str,
) -> Result<(), String> {
    let target_dir = PathBuf::from(&req.target_dir);
    if !target_dir.exists() {
        fs::create_dir_all(&target_dir)
            .map_err(|e| format!("Failed to create target dir: {}", e))?;
    }

    let safe_filename = req
        .file_name
        .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_");
    let final_path = target_dir.join(&safe_filename);
    let temp_path = target_dir.join(format!("{}.part", safe_filename));

    let is_hf = req.download_url.contains("huggingface.co");
    let download_url = if !is_hf && !api_key.trim().is_empty() {
        if req.download_url.contains('?') {
            format!("{}&token={}", req.download_url, api_key.trim())
        } else {
            format!("{}?token={}", req.download_url, api_key.trim())
        }
    } else {
        req.download_url.clone()
    };

    let client = reqwest::Client::builder()
        .user_agent("ModelLens/2.0")
        .build()
        .map_err(|e| e.to_string())?;

    // Check existing .part file for HTTP Range resume
    let existing_bytes = fs::metadata(&temp_path).map(|m| m.len()).unwrap_or(0);

    let mut http_req = client.get(&download_url);
    if is_hf && !api_key.trim().is_empty() {
        http_req = http_req.bearer_auth(api_key.trim());
    }
    if existing_bytes > 0 {
        http_req = http_req.header("Range", format!("bytes={}-", existing_bytes));
    }

    let resp = http_req
        .send()
        .await
        .map_err(|e| format!("Download request failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Download returned HTTP {}", resp.status()));
    }

    let resumed = resp.status().as_u16() == 206 && existing_bytes > 0;
    let content_len = resp.content_length().unwrap_or(0);
    let total_bytes = if resumed {
        existing_bytes + content_len
    } else {
        content_len
    };

    if let Ok(mut list) = manager.tasks.lock() {
        if let Some(t) = list.iter_mut().find(|x| x.id == task_id) {
            t.total_bytes = total_bytes;
            t.downloaded_bytes = if resumed { existing_bytes } else { 0 };
        }
    }

    let mut file = if resumed {
        OpenOptions::new()
            .append(true)
            .open(&temp_path)
            .map_err(|e| format!("Failed to open temp file for resume: {}", e))?
    } else {
        File::create(&temp_path).map_err(|e| format!("Failed to create temp file: {}", e))?
    };

    let mut stream = resp.bytes_stream();
    let mut downloaded: u64 = if resumed { existing_bytes } else { 0 };
    let mut last_emit = std::time::Instant::now();
    let mut last_bytes = downloaded;

    while let Some(chunk) = stream.next().await {
        let is_cancelled = manager
            .cancelled
            .lock()
            .ok()
            .and_then(|m| m.get(task_id).copied())
            .unwrap_or(false);
        if is_cancelled {
            drop(file);
            return Err("Cancelled".into());
        }

        let bytes = chunk.map_err(|e| format!("Stream read error: {}", e))?;
        file.write_all(&bytes)
            .map_err(|e| format!("File write error: {}", e))?;
        downloaded += bytes.len() as u64;

        let elapsed = last_emit.elapsed();
        if elapsed.as_millis() >= 250 {
            let delta = downloaded.saturating_sub(last_bytes);
            let secs = elapsed.as_secs_f64().max(0.001);
            let speed = (delta as f64 / secs) as u64;
            let eta = if speed > 0 && total_bytes > downloaded {
                Some((total_bytes - downloaded) / speed)
            } else {
                None
            };

            if let Ok(mut list) = manager.tasks.lock() {
                if let Some(t) = list.iter_mut().find(|x| x.id == task_id) {
                    t.downloaded_bytes = downloaded;
                    t.speed_bytes_per_sec = speed;
                    t.eta_seconds = eta;
                }
            }
            let _ = app.emit("download-progress", manager.list_tasks());
            last_emit = std::time::Instant::now();
            last_bytes = downloaded;
        }
    }

    drop(file);
    fs::rename(&temp_path, &final_path)
        .map_err(|e| format!("Failed to finalize model file: {}", e))?;

    // Save companion .json metadata
    let json_path = final_path.with_extension("json");
    let metadata = json!({
        "modelId": req.model_id,
        "modelVersionId": req.version_id,
        "modelName": req.model_name,
        "modelType": req.model_type,
        "baseModel": req.base_model,
        "triggerWord": req.trigger_word,
        "description": req.description,
        "tags": req.tags,
        "fromUrl": format!("https://civitai.com/models/{}?modelVersionId={}", req.model_id, req.version_id),
        "from": "Civitai",
    });
    if let Ok(pretty) = serde_json::to_string_pretty(&metadata) {
        let _ = fs::write(&json_path, pretty);
    }

    // Download preview image alongside model
    if !req.preview_url.is_empty() {
        if let Ok(img_resp) = client.get(&req.preview_url).send().await {
            if img_resp.status().is_success() {
                if let Ok(bytes) = img_resp.bytes().await {
                    let ext = if req.preview_url.to_lowercase().contains(".png") {
                        "png"
                    } else if req.preview_url.to_lowercase().contains(".webp") {
                        "webp"
                    } else {
                        "jpg"
                    };
                    let _ = fs::write(final_path.with_extension(ext), &bytes);
                }
            }
        }
    }

    if let Ok(mut list) = manager.tasks.lock() {
        if let Some(t) = list.iter_mut().find(|x| x.id == task_id) {
            t.downloaded_bytes = downloaded;
            if t.total_bytes == 0 {
                t.total_bytes = downloaded;
            }
            t.status = "completed".into();
        }
    }
    let _ = app.emit("download-progress", manager.list_tasks());
    Ok(())
}
