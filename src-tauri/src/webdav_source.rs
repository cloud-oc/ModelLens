use crate::cache::CacheManager;
use crate::local_source::build_model_from_json;
use crate::models::{ModelItem, ModelMetadataUpdate, ModelSource, SubdirectoryItem};
use quick_xml::events::Event;
use quick_xml::Reader;
use reqwest::Method;
use serde_json::{Map, Value};
use std::collections::HashMap;
use url::Url;

const IMAGE_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "webp", "gif"];

#[derive(Debug, Clone)]
struct DavEntry {
    href: String,
    is_dir: bool,
    size: u64,
}

fn build_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {}", e))
}

fn join_dav_url(base_url: &str, sub: &str) -> String {
    let base = base_url.trim_end_matches('/');
    let sub_clean = sub.trim_matches('/');
    if sub_clean.is_empty() {
        format!("{}/", base)
    } else {
        format!("{}/{}/", base, sub_clean)
    }
}

fn join_dav_file_url(base_url: &str, rel_path: &str) -> String {
    let base = base_url.trim_end_matches('/');
    let rel = rel_path.trim_start_matches('/');
    format!("{}/{}", base, rel)
}

fn percent_decode(input: &str) -> String {
    url::form_urlencoded::parse(format!("k={}", input.replace('+', "%2B")).as_bytes())
        .next()
        .map(|(_, v)| v.into_owned())
        .unwrap_or_else(|| input.to_string())
}

fn parse_propfind_xml(xml: &str) -> Vec<DavEntry> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(true);

    let mut entries = Vec::new();
    let mut in_response = false;
    let mut current_tag = String::new();
    let mut href = String::new();
    let mut is_dir = false;
    let mut size = 0u64;

    let mut buf = Vec::new();
    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_lowercase();
                if local == "response" {
                    in_response = true;
                    href.clear();
                    is_dir = false;
                    size = 0;
                } else if in_response {
                    if local == "collection" {
                        is_dir = true;
                    }
                    current_tag = local;
                }
            }
            Ok(Event::Empty(e)) => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_lowercase();
                if in_response && local == "collection" {
                    is_dir = true;
                }
            }
            Ok(Event::Text(e)) => {
                if in_response {
                    if let Ok(text) = e.unescape() {
                        match current_tag.as_str() {
                            "href" => href.push_str(&text),
                            "getcontentlength" => {
                                if let Ok(v) = text.trim().parse::<u64>() {
                                    size = v;
                                }
                            }
                            _ => {}
                        }
                    }
                }
            }
            Ok(Event::End(e)) => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_lowercase();
                if local == "response" && in_response {
                    in_response = false;
                    if !href.is_empty() {
                        entries.push(DavEntry {
                            href: href.clone(),
                            is_dir,
                            size,
                        });
                    }
                } else if local == current_tag {
                    current_tag.clear();
                }
            }
            Ok(Event::Eof) => break,
            Err(_) => break,
            _ => {}
        }
        buf.clear();
    }

    entries
}

async fn propfind(source: &ModelSource, target_url: &str, depth: &str) -> Result<Vec<DavEntry>, String> {
    let client = build_client()?;
    let method = Method::from_bytes(b"PROPFIND").map_err(|e| e.to_string())?;
    let mut req = client
        .request(method, target_url)
        .header("Depth", depth)
        .header("Content-Type", "application/xml");

    if !source.username.is_empty() {
        req = req.basic_auth(&source.username, Some(&source.password));
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("WebDAV PROPFIND failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("WebDAV server returned HTTP {}", resp.status()));
    }

    let body = resp.text().await.map_err(|e| e.to_string())?;
    Ok(parse_propfind_xml(&body))
}

pub async fn test_webdav_connection(source: &ModelSource) -> Result<String, String> {
    let target = join_dav_url(&source.url, &source.sub_directory);
    let entries = propfind(source, &target, "0").await?;
    Ok(format!("Connected ({} root entry)", entries.len()))
}

pub async fn list_webdav_subdirectories(source: &ModelSource) -> Result<Vec<SubdirectoryItem>, String> {
    let target = join_dav_url(&source.url, &source.sub_directory);
    let base_parsed = Url::parse(&target).map_err(|e| format!("Invalid WebDAV URL: {}", e))?;
    let base_path = percent_decode(base_parsed.path()).trim_end_matches('/').to_string();

    let entries = propfind(source, &target, "1").await?;
    let mut dirs = Vec::new();

    for entry in entries {
        if !entry.is_dir {
            continue;
        }
        let decoded_href = percent_decode(&entry.href).trim_end_matches('/').to_string();
        if decoded_href == base_path || decoded_href.is_empty() {
            continue;
        }
        let name = decoded_href
            .rsplit('/')
            .next()
            .unwrap_or("")
            .to_string();
        if name.is_empty() || name.starts_with('.') {
            continue;
        }
        let rel = if let Some(stripped) = decoded_href.strip_prefix(&base_path) {
            stripped.trim_start_matches('/').to_string()
        } else {
            name.clone()
        };
        dirs.push(SubdirectoryItem { name, path: rel });
    }

    dirs.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(dirs)
}

pub async fn scan_webdav_models(
    source: &ModelSource,
    directory: Option<&str>,
    supported_extensions: &[String],
    cache: &CacheManager,
) -> Result<Vec<ModelItem>, String> {
    let sub_path = match directory {
        Some(d) if !d.is_empty() => {
            let base_sub = source.sub_directory.trim_matches('/');
            let d_clean = d.trim_matches('/');
            if base_sub.is_empty() {
                d_clean.to_string()
            } else {
                format!("{}/{}", base_sub, d_clean)
            }
        }
        _ => source.sub_directory.clone(),
    };

    let target = join_dav_url(&source.url, &sub_path);
    let entries = propfind(source, &target, "1").await?;

    let normalized_exts: Vec<String> = supported_extensions
        .iter()
        .map(|e| e.to_lowercase())
        .collect();

    let mut file_entries: Vec<(String, String, u64)> = Vec::new();
    let mut name_map: HashMap<String, String> = HashMap::new();

    for entry in entries {
        if entry.is_dir {
            continue;
        }
        let decoded = percent_decode(&entry.href);
        let file_name = decoded.rsplit('/').next().unwrap_or("").to_string();
        if file_name.is_empty() {
            continue;
        }
        let full_rel = if sub_path.trim_matches('/').is_empty() {
            file_name.clone()
        } else {
            format!("{}/{}", sub_path.trim_matches('/'), file_name)
        };
        name_map.insert(file_name.to_lowercase(), full_rel.clone());
        file_entries.push((file_name, full_rel, entry.size));
    }

    let client = build_client()?;
    let mut models = Vec::new();

    for (file_name, full_rel, size) in file_entries {
        let lower_name = file_name.to_lowercase();
        let matched_ext = normalized_exts.iter().find(|ext| lower_name.ends_with(ext.as_str()));
        let ext = match matched_ext {
            Some(e) => e.clone(),
            None => continue,
        };

        let stem = file_name[..file_name.len() - ext.len()].to_string();
        let stem_lower = stem.to_lowercase();

        let mut image = String::new();
        for img_ext in IMAGE_EXTENSIONS {
            if let Some(img_rel) = name_map.get(&format!("{}.{}", stem_lower, img_ext)) {
                image = img_rel.clone();
                break;
            }
        }

        let json_key = format!("{}.json", stem_lower);
        let (json_path, raw_json) = if let Some(json_rel) = name_map.get(&json_key) {
            let parsed = if let Some(cached) = cache.get_cached_json(&source.id, json_rel) {
                serde_json::from_str::<Value>(&cached).unwrap_or_else(|_| Value::Object(Map::new()))
            } else {
                let json_url = join_dav_file_url(&source.url, json_rel);
                let mut req = client.get(&json_url);
                if !source.username.is_empty() {
                    req = req.basic_auth(&source.username, Some(&source.password));
                }
                match req.send().await {
                    Ok(resp) if resp.status().is_success() => {
                        let text = resp.text().await.unwrap_or_default();
                        cache.set_cached_json(&source.id, json_rel, &text);
                        serde_json::from_str::<Value>(&text)
                            .unwrap_or_else(|_| Value::Object(Map::new()))
                    }
                    _ => Value::Object(Map::new()),
                }
            };
            (json_rel.clone(), parsed)
        } else {
            (String::new(), Value::Object(Map::new()))
        };

        models.push(build_model_from_json(
            stem,
            full_rel,
            json_path,
            image,
            source.id.clone(),
            &ext,
            size,
            None,
            raw_json,
        ));
    }

    models.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(models)
}

pub async fn fetch_webdav_bytes(source: &ModelSource, rel_path: &str) -> Result<Vec<u8>, String> {
    let client = build_client()?;
    let url = join_dav_file_url(&source.url, rel_path);
    let mut req = client.get(&url);
    if !source.username.is_empty() {
        req = req.basic_auth(&source.username, Some(&source.password));
    }
    let resp = req
        .send()
        .await
        .map_err(|e| format!("Failed to fetch WebDAV file: {}", e))?;
    if !resp.status().is_success() {
        return Err(format!("WebDAV GET returned HTTP {}", resp.status()));
    }
    resp.bytes()
        .await
        .map(|b| b.to_vec())
        .map_err(|e| e.to_string())
}

pub async fn save_webdav_model_metadata(
    source: &ModelSource,
    update: &ModelMetadataUpdate,
    cache: &CacheManager,
) -> Result<String, String> {
    if source.read_only {
        return Err("Source is read-only".into());
    }

    let target_rel = if !update.json_path.is_empty() {
        update.json_path.clone()
    } else {
        match update.file.rfind('.') {
            Some(idx) => format!("{}.json", &update.file[..idx]),
            None => format!("{}.json", update.file),
        }
    };

    let mut obj = if let Some(Value::Object(map)) = &update.raw_json {
        map.clone()
    } else {
        Map::new()
    };

    obj.insert("modelType".into(), Value::String(update.model_type.clone()));
    obj.insert("baseModel".into(), Value::String(update.base_model.clone()));
    obj.insert("triggerWord".into(), Value::String(update.trigger_word.clone()));
    obj.insert("description".into(), Value::String(update.description.clone()));
    obj.insert(
        "tags".into(),
        Value::Array(update.tags.iter().map(|t| Value::String(t.clone())).collect()),
    );

    let pretty = serde_json::to_string_pretty(&Value::Object(obj))
        .map_err(|e| format!("Failed to serialize metadata: {}", e))?;

    let client = build_client()?;
    let url = join_dav_file_url(&source.url, &target_rel);
    let mut req = client
        .put(&url)
        .header("Content-Type", "application/json")
        .body(pretty.clone());
    if !source.username.is_empty() {
        req = req.basic_auth(&source.username, Some(&source.password));
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Failed to PUT WebDAV metadata: {}", e))?;
    if !resp.status().is_success() {
        return Err(format!("WebDAV PUT returned HTTP {}", resp.status()));
    }

    cache.set_cached_json(&source.id, &target_rel, &pretty);
    Ok(target_rel)
}
