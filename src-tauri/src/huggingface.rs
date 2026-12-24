use crate::civitai_browser::{spawn_model_download, DownloadManager, DownloadRequest};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::Arc;
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HfSearchParams {
    pub search: Option<String>,
    pub filter: Option<String>, // e.g. "text-to-image", "diffusers", "lora", "safetensors"
    pub sort: Option<String>,   // "downloads" | "likes" | "lastModified"
    pub limit: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HfModelSummary {
    pub id: String,
    pub author: String,
    pub name: String,
    pub pipeline_tag: String,
    pub tags: Vec<String>,
    pub downloads: i64,
    pub likes: i64,
    pub last_modified: String,
    pub gated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HfFileEntry {
    pub path: String,
    pub size: u64,
    pub download_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HfModelDetail {
    pub id: String,
    pub author: String,
    pub name: String,
    pub pipeline_tag: String,
    pub tags: Vec<String>,
    pub downloads: i64,
    pub likes: i64,
    pub last_modified: String,
    pub gated: bool,
    pub files: Vec<HfFileEntry>,
}

fn build_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .user_agent("ModelLens/2.0")
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {}", e))
}

fn parse_hf_model(v: &Value) -> Option<HfModelSummary> {
    let id = v.get("id")?.as_str()?.to_string();
    let (author, name) = match id.split_once('/') {
        Some((a, n)) => (a.to_string(), n.to_string()),
        None => ("huggingface".to_string(), id.clone()),
    };
    let pipeline_tag = v
        .get("pipeline_tag")
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string();
    let tags = v
        .get("tags")
        .and_then(|x| x.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|t| t.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();
    let downloads = v.get("downloads").and_then(|x| x.as_i64()).unwrap_or(0);
    let likes = v.get("likes").and_then(|x| x.as_i64()).unwrap_or(0);
    let last_modified = v
        .get("lastModified")
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string();
    let gated = match v.get("gated") {
        Some(Value::Bool(b)) => *b,
        Some(Value::String(s)) => !s.is_empty() && s != "false",
        _ => false,
    };

    Some(HfModelSummary {
        id,
        author,
        name,
        pipeline_tag,
        tags,
        downloads,
        likes,
        last_modified,
        gated,
    })
}

pub async fn search_hf_models(
    params: HfSearchParams,
    token: &str,
) -> Result<Vec<HfModelSummary>, String> {
    let client = build_client()?;
    let mut query: Vec<(String, String)> = Vec::new();
    let limit = params.limit.unwrap_or(30).min(100);
    query.push(("limit".into(), limit.to_string()));
    query.push(("direction".into(), "-1".into()));

    if let Some(s) = params.search.filter(|x| !x.trim().is_empty()) {
        query.push(("search".into(), s.trim().to_string()));
    }
    if let Some(f) = params.filter.filter(|x| !x.trim().is_empty()) {
        query.push(("filter".into(), f.trim().to_string()));
    }
    if let Some(sort) = params.sort.filter(|x| !x.trim().is_empty()) {
        query.push(("sort".into(), sort));
    } else {
        query.push(("sort".into(), "downloads".into()));
    }

    let mut req = client
        .get("https://huggingface.co/api/models")
        .query(&query);
    if !token.trim().is_empty() {
        req = req.bearer_auth(token.trim());
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("HuggingFace API request failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("HuggingFace API returned HTTP {}", resp.status()));
    }

    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("Invalid HuggingFace JSON: {}", e))?;

    let items = body
        .as_array()
        .map(|arr| arr.iter().filter_map(parse_hf_model).collect())
        .unwrap_or_default();

    Ok(items)
}

pub async fn get_hf_model_detail(repo_id: &str, token: &str) -> Result<HfModelDetail, String> {
    let client = build_client()?;
    let url = format!("https://huggingface.co/api/models/{}?blobs=true", repo_id);
    let mut req = client.get(&url);
    if !token.trim().is_empty() {
        req = req.bearer_auth(token.trim());
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("HuggingFace detail request failed: {}", e))?;
    if !resp.status().is_success() {
        return Err(format!("HuggingFace API returned HTTP {}", resp.status()));
    }

    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("Invalid HuggingFace detail JSON: {}", e))?;

    let summary =
        parse_hf_model(&body).ok_or_else(|| "Failed to parse HuggingFace model".to_string())?;

    let model_exts = [".safetensors", ".ckpt", ".gguf", ".pt", ".pth", ".bin", ".onnx"];
    let mut files: Vec<HfFileEntry> = body
        .get("siblings")
        .and_then(|x| x.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|s| {
                    let rfilename = s.get("rfilename")?.as_str()?.to_string();
                    let lower = rfilename.to_lowercase();
                    if !model_exts.iter().any(|ext| lower.ends_with(ext)) {
                        return None;
                    }
                    let size = s
                        .get("size")
                        .and_then(|x| x.as_u64())
                        .or_else(|| {
                            s.get("lfs")
                                .and_then(|l| l.get("size"))
                                .and_then(|x| x.as_u64())
                        })
                        .unwrap_or(0);
                    let download_url = format!(
                        "https://huggingface.co/{}/resolve/main/{}",
                        repo_id, rfilename
                    );
                    Some(HfFileEntry {
                        path: rfilename,
                        size,
                        download_url,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    files.sort_by(|a, b| a.path.cmp(&b.path));

    Ok(HfModelDetail {
        id: summary.id,
        author: summary.author,
        name: summary.name,
        pipeline_tag: summary.pipeline_tag,
        tags: summary.tags,
        downloads: summary.downloads,
        likes: summary.likes,
        last_modified: summary.last_modified,
        gated: summary.gated,
        files,
    })
}

pub fn download_hf_file(
    app: AppHandle,
    manager: Arc<DownloadManager>,
    repo_id: String,
    file_path: String,
    download_url: String,
    target_dir: String,
    tags: Vec<String>,
    hf_token: String,
) -> String {
    let file_name = file_path
        .rsplit('/')
        .next()
        .unwrap_or(&file_path)
        .to_string();

    let req = DownloadRequest {
        model_id: 0,
        version_id: 0,
        model_name: repo_id.clone(),
        model_type: "HuggingFace".into(),
        base_model: String::new(),
        trigger_word: String::new(),
        description: format!("Downloaded from HuggingFace: https://huggingface.co/{}", repo_id),
        tags,
        preview_url: String::new(),
        file_name,
        download_url,
        target_dir,
    };

    // Note: HuggingFace uses Bearer auth or direct public URL; spawn_model_download handles streaming & .json
    spawn_model_download(app, manager, req, hf_token)
}
