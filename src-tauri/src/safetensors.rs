use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs::File;
use std::io::Read;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SafetensorsInfo {
    pub architecture: String,
    pub base_model: String,
    pub title: String,
    pub author: String,
    pub resolution: String,
    pub network_dim: String,
    pub network_alpha: String,
    pub epochs: String,
    pub top_tags: Vec<String>,
    pub raw_metadata: BTreeMap<String, String>,
}

const MAX_HEADER_BYTES: u64 = 16 * 1024 * 1024; // 16 MB safety cap

pub fn read_safetensors_header(path: &Path) -> Result<SafetensorsInfo, String> {
    if path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| !e.eq_ignore_ascii_case("safetensors"))
        .unwrap_or(true)
    {
        return Err("Not a .safetensors file".into());
    }

    let mut file = File::open(path).map_err(|e| format!("Failed to open file: {}", e))?;
    let mut len_buf = [0u8; 8];
    file.read_exact(&mut len_buf)
        .map_err(|e| format!("Failed to read header length: {}", e))?;

    let header_len = u64::from_le_bytes(len_buf);
    if header_len == 0 || header_len > MAX_HEADER_BYTES {
        return Err(format!("Invalid safetensors header length: {}", header_len));
    }

    let mut header_buf = vec![0u8; header_len as usize];
    file.read_exact(&mut header_buf)
        .map_err(|e| format!("Failed to read header bytes: {}", e))?;

    let header_json: Value = serde_json::from_slice(&header_buf)
        .map_err(|e| format!("Invalid header JSON: {}", e))?;

    let mut info = SafetensorsInfo::default();
    let Some(meta) = header_json.get("__metadata__").and_then(|v| v.as_object()) else {
        return Ok(info);
    };

    for (k, v) in meta {
        if let Some(s) = v.as_str() {
            if s.len() <= 512 {
                info.raw_metadata.insert(k.clone(), s.to_string());
            }
        }
    }

    let get_str = |keys: &[&str]| -> String {
        for k in keys {
            if let Some(val) = meta.get(*k).and_then(|v| v.as_str()) {
                let trimmed = val.trim();
                if !trimmed.is_empty() && trimmed != "None" {
                    return trimmed.to_string();
                }
            }
        }
        String::new()
    };

    info.architecture = get_str(&["modelspec.architecture", "ss_sd_model_name"]);
    info.base_model = get_str(&[
        "ss_base_model_version",
        "modelspec.architecture",
        "ss_sd_model_name",
    ]);
    info.title = get_str(&["modelspec.title", "ss_output_name"]);
    info.author = get_str(&["modelspec.author"]);
    info.resolution = get_str(&["modelspec.resolution", "ss_resolution"]);
    info.network_dim = get_str(&["ss_network_dim"]);
    info.network_alpha = get_str(&["ss_network_alpha"]);
    info.epochs = get_str(&["ss_epoch", "ss_num_epochs"]);

    // Parse ss_tag_frequency JSON string to extract top training tags
    if let Some(freq_str) = meta.get("ss_tag_frequency").and_then(|v| v.as_str()) {
        if let Ok(Value::Object(datasets)) = serde_json::from_str::<Value>(freq_str) {
            let mut tag_counts: BTreeMap<String, i64> = BTreeMap::new();
            for (_ds, tags_val) in datasets {
                if let Value::Object(tag_map) = tags_val {
                    for (tag, cnt) in tag_map {
                        let c = cnt.as_i64().unwrap_or(0);
                        *tag_counts.entry(tag.trim().to_string()).or_insert(0) += c;
                    }
                }
            }
            let mut sorted: Vec<(String, i64)> = tag_counts.into_iter().collect();
            sorted.sort_by(|a, b| b.1.cmp(&a.1));
            info.top_tags = sorted
                .into_iter()
                .take(12)
                .map(|(t, _)| t)
                .filter(|t| !t.is_empty())
                .collect();
        }
    }

    Ok(info)
}
