use crate::models::{ModelItem, ModelMetadataUpdate, ModelSource, SubdirectoryItem};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredModelDir {
    pub path: String,
    pub name: String,
    pub model_count: usize,
}

const IMAGE_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "webp", "gif"];
const IMAGE_SUBDIRS: &[&str] = &[
    "preview",
    "previews",
    "image",
    "images",
    "cover",
    "covers",
    "thumb",
    "thumbnail",
    "thumbnails",
];

pub fn normalize_path(p: &Path) -> String {
    p.to_string_lossy().replace('\\', "/")
}

fn infer_model_type_from_path(file: &str, ext: &str) -> String {
    let lower = file.to_lowercase();
    let segments: Vec<&str> = lower.split('/').collect();
    let dir_part = if segments.len() > 1 {
        segments[..segments.len() - 1].join("/")
    } else {
        String::new()
    };
    let file_name = segments.last().copied().unwrap_or("");

    if dir_part.contains("lora") || dir_part.contains("lycoris") || file_name.contains("lora") {
        return "LORA".into();
    }
    if dir_part.contains("checkpoint")
        || dir_part.contains("diffusion_models")
        || dir_part.contains("unet")
    {
        return "Checkpoint".into();
    }
    if dir_part.contains("vae") || file_name.contains("vae") {
        return "VAE".into();
    }
    if dir_part.contains("controlnet") || file_name.contains("controlnet") {
        return "ControlNet".into();
    }
    if dir_part.contains("embedding") || dir_part.contains("textual_inversion") {
        return "Embedding".into();
    }
    if dir_part.contains("clip") || dir_part.contains("text_encoder") {
        return "CLIP".into();
    }
    if dir_part.contains("upscale") || dir_part.contains("esrgan") {
        return "Upscaler".into();
    }
    if dir_part.contains("audio") {
        return "Audio".into();
    }
    if dir_part.contains("ipadapter") || dir_part.contains("ip-adapter") {
        return "IP-Adapter".into();
    }
    if dir_part.contains("diffusers") {
        return "Diffusers".into();
    }
    if dir_part.contains("hypernetwork") {
        return "Hypernetwork".into();
    }

    let cleaned = ext.trim_start_matches('.').to_uppercase();
    if cleaned.is_empty() {
        "UNKNOWN".into()
    } else {
        cleaned
    }
}

pub fn build_model_from_json(
    name: String,
    file: String,
    json_path: String,
    image: String,
    source_id: String,
    ext: &str,
    size: u64,
    last_modified: Option<i64>,
    raw_json: Value,
) -> ModelItem {
    let model_type = raw_json
        .get("modelType")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| infer_model_type_from_path(&file, ext));

    let base_model = raw_json
        .get("baseModel")
        .or_else(|| raw_json.get("basic"))
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .unwrap_or_default();

    let description = raw_json
        .get("description")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_default();

    let trigger_word = raw_json
        .get("triggerWord")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            raw_json
                .get("trainedWords")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|x| x.as_str())
                        .collect::<Vec<_>>()
                        .join(", ")
                })
                .unwrap_or_default()
        });

    let tags = raw_json
        .get("tags")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|x| x.as_str().map(|s| s.trim().to_string()))
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let from_url = raw_json
        .get("fromUrl")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let id = format!("{}::{}", source_id, file);

    ModelItem {
        id,
        name,
        file,
        json_path,
        image,
        source_id,
        model_type,
        base_model,
        description,
        trigger_word,
        tags,
        size,
        last_modified,
        from_url,
        raw_json,
    }
}

fn find_preview_image(dir: &Path, stem: &str, sibling_files: &HashMap<String, PathBuf>) -> String {
    let stem_lower = stem.to_lowercase();
    for ext in IMAGE_EXTENSIONS {
        let candidate = format!("{}.{}", stem_lower, ext);
        if let Some(p) = sibling_files.get(&candidate) {
            return normalize_path(p);
        }
    }

    for sub in IMAGE_SUBDIRS {
        let sub_dir = dir.join(sub);
        if sub_dir.is_dir() {
            if let Ok(entries) = fs::read_dir(&sub_dir) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    if let Some(fname) = path.file_name().and_then(|n| n.to_str()) {
                        let fname_lower = fname.to_lowercase();
                        for ext in IMAGE_EXTENSIONS {
                            if fname_lower == format!("{}.{}", stem_lower, ext) {
                                return normalize_path(&path);
                            }
                        }
                    }
                }
            }
        }
    }

    String::new()
}

pub fn list_local_subdirectories(source: &ModelSource) -> Result<Vec<SubdirectoryItem>, String> {
    let root = Path::new(&source.path);
    if !root.exists() || !root.is_dir() {
        return Ok(Vec::new());
    }

    let mut dirs = Vec::new();
    let entries = fs::read_dir(root).map_err(|e| format!("Failed to read dir: {}", e))?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                let lower = name.to_lowercase();
                if name.starts_with('.') || IMAGE_SUBDIRS.contains(&lower.as_str()) {
                    continue;
                }
                dirs.push(SubdirectoryItem {
                    name: name.to_string(),
                    path: normalize_path(&path),
                });
            }
        }
    }

    dirs.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(dirs)
}

pub fn scan_local_models(
    source: &ModelSource,
    directory: Option<&str>,
    supported_extensions: &[String],
    show_subdirectory_models: bool,
) -> Result<Vec<ModelItem>, String> {
    let scan_root = match directory {
        Some(d) if !d.is_empty() => PathBuf::from(d),
        _ => PathBuf::from(&source.path),
    };

    if !scan_root.exists() || !scan_root.is_dir() {
        return Ok(Vec::new());
    }

    let normalized_exts: Vec<String> = supported_extensions
        .iter()
        .map(|e| e.to_lowercase())
        .collect();

    let max_depth = if show_subdirectory_models { usize::MAX } else { 1 };

    // Group files by parent directory for fast sibling lookup
    let mut dir_files: HashMap<PathBuf, Vec<PathBuf>> = HashMap::new();
    for entry in WalkDir::new(&scan_root)
        .max_depth(max_depth)
        .follow_links(true)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        if entry.file_type().is_file() {
            let path = entry.into_path();
            if let Some(parent) = path.parent() {
                dir_files.entry(parent.to_path_buf()).or_default().push(path);
            }
        }
    }

    let mut models = Vec::new();

    for (dir, files) in dir_files {
        let mut sibling_map: HashMap<String, PathBuf> = HashMap::new();
        for f in &files {
            if let Some(fname) = f.file_name().and_then(|n| n.to_str()) {
                sibling_map.insert(fname.to_lowercase(), f.clone());
            }
        }

        for file_path in &files {
            let ext_str = file_path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| format!(".{}", e.to_lowercase()))
                .unwrap_or_default();

            if !normalized_exts.contains(&ext_str) {
                continue;
            }

            let stem = match file_path.file_stem().and_then(|s| s.to_str()) {
                Some(s) => s.to_string(),
                None => continue,
            };

            let meta = fs::metadata(file_path).ok();
            let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
            let last_modified = meta.and_then(|m| {
                m.modified()
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_secs() as i64)
            });

            let image = find_preview_image(&dir, &stem, &sibling_map);

            let json_key = format!("{}.json", stem.to_lowercase());
            let (json_path, raw_json) = if let Some(jp) = sibling_map.get(&json_key) {
                let parsed = fs::read_to_string(jp)
                    .ok()
                    .and_then(|content| serde_json::from_str::<Value>(&content).ok())
                    .unwrap_or_else(|| Value::Object(Map::new()));
                (normalize_path(jp), parsed)
            } else {
                (String::new(), Value::Object(Map::new()))
            };

            models.push(build_model_from_json(
                stem,
                normalize_path(file_path),
                json_path,
                image,
                source.id.clone(),
                &ext_str,
                size,
                last_modified,
                raw_json,
            ));
        }
    }

    models.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(models)
}

pub fn save_local_model_metadata(
    source: &ModelSource,
    update: &ModelMetadataUpdate,
) -> Result<String, String> {
    if source.read_only {
        return Err("Source is read-only".into());
    }

    let target_json_path = if !update.json_path.is_empty() {
        PathBuf::from(&update.json_path)
    } else {
        let model_path = Path::new(&update.file);
        model_path.with_extension("json")
    };

    let mut obj = if let Some(Value::Object(map)) = &update.raw_json {
        map.clone()
    } else if target_json_path.exists() {
        fs::read_to_string(&target_json_path)
            .ok()
            .and_then(|c| serde_json::from_str::<Value>(&c).ok())
            .and_then(|v| v.as_object().cloned())
            .unwrap_or_default()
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

    fs::write(&target_json_path, pretty)
        .map_err(|e| format!("Failed to write metadata json: {}", e))?;

    Ok(normalize_path(&target_json_path))
}

pub fn auto_scan_local_models(supported_extensions: &[String]) -> Vec<DiscoveredModelDir> {
    let exts: HashSet<String> = supported_extensions
        .iter()
        .map(|e| e.to_lowercase())
        .chain(std::iter::once(".gguf".to_string()))
        .collect();

    let mut roots: Vec<PathBuf> = Vec::new();

    // Common user home paths (cross-platform)
    if let Some(home) = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
    {
        for sub in [
            "ComfyUI/models",
            "stable-diffusion-webui/models",
            "sd-webui/models",
            "Forge/models",
            "Fooocus/models",
            "Models",
            "models",
            "AI/Models",
            "AI/models",
            "Downloads",
            "Documents",
            ".cache/huggingface/hub",
        ] {
            let p = home.join(sub);
            if p.is_dir() {
                roots.push(p);
            }
        }
    }

    // On Windows, also check common top-level folders on drives C:..Z:
    #[cfg(target_os = "windows")]
    {
        for letter in b'C'..=b'Z' {
            let drive = PathBuf::from(format!("{}:\\", letter as char));
            if !drive.exists() {
                continue;
            }
            for sub in [
                "ComfyUI\\models",
                "ComfyUI_windows_portable\\ComfyUI\\models",
                "stable-diffusion-webui\\models",
                "sd-webui\\models",
                "sd-webui-aki\\models",
                "Forge\\models",
                "webui_forge\\webui\\models",
                "Fooocus\\models",
                "AI\\Models",
                "AI\\models",
                "Models",
                "models",
                "SD\\models",
                "AIGC\\models",
            ] {
                let p = drive.join(sub);
                if p.is_dir() {
                    roots.push(p);
                }
            }
        }
    }

    // Deduplicate candidate roots
    let mut seen_roots: HashSet<String> = HashSet::new();
    let mut unique_roots: Vec<PathBuf> = Vec::new();
    for r in roots {
        let norm = normalize_path(&r).to_lowercase();
        if seen_roots.insert(norm) {
            unique_roots.push(r);
        }
    }

    let mut counts: BTreeMap<String, usize> = BTreeMap::new();

    for root in unique_roots {
        let mut count = 0usize;
        for entry in WalkDir::new(&root)
            .max_depth(3)
            .follow_links(false)
            .into_iter()
            .filter_map(|e| e.ok())
        {
            if !entry.file_type().is_file() {
                continue;
            }
            if let Some(ext) = entry.path().extension().and_then(|e| e.to_str()) {
                let dotted = format!(".{}", ext.to_lowercase());
                if exts.contains(&dotted) {
                    count += 1;
                }
            }
        }
        if count > 0 {
            counts.insert(normalize_path(&root), count);
        }
    }

    let mut results: Vec<DiscoveredModelDir> = counts
        .into_iter()
        .map(|(path, model_count)| {
            let p = Path::new(&path);
            let name = p
                .parent()
                .and_then(|par| par.file_name())
                .and_then(|n| n.to_str())
                .zip(p.file_name().and_then(|n| n.to_str()))
                .map(|(par, cur)| {
                    if cur.eq_ignore_ascii_case("models") {
                        format!("{} ({})", par, cur)
                    } else {
                        cur.to_string()
                    }
                })
                .unwrap_or_else(|| path.clone());
            DiscoveredModelDir {
                path,
                name,
                model_count,
            }
        })
        .collect();

    results.sort_by(|a, b| b.model_count.cmp(&a.model_count));
    results
}
