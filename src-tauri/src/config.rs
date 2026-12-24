use crate::models::AppConfig;
use std::fs;
use std::path::{Path, PathBuf};

pub struct ConfigManager {
    config_path: PathBuf,
}

impl ConfigManager {
    pub fn new(app_data_dir: &Path) -> Self {
        if !app_data_dir.exists() {
            let _ = fs::create_dir_all(app_data_dir);
        }
        Self {
            config_path: app_data_dir.join("config.json"),
        }
    }

    pub fn load(&self) -> AppConfig {
        if !self.config_path.exists() {
            return AppConfig::default();
        }
        match fs::read_to_string(&self.config_path) {
            Ok(content) => serde_json::from_str(&content).unwrap_or_default(),
            Err(err) => {
                log::warn!("[ConfigManager] Failed to read config.json: {}", err);
                AppConfig::default()
            }
        }
    }

    pub fn save(&self, config: &AppConfig) -> Result<(), String> {
        if let Some(parent) = self.config_path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Failed to create config dir: {}", e))?;
        }
        let serialized = serde_json::to_string_pretty(config)
            .map_err(|e| format!("Failed to serialize config: {}", e))?;
        fs::write(&self.config_path, serialized)
            .map_err(|e| format!("Failed to write config.json: {}", e))?;
        Ok(())
    }
}
