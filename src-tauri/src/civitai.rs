use crate::local_source::normalize_path;
use crate::models::{CrawlLogEntry, CrawlState, CrawlStatus};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::Read;
use std::path::Path;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

pub struct CrawlController {
    pub status: Arc<Mutex<CrawlStatus>>,
    pub paused: Arc<Mutex<bool>>,
    pub cancelled: Arc<Mutex<bool>>,
}

impl CrawlController {
    pub fn new() -> Self {
        Self {
            status: Arc::new(Mutex::new(CrawlStatus::default())),
            paused: Arc::new(Mutex::new(false)),
            cancelled: Arc::new(Mutex::new(false)),
        }
    }

    pub fn get_status(&self) -> CrawlStatus {
        self.status
            .lock()
            .map(|s| s.clone())
            .unwrap_or_default()
    }

    pub fn pause(&self) {
        if let Ok(mut p) = self.paused.lock() {
            *p = true;
        }
        if let Ok(mut s) = self.status.lock() {
            if s.state == CrawlState::Running {
                s.state = CrawlState::Paused;
            }
        }
    }

    pub fn resume(&self) {
        if let Ok(mut p) = self.paused.lock() {
            *p = false;
        }
        if let Ok(mut s) = self.status.lock() {
            if s.state == CrawlState::Paused {
                s.state = CrawlState::Running;
            }
        }
    }

    pub fn cancel(&self) {
        if let Ok(mut c) = self.cancelled.lock() {
            *c = true;
        }
        if let Ok(mut p) = self.paused.lock() {
            *p = false;
        }
        if let Ok(mut s) = self.status.lock() {
            if s.state == CrawlState::Running || s.state == CrawlState::Paused {
                s.state = CrawlState::Cancelled;
            }
        }
    }
}

pub fn calc_file_sha256(path: &Path) -> Result<String, String> {
    let mut file = File::open(path).map_err(|e| format!("Failed to open file: {}", e))?;
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 65536];
    loop {
        let count = file
            .read(&mut buffer)
            .map_err(|e| format!("Failed to read file for hashing: {}", e))?;
        if count == 0 {
            break;
        }
        hasher.update(&buffer[..count]);
    }
    Ok(hex::encode(hasher.finalize()))
}

fn strip_html_tags(input: &str) -> String {
    let mut result = String::with_capacity(input.len());
    let mut in_tag = false;
    for ch in input.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => result.push(ch),
            _ => {}
        }
    }
    result
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .trim()
        .to_string()
}

pub async fn sync_single_model_from_civitai(model_file_path: &str) -> Result<Value, String> {
    let path = Path::new(model_file_path);
    if !path.exists() {
        return Err("Model file does not exist".into());
    }

    let path_buf = path.to_path_buf();
    let hash = tokio::task::spawn_blocking(move || calc_file_sha256(&path_buf))
        .await
        .map_err(|e| format!("Hash task failed: {}", e))??;

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .user_agent("ModelLens/2.0")
        .build()
        .map_err(|e| e.to_string())?;

    let by_hash_url = format!("https://civitai.com/api/v1/model-versions/by-hash/{}", hash);
    let resp = client
        .get(&by_hash_url)
        .send()
        .await
        .map_err(|e| format!("Civitai request failed: {}", e))?;

    if resp.status().as_u16() == 404 {
        return Err("Model not found on Civitai".into());
    }
    if !resp.status().is_success() {
        return Err(format!("Civitai API returned HTTP {}", resp.status()));
    }

    let version_data: Value = resp
        .json()
        .await
        .map_err(|e| format!("Invalid Civitai response: {}", e))?;

    let version_id = version_data.get("id").and_then(|v| v.as_i64()).unwrap_or(0);
    let model_id = version_data
        .get("modelId")
        .and_then(|v| v.as_i64())
        .unwrap_or(0);

    if model_id == 0 {
        return Err("Missing modelId in Civitai response".into());
    }

    let model_url = format!("https://civitai.com/api/v1/models/{}", model_id);
    let model_data: Value = match client.get(&model_url).send().await {
        Ok(r) if r.status().is_success() => r.json().await.unwrap_or(Value::Null),
        _ => Value::Null,
    };

    let model_name = model_data
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let model_type = model_data
        .get("type")
        .and_then(|v| v.as_str())
        .unwrap_or("LORA")
        .to_string();
    let description = model_data
        .get("description")
        .and_then(|v| v.as_str())
        .map(strip_html_tags)
        .unwrap_or_default();
    let tags: Vec<String> = model_data
        .get("tags")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|x| x.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();

    let base_model = version_data
        .get("baseModel")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let trained_words: Vec<String> = version_data
        .get("trainedWords")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|x| x.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();
    let trigger_word = trained_words.join(", ");

    let from_url = format!(
        "https://civitai.com/models/{}?modelVersionId={}",
        model_id, version_id
    );

    let metadata = json!({
        "modelId": model_id,
        "modelVersionId": version_id,
        "modelName": model_name,
        "modelType": model_type,
        "baseModel": base_model,
        "triggerWord": trigger_word,
        "trainedWords": trained_words,
        "description": description,
        "tags": tags,
        "fromUrl": from_url,
        "from": "Civitai",
        "sha256": hash,
    });

    // Save .json next to model file
    let json_path = path.with_extension("json");
    let pretty = serde_json::to_string_pretty(&metadata).map_err(|e| e.to_string())?;
    fs::write(&json_path, pretty).map_err(|e| format!("Failed to write .json: {}", e))?;

    // Download first preview image if none exists
    let has_image = ["png", "jpg", "jpeg", "webp"]
        .iter()
        .any(|ext| path.with_extension(ext).exists());

    if !has_image {
        if let Some(img_url) = version_data
            .get("images")
            .and_then(|v| v.as_array())
            .and_then(|arr| arr.first())
            .and_then(|img| img.get("url"))
            .and_then(|u| u.as_str())
        {
            if let Ok(img_resp) = client.get(img_url).send().await {
                if img_resp.status().is_success() {
                    if let Ok(bytes) = img_resp.bytes().await {
                        let img_ext = if img_url.to_lowercase().contains(".png") {
                            "png"
                        } else if img_url.to_lowercase().contains(".webp") {
                            "webp"
                        } else {
                            "jpg"
                        };
                        let img_path = path.with_extension(img_ext);
                        let _ = fs::write(&img_path, &bytes);
                    }
                }
            }
        }
    }

    Ok(json!({
        "jsonPath": normalize_path(&json_path),
        "metadata": metadata,
    }))
}

pub fn spawn_batch_crawl(
    app: AppHandle,
    controller: Arc<CrawlController>,
    model_files: Vec<(String, String)>, // (name, full_path)
) {
    {
        if let Ok(mut c) = controller.cancelled.lock() {
            *c = false;
        }
        if let Ok(mut p) = controller.paused.lock() {
            *p = false;
        }
        if let Ok(mut s) = controller.status.lock() {
            *s = CrawlStatus {
                state: CrawlState::Running,
                total: model_files.len(),
                processed: 0,
                succeeded: 0,
                skipped: 0,
                failed: 0,
                current_file: String::new(),
                logs: Vec::new(),
            };
        }
    }

    let _ = app.emit("crawl-progress", controller.get_status());

    tokio::spawn(async move {
        for (name, file_path) in model_files {
            // Handle pause/cancel
            loop {
                let is_cancelled = controller
                    .cancelled
                    .lock()
                    .map(|c| *c)
                    .unwrap_or(false);
                if is_cancelled {
                    let _ = app.emit("crawl-progress", controller.get_status());
                    return;
                }
                let is_paused = controller.paused.lock().map(|p| *p).unwrap_or(false);
                if !is_paused {
                    break;
                }
                tokio::time::sleep(std::time::Duration::from_millis(300)).await;
            }

            if let Ok(mut s) = controller.status.lock() {
                s.current_file = name.clone();
            }
            let _ = app.emit("crawl-progress", controller.get_status());

            // Skip if json already exists
            let json_path = Path::new(&file_path).with_extension("json");
            if json_path.exists() {
                if let Ok(mut s) = controller.status.lock() {
                    s.processed += 1;
                    s.skipped += 1;
                    s.logs.push(CrawlLogEntry {
                        model_name: name,
                        status: "skipped".into(),
                        message: "Metadata already exists".into(),
                    });
                }
                let _ = app.emit("crawl-progress", controller.get_status());
                continue;
            }

            match sync_single_model_from_civitai(&file_path).await {
                Ok(_) => {
                    if let Ok(mut s) = controller.status.lock() {
                        s.processed += 1;
                        s.succeeded += 1;
                        s.logs.push(CrawlLogEntry {
                            model_name: name,
                            status: "success".into(),
                            message: "Synced from Civitai".into(),
                        });
                    }
                }
                Err(err) => {
                    if let Ok(mut s) = controller.status.lock() {
                        s.processed += 1;
                        s.failed += 1;
                        let st = if err.contains("404") || err.contains("not found") {
                            "not_found"
                        } else {
                            "error"
                        };
                        s.logs.push(CrawlLogEntry {
                            model_name: name,
                            status: st.into(),
                            message: err,
                        });
                    }
                }
            }

            let _ = app.emit("crawl-progress", controller.get_status());
        }

        if let Ok(mut s) = controller.status.lock() {
            if s.state == CrawlState::Running {
                s.state = CrawlState::Completed;
                s.current_file.clear();
            }
        }
        let _ = app.emit("crawl-progress", controller.get_status());
    });
}
