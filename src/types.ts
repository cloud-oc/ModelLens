export type SourceType = "local" | "webdav";

export interface ModelSource {
  id: string;
  name: string;
  type: SourceType;
  path: string;
  url: string;
  username: string;
  password: string;
  subDirectory: string;
  readOnly: boolean;
}

export interface ImageCacheConfig {
  maxCacheSizeMB: number;
}

export interface CivitaiBookmark {
  modelId: number;
  name: string;
  modelType: string;
  baseModel: string;
  previewUrl: string;
  creator: string;
  savedAt: number;
}

export interface AppConfig {
  modelSources: ModelSource[];
  supportedExtensions: string[];
  blockedTags: string[];
  showSubdirectoryModels: boolean;
  theme: "system" | "light" | "dark";
  locale: "zh-CN" | "en-US";
  imageCache: ImageCacheConfig;
  civitaiApiKey: string;
  civitaiUsername: string;
  civitaiBookmarks: CivitaiBookmark[];
  hfToken: string;
}

export interface HfSearchParams {
  search?: string;
  filter?: string;
  sort?: string;
  limit?: number;
}

export interface HfModelSummary {
  id: string;
  author: string;
  name: string;
  pipelineTag: string;
  tags: string[];
  downloads: number;
  likes: number;
  lastModified: string;
  gated: boolean;
}

export interface HfFileEntry {
  path: string;
  size: number;
  downloadUrl: string;
}

export interface HfModelDetail extends HfModelSummary {
  files: HfFileEntry[];
}

export interface SafetensorsInfo {
  architecture: string;
  baseModel: string;
  title: string;
  author: string;
  resolution: string;
  networkDim: string;
  networkAlpha: string;
  epochs: string;
  topTags: string[];
  rawMetadata: Record<string, string>;
}

export interface CategoryStorage {
  category: string;
  count: number;
  bytes: number;
}

export interface DuplicateGroup {
  hash: string;
  size: number;
  files: string[];
}

export interface StorageInsights {
  totalModels: number;
  totalBytes: number;
  byCategory: CategoryStorage[];
  duplicates: DuplicateGroup[];
  wastedBytes: number;
}

export interface CivitaiUpdateInfo {
  hasUpdate: boolean;
  currentVersionId: number;
  latestVersionId: number;
  latestVersionName: string;
  modelUrl: string;
}

export interface CivitaiSearchParams {
  query?: string;
  modelType?: string;
  sort?: string;
  period?: string;
  baseModel?: string;
  nsfw?: boolean;
  favorites?: boolean;
  limit?: number;
  cursor?: string;
  page?: number;
}

export interface CivitaiFileSummary {
  id: number;
  name: string;
  sizeKb: number;
  downloadUrl: string;
  sha256: string;
  primary: boolean;
}

export interface CivitaiVersionSummary {
  id: number;
  name: string;
  baseModel: string;
  trainedWords: string[];
  description: string;
  downloadUrl: string;
  images: string[];
  files: CivitaiFileSummary[];
}

export interface CivitaiModelSummary {
  id: number;
  name: string;
  modelType: string;
  description: string;
  creator: string;
  nsfw: boolean;
  tags: string[];
  downloadCount: number;
  thumbsUpCount: number;
  rating: number;
  previewUrl: string;
  baseModel: string;
  versions: CivitaiVersionSummary[];
}

export interface CivitaiSearchResponse {
  items: CivitaiModelSummary[];
  nextCursor?: string | null;
  currentPage?: number | null;
  totalPages?: number | null;
}

export interface DownloadTask {
  id: string;
  modelId: number;
  modelName: string;
  fileName: string;
  targetDir: string;
  downloadedBytes: number;
  totalBytes: number;
  speedBytesPerSec: number;
  etaSeconds?: number | null;
  status: "downloading" | "completed" | "failed" | "cancelled";
  error?: string | null;
}

export interface DownloadRequest {
  modelId: number;
  versionId: number;
  modelName: string;
  modelType: string;
  baseModel: string;
  triggerWord: string;
  description: string;
  tags: string[];
  previewUrl: string;
  fileName: string;
  downloadUrl: string;
  targetDir: string;
}

export interface ModelItem {
  id: string;
  name: string;
  file: string;
  jsonPath: string;
  image: string;
  sourceId: string;
  modelType: string;
  baseModel: string;
  description: string;
  triggerWord: string;
  tags: string[];
  size: number;
  lastModified?: number | null;
  fromUrl?: string | null;
  rawJson: Record<string, unknown>;
}

export interface ModelMetadataUpdate {
  sourceId: string;
  file: string;
  jsonPath: string;
  modelType: string;
  baseModel: string;
  triggerWord: string;
  description: string;
  tags: string[];
  rawJson?: Record<string, unknown>;
}

export interface ModelFilters {
  search?: string;
  modelType?: string;
  baseModel?: string;
  tag?: string;
}

export interface FilterOptions {
  modelTypes: string[];
  baseModels: string[];
  tags: string[];
}

export interface SubdirectoryItem {
  name: string;
  path: string;
}

export interface DiscoveredModelDir {
  path: string;
  name: string;
  modelCount: number;
}

export interface CacheStats {
  metadataEntries: number;
  imageCacheBytes: number;
  imageCacheFiles: number;
  maxCacheSizeMb: number;
}

export type CrawlState = "idle" | "running" | "paused" | "completed" | "cancelled";

export interface CrawlLogEntry {
  modelName: string;
  status: "success" | "skipped" | "not_found" | "error";
  message: string;
}

export interface CrawlStatus {
  state: CrawlState;
  total: number;
  processed: number;
  succeeded: number;
  skipped: number;
  failed: number;
  currentFile: string;
  logs: CrawlLogEntry[];
}
