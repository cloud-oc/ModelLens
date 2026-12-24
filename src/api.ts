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
const isTauri = typeof window !== "undefined" &&
  Boolean((window as Window & { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);

async function webRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Request failed (${response.status})`);
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

export const api = {
  getConfig: () => isTauri
    ? invoke<AppConfig>("get_config")
    : webRequest<AppConfig>("/config"),
  saveConfig: (newConfig: AppConfig) => isTauri
    ? invoke<void>("save_config", { newConfig })
    : webRequest<void>("/config", { method: "PUT", body: JSON.stringify(newConfig) }),
  testSourceConnection: (source: ModelSource) =>
    isTauri
      ? invoke<string>("test_source_connection", { source })
      : webRequest<string>("/test-source", { method: "POST", body: JSON.stringify(source) }),

  listSubdirectories: (sourceId: string) =>
    isTauri
      ? invoke<SubdirectoryItem[]>("list_subdirectories", { sourceId })
      : webRequest<SubdirectoryItem[]>(`/subdirectories/${encodeURIComponent(sourceId)}`),

  listModels: (sourceId: string, directory?: string | null, filters?: ModelFilters) =>
    isTauri
      ? invoke<ModelItem[]>("list_models", {
          sourceId,
          directory: directory || null,
          filters: filters || null,
        })
      : webRequest<ModelItem[]>("/models", {
          method: "POST",
          body: JSON.stringify({
            sourceId,
            directory: directory || null,
            filters: filters || null,
          }),
        }),

  extractFilterOptions: (models: ModelItem[]) =>
    isTauri
      ? invoke<FilterOptions>("extract_filter_options", { models })
      : webRequest<FilterOptions>("/filter-options", {
          method: "POST",
          body: JSON.stringify(models),
        }),

  getModelImage: async (
    sourceId: string,
    imagePath: string,
    isLocal = true
  ): Promise<string> => {
    if (!imagePath) return "";
    if (!isTauri) {
      return `/api/images/${encodeURIComponent(sourceId)}?path=${encodeURIComponent(imagePath)}`;
    }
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
    return imagePath ? (isTauri ? convertFileSrc(imagePath) : `/api/local-image?path=${encodeURIComponent(imagePath)}`) : "";
  },

  clearMemoryImageCache: () => {
    imageMemoryCache.clear();
  },

  saveModelMetadata: (update: ModelMetadataUpdate) =>
    isTauri
      ? invoke<string>("save_model_metadata", { update })
      : webRequest<string>("/metadata", { method: "POST", body: JSON.stringify(update) }),

  syncModelCivitai: (sourceId: string, modelFile: string) =>
    invoke<Record<string, unknown>>("sync_model_civitai", { sourceId, modelFile }),

  startBatchCrawl: (sourceId: string, directory?: string | null) =>
    invoke<void>("start_batch_crawl", { sourceId, directory: directory || null }),

  pauseCrawl: () => invoke<void>("pause_crawl"),
  resumeCrawl: () => invoke<void>("resume_crawl"),
  cancelCrawl: () => invoke<void>("cancel_crawl"),
  getCrawlStatus: () => invoke<CrawlStatus>("get_crawl_status"),

  onCrawlProgress: (cb: (status: CrawlStatus) => void): Promise<UnlistenFn> =>
    isTauri
      ? listen<CrawlStatus>("crawl-progress", (event) => cb(event.payload))
      : Promise.resolve(() => {}),

  getCacheStats: () => invoke<CacheStats>("get_cache_stats"),
  clearImageCache: () => invoke<void>("clear_image_cache"),
  clearMetadataCache: () => invoke<void>("clear_metadata_cache"),
  getAppVersion: () => isTauri
    ? invoke<string>("get_app_version")
    : Promise.resolve("Web 2.0.0"),

  pickDirectory: async (): Promise<string | null> => {
    if (!isTauri) return null;
    const selected = await openDialog({ directory: true, multiple: false });
    return typeof selected === "string" ? selected : null;
  },

  openExternalUrl: (url: string) => isTauri
    ? openUrl(url)
    : Promise.resolve(window.open(url, "_blank", "noopener,noreferrer")),

  // CivitAI Explore & Downloads
  civitaiSearchModels: (params: CivitaiSearchParams) =>
    isTauri
      ? invoke<CivitaiSearchResponse>("civitai_search_models", { params })
      : webRequest<CivitaiSearchResponse>("/civitai/search", {
          method: "POST",
          body: JSON.stringify(params),
        }),

  civitaiGetModelDetail: (modelId: number) =>
    isTauri
      ? invoke<CivitaiModelSummary>("civitai_get_model_detail", { modelId })
      : webRequest<CivitaiModelSummary>(`/civitai/detail/${modelId}`),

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
    isTauri
      ? invoke<HfModelSummary[]>("hf_search_models", { params })
      : webRequest<HfModelSummary[]>("/hf/search", {
          method: "POST",
          body: JSON.stringify(params),
        }),

  hfGetModelDetail: (repoId: string) =>
    isTauri
      ? invoke<HfModelDetail>("hf_get_model_detail", { repoId })
      : webRequest<HfModelDetail>(`/hf/detail?repoId=${encodeURIComponent(repoId)}`),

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
