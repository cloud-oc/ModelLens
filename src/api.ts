import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import type {
  AppConfig,
  CacheStats,
  CivitaiModelSummary,
  CivitaiSearchParams,
  CivitaiSearchResponse,
  CivitaiUpdateInfo,
  CrawlStatus,
  DiscoveredModelDir,
  DownloadRequest,
  DownloadTask,
  FilterOptions,
  HfModelDetail,
  HfModelSummary,
  HfSearchParams,
  ModelFilters,
  ModelItem,
  ModelMetadataUpdate,
  ModelSource,
  SafetensorsInfo,
  StorageInsights,
  SubdirectoryItem,
} from "./types";

// In-memory LRU-like cache for loaded preview data URLs
const imageMemoryCache = new Map<string, string>();
const MAX_IMAGE_MEM_CACHE = 400;

export const api = {
  getConfig: () => invoke<AppConfig>("get_config"),
  saveConfig: (newConfig: AppConfig) => invoke<void>("save_config", { newConfig }),
  testSourceConnection: (source: ModelSource) =>
    invoke<string>("test_source_connection", { source }),

  listSubdirectories: (sourceId: string) =>
    invoke<SubdirectoryItem[]>("list_subdirectories", { sourceId }),

  listModels: (sourceId: string, directory?: string | null, filters?: ModelFilters) =>
    invoke<ModelItem[]>("list_models", {
      sourceId,
      directory: directory || null,
      filters: filters || null,
    }),

  extractFilterOptions: (models: ModelItem[]) =>
    invoke<FilterOptions>("extract_filter_options", { models }),

  getModelImage: async (
    sourceId: string,
    imagePath: string,
    isLocal = true
  ): Promise<string> => {
    if (!imagePath) return "";
    // Instant zero-IPC rendering for local files via Tauri asset protocol
    if (isLocal) {
      return convertFileSrc(imagePath);
    }
    const key = `${sourceId}::${imagePath}`;
    const cached = imageMemoryCache.get(key);
    if (cached !== undefined) return cached;

    const dataUrl = await invoke<string>("get_model_image", { sourceId, imagePath });
    if (imageMemoryCache.size >= MAX_IMAGE_MEM_CACHE) {
      const firstKey = imageMemoryCache.keys().next().value;
      if (firstKey) imageMemoryCache.delete(firstKey);
    }
    imageMemoryCache.set(key, dataUrl);
    return dataUrl;
  },

  getLocalImageSrc: (imagePath: string): string => {
    return imagePath ? convertFileSrc(imagePath) : "";
  },

  clearMemoryImageCache: () => {
    imageMemoryCache.clear();
  },

  saveModelMetadata: (update: ModelMetadataUpdate) =>
    invoke<string>("save_model_metadata", { update }),

  syncModelCivitai: (sourceId: string, modelFile: string) =>
    invoke<Record<string, unknown>>("sync_model_civitai", { sourceId, modelFile }),

  startBatchCrawl: (sourceId: string, directory?: string | null) =>
    invoke<void>("start_batch_crawl", { sourceId, directory: directory || null }),

  pauseCrawl: () => invoke<void>("pause_crawl"),
  resumeCrawl: () => invoke<void>("resume_crawl"),
  cancelCrawl: () => invoke<void>("cancel_crawl"),
  getCrawlStatus: () => invoke<CrawlStatus>("get_crawl_status"),

  onCrawlProgress: (cb: (status: CrawlStatus) => void): Promise<UnlistenFn> =>
    listen<CrawlStatus>("crawl-progress", (event) => cb(event.payload)),

  getCacheStats: () => invoke<CacheStats>("get_cache_stats"),
  clearImageCache: () => invoke<void>("clear_image_cache"),
  clearMetadataCache: () => invoke<void>("clear_metadata_cache"),
  getAppVersion: () => invoke<string>("get_app_version"),

  pickDirectory: async (): Promise<string | null> => {
    const selected = await openDialog({ directory: true, multiple: false });
    return typeof selected === "string" ? selected : null;
  },

  openExternalUrl: (url: string) => openUrl(url),

  // CivitAI Explore & Downloads
  civitaiSearchModels: (params: CivitaiSearchParams) =>
    invoke<CivitaiSearchResponse>("civitai_search_models", { params }),

  civitaiGetModelDetail: (modelId: number) =>
    invoke<CivitaiModelSummary>("civitai_get_model_detail", { modelId }),

  civitaiVerifyKey: (apiKey: string) =>
    invoke<boolean>("civitai_verify_key", { apiKey }),

  civitaiDownloadModel: (request: DownloadRequest) =>
    invoke<string>("civitai_download_model", { request }),

  civitaiListDownloads: () => invoke<DownloadTask[]>("civitai_list_downloads"),

  civitaiCancelDownload: (taskId: string) =>
    invoke<void>("civitai_cancel_download", { taskId }),

  civitaiClearDownloads: () => invoke<void>("civitai_clear_downloads"),

  onDownloadProgress: (cb: (tasks: DownloadTask[]) => void): Promise<UnlistenFn> =>
    listen<DownloadTask[]>("download-progress", (event) => cb(event.payload)),

  // HuggingFace Hub
  hfSearchModels: (params: HfSearchParams) =>
    invoke<HfModelSummary[]>("hf_search_models", { params }),

  hfGetModelDetail: (repoId: string) =>
    invoke<HfModelDetail>("hf_get_model_detail", { repoId }),

  hfDownloadFile: (args: {
    repoId: string;
    filePath: string;
    downloadUrl: string;
    targetDir: string;
    tags: string[];
  }) => invoke<string>("hf_download_file", args),

  autoScanLocalModels: () => invoke<DiscoveredModelDir[]>("auto_scan_local_models"),

  inspectSafetensorsHeader: (filePath: string) =>
    invoke<SafetensorsInfo>("inspect_safetensors_header", { filePath }),

  analyzeStorageInsights: () => invoke<StorageInsights>("analyze_storage_insights"),

  generateComfyuiYaml: () => invoke<string>("generate_comfyui_yaml"),

  checkCivitaiUpdate: (modelId: number, currentVersionId: number) =>
    invoke<CivitaiUpdateInfo>("check_civitai_update", { modelId, currentVersionId }),
};
