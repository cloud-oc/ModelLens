import { useCallback, useEffect, useState } from "react";
import {
  Clock3,
  Download,
  ExternalLink,
  FileBox,
  FolderOpen,
  Heart,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { api } from "../api";
import { formatBytes } from "../i18n";
import type {
  DownloadTask,
  HfFileEntry,
  HfModelDetail,
  HfModelSummary,
  ModelSource,
} from "../types";

interface HuggingFaceViewProps {
  hfToken: string;
  localSources: ModelSource[];
  t: (key: string) => string;
  onSaveHfToken: (token: string) => Promise<void>;
  onNotify: (msg: string, type?: "info" | "error") => void;
}

const HF_FILTERS = [
  { value: "text-to-image", label: "Text-to-Image" },
  { value: "diffusers", label: "Diffusers" },
  { value: "lora", label: "LoRA" },
  { value: "safetensors", label: "Safetensors" },
  { value: "gguf", label: "GGUF" },
  { value: "", label: "All" },
];

function getHfLicense(tags: string[]) {
  return tags.find((tag) => tag.startsWith("license:"))?.slice("license:".length);
}

function formatHfDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function HuggingFaceView({
  hfToken,
  localSources,
  t,
  onSaveHfToken,
  onNotify,
}: HuggingFaceViewProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("text-to-image");
  const [sort, setSort] = useState("downloads");
  const [models, setModels] = useState<HfModelSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<HfModelDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const [targetDir, setTargetDir] = useState("");
  const [fileSearch, setFileSearch] = useState("");
  const [selectedFilePaths, setSelectedFilePaths] = useState<string[]>([]);
  const [batchDownloading, setBatchDownloading] = useState(false);

  const [tokenModalOpen, setTokenModalOpen] = useState(false);
  const [tokenInput, setTokenInput] = useState(hfToken);
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const [downloads, setDownloads] = useState<DownloadTask[]>([]);

  const activeDownloadCount = downloads.filter((d) => d.status === "downloading").length;
  const filteredFiles =
    detail?.files.filter((file) => file.path.toLowerCase().includes(fileSearch.trim().toLowerCase())) ?? [];
  const selectedDownloadFiles =
    detail?.files.filter((file) => selectedFilePaths.includes(file.path)) ?? [];
  const totalFileSize = detail?.files.reduce((total, file) => total + file.size, 0) ?? 0;
  const selectedFileSize = selectedDownloadFiles.reduce((total, file) => total + file.size, 0);
  const allVisibleFilesSelected =
    filteredFiles.length > 0 && filteredFiles.every((file) => selectedFilePaths.includes(file.path));

  useEffect(() => {
    if (!targetDir && localSources.length > 0) {
      setTargetDir(localSources[0].path);
    }
  }, [localSources, targetDir]);

  useEffect(() => {
    api.civitaiListDownloads().then(setDownloads).catch(() => {});
    let unlisten: (() => void) | undefined;
    api
      .onDownloadProgress((tasks) => setDownloads(tasks))
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const loadModels = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const list = await api.hfSearchModels({
        search: search.trim() || undefined,
        filter: filter || undefined,
        sort,
        limit: 36,
      });
      setModels(list);
    } catch (err) {
      setLoadError(true);
      onNotify(String(err), "error");
    } finally {
      setLoading(false);
    }
  }, [search, filter, sort, onNotify]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadModels();
    }, search ? 350 : 0);
    return () => clearTimeout(timer);
  }, [loadModels, search]);

  const handleSelectModel = async (repoId: string) => {
    setSelectedId(repoId);
    setDetail(null);
    setDetailError(false);
    setFileSearch("");
    setSelectedFilePaths([]);
    setDetailLoading(true);
    try {
      const d = await api.hfGetModelDetail(repoId);
      setDetail(d);
    } catch (err) {
      setDetailError(true);
      onNotify(String(err), "error");
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDownloadFile = async (file: HfFileEntry) => {
    if (!detail) return;
    let dir = targetDir;
    if (!dir) {
      const picked = await api.pickDirectory();
      if (!picked) return;
      dir = picked;
      setTargetDir(picked);
    }
    try {
      await api.hfDownloadFile({
        repoId: detail.id,
        filePath: file.path,
        downloadUrl: file.downloadUrl,
        targetDir: dir,
        tags: detail.tags.slice(0, 8),
      });
      onNotify(`${t("civitaiDownloadStarted")}: ${file.path.split("/").pop()}`);
    } catch (err) {
      onNotify(String(err), "error");
    }
  };

  const handleBrowse = async () => {
    const picked = await api.pickDirectory();
    if (picked) setTargetDir(picked);
  };

  const handleDownloadSelected = async () => {
    if (!detail || selectedDownloadFiles.length === 0) return;
    let dir = targetDir;
    if (!dir) {
      const picked = await api.pickDirectory();
      if (!picked) return;
      dir = picked;
      setTargetDir(picked);
    }

    setBatchDownloading(true);
    try {
      for (const file of selectedDownloadFiles) {
        await api.hfDownloadFile({
          repoId: detail.id,
          filePath: file.path,
          downloadUrl: file.downloadUrl,
          targetDir: dir,
          tags: detail.tags.slice(0, 8),
        });
      }
      onNotify(`${t("hfBatchDownloadStarted")}: ${selectedDownloadFiles.length}`);
      setSelectedFilePaths([]);
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setBatchDownloading(false);
    }
  };

  return (
    <div className="relative flex flex-1 min-w-0 h-full overflow-hidden">
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Toolbar */}
        <header className="flex min-h-14 shrink-0 flex-col items-stretch gap-2 border-b border-zinc-200/80 bg-white/80 px-3 py-2 backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-950/80 sm:px-5 2xl:flex-row 2xl:items-center 2xl:justify-between">
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 2xl:flex-1">
            <div className="relative min-w-[160px] max-w-sm flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("hfSearchPlaceholder")}
                className="h-8 w-full rounded-lg border border-zinc-200 bg-zinc-50/80 pl-8 pr-7 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-100"
              />
              {search && (
                <button
                  onClick={() => setSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="h-8 rounded-lg border border-zinc-200 bg-zinc-50/80 px-2.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-300 cursor-pointer"
            >
              {HF_FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.value === "" ? t("hfFilterAll") : f.label}
                </option>
              ))}
            </select>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="h-8 rounded-lg border border-zinc-200 bg-zinc-50/80 px-2.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-300 cursor-pointer"
            >
              <option value="downloads">{t("hfSortDownloads")}</option>
              <option value="likes">{t("hfSortLikes")}</option>
              <option value="lastModified">{t("hfSortModified")}</option>
            </select>
          </div>

          <div className="relative flex w-full shrink-0 items-center justify-end gap-2 2xl:w-auto">
            <button
              onClick={loadModels}
              disabled={loading}
              title={t("refresh")}
              aria-label={t("refresh")}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              onClick={() => setDownloadsOpen((v) => !v)}
              className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                activeDownloadCount > 0
                  ? "border-indigo-500/40 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
              }`}
            >
              <Download className={`h-3.5 w-3.5 ${activeDownloadCount > 0 ? "animate-bounce" : ""}`} />
              <span>{activeDownloadCount > 0 ? activeDownloadCount : t("civitaiDownloads")}</span>
            </button>

            <button
              onClick={() => {
                setTokenInput(hfToken);
                setTokenModalOpen(true);
              }}
              className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                hfToken.trim()
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{t("hfTokenBtn")}</span>
            </button>

            {downloadsOpen && (
              <div className="absolute right-0 top-11 z-40 w-80 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-950">
                <div className="flex items-center justify-between border-b border-zinc-200/70 px-3.5 py-2.5 dark:border-zinc-800">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {t("civitaiDownloads")}
                  </span>
                  {downloads.length > 0 && (
                    <button
                      onClick={() =>
                        api
                          .civitaiClearDownloads()
                          .then(() => setDownloads((d) => d.filter((x) => x.status === "downloading")))
                      }
                      className="text-[11px] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      {t("civitaiClearDone")}
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto p-2.5 space-y-2">
                  {downloads.length === 0 ? (
                    <p className="py-6 text-center text-xs text-zinc-400">
                      {t("civitaiNoDownloads")}
                    </p>
                  ) : (
                    downloads.map((task) => {
                      const pct =
                        task.totalBytes > 0
                          ? Math.round((task.downloadedBytes / task.totalBytes) * 100)
                          : 0;
                      return (
                        <div
                          key={task.id}
                          className="rounded-lg border border-zinc-200/70 bg-zinc-50/70 p-2.5 space-y-1.5 dark:border-zinc-800 dark:bg-zinc-900/60"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-medium text-zinc-800 dark:text-zinc-200">
                              {task.fileName}
                            </span>
                            {task.status === "downloading" ? (
                              <button
                                onClick={() => api.civitaiCancelDownload(task.id)}
                                className="text-zinc-400 hover:text-red-500 cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            ) : (
                              <span
                                className={`text-[10px] font-medium ${
                                  task.status === "completed"
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-amber-600 dark:text-amber-400"
                                }`}
                              >
                                {task.status}
                              </span>
                            )}
                          </div>
                          {task.status === "downloading" && (
                            <>
                              <div className="h-1 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                                <div
                                  className="h-full rounded-full bg-indigo-500 transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <div className="flex justify-between text-[10px] text-zinc-400 tabular-nums">
                                <span>
                                  {formatBytes(task.downloadedBytes)}
                                  {task.speedBytesPerSec > 0
                                    ? ` · ${formatBytes(task.speedBytesPerSec)}/s`
                                    : ""}
                                </span>
                                <span>
                                  {task.etaSeconds != null ? `${task.etaSeconds}s · ` : ""}
                                  {pct}%
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Repo Cards Grid */}
        <main className="flex-1 overflow-y-auto p-5">
          {loading && models.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-zinc-400">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span className="text-xs">{t("hfLoading")}</span>
            </div>
          ) : models.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <Search className="h-8 w-8 text-zinc-300 dark:text-zinc-700" />
              <h3 className="mt-3 text-sm font-medium text-zinc-800 dark:text-zinc-200">
                {loadError ? t("hfLoadFailed") : t("hfNoResults")}
              </h3>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                {loadError ? t("hfRetryHint") : t("hfNoResultsHint")}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {(search || filter !== "text-to-image") && (
                  <button
                    onClick={() => {
                      setSearch("");
                      setFilter("");
                    }}
                    className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 cursor-pointer"
                  >
                    {t("clearFilters")}
                  </button>
                )}
                <button
                  onClick={loadModels}
                  className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 cursor-pointer"
                >
                  {loadError ? t("hfRetry") : t("refresh")}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-3 flex min-h-5 items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                <span className="tabular-nums">
                  {t("hfLoadedResults")} {models.length} {t("hfResults")}
                </span>
                <span className="flex items-center gap-1.5">
                  {loading && (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin" />
                      {t("hfRefreshing")}
                    </>
                  )}
                  {loadError && <span className="text-rose-600 dark:text-rose-400">{t("hfLoadFailed")}</span>}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {models.map((m) => {
                  const license = getHfLicense(m.tags);
                  const visibleTags = [
                    ...new Set(m.tags.filter((tag) => tag !== m.pipelineTag && !tag.startsWith("license:"))),
                  ].slice(0, 3);
                  const updatedAt = formatHfDate(m.lastModified);
                  return (
                    <div
                      key={m.id}
                      onClick={() => handleSelectModel(m.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          handleSelectModel(m.id);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      aria-pressed={selectedId === m.id}
                      className={`flex flex-col justify-between rounded-xl border bg-white p-4 transition-[border-color,box-shadow] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:bg-zinc-900/60 ${
                        selectedId === m.id
                          ? "border-zinc-900 ring-1 ring-zinc-900 dark:border-zinc-100 dark:ring-zinc-100"
                          : "border-zinc-200/80 hover:border-zinc-300 hover:shadow-xs dark:border-zinc-800/80 dark:hover:border-zinc-700"
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-[11px] text-zinc-400">{m.author}</p>
                            <h3 className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                              {m.name}
                            </h3>
                          </div>
                          {m.gated && (
                            <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 flex items-center gap-0.5">
                              <Lock className="h-2.5 w-2.5" />
                              {t("hfGated")}
                            </span>
                          )}
                        </div>

                        <div className="mt-2.5 flex flex-wrap gap-1">
                          {m.pipelineTag && (
                            <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                              {m.pipelineTag}
                            </span>
                          )}
                          {license && (
                            <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                              {t("hfLicense")}: {license}
                            </span>
                          )}
                          {visibleTags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="mt-3.5 flex items-center gap-4 text-[11px] text-zinc-400 tabular-nums">
                        <span className="flex items-center gap-1">
                          <Download className="h-3 w-3" />
                          {m.downloads.toLocaleString()}
                        </span>
                        <span className="flex items-center gap-1">
                          <Heart className="h-3 w-3" />
                          {m.likes.toLocaleString()}
                        </span>
                        {updatedAt && (
                          <span
                            className="ml-auto flex min-w-0 items-center gap-1 truncate"
                            title={`${t("hfUpdated")}: ${updatedAt}`}
                          >
                            <Clock3 className="h-3 w-3 shrink-0" />
                            <span className="truncate">{updatedAt}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </main>
      </div>

      {/* Right Detail & File Downloader Drawer */}
      {selectedId && (
        <aside className="absolute inset-y-0 right-0 z-30 flex h-full w-full max-w-[420px] flex-col border-l border-zinc-200/80 bg-white shadow-xl dark:border-zinc-800/80 dark:bg-zinc-950 xl:relative xl:inset-auto xl:z-0 xl:w-[420px] xl:shrink-0 xl:shadow-none">
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200/70 px-4 dark:border-zinc-800/70">
            <div className="min-w-0 pr-2">
              <h2 className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {detail?.name || selectedId}
              </h2>
              <p className="truncate text-[11px] text-zinc-400">{selectedId}</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => api.openExternalUrl(`https://huggingface.co/${selectedId}`)}
                title={t("hfOpenPage")}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <ExternalLink className="h-4 w-4" />
              </button>
              <button
                onClick={() => {
                  setSelectedId(null);
                  setDetail(null);
                  setSelectedFilePaths([]);
                }}
                aria-label={t("close")}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {detailLoading ? (
              <div className="flex h-40 items-center justify-center text-zinc-400">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : detailError ? (
              <div className="flex h-40 flex-col items-center justify-center text-center">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{t("hfDetailFailed")}</p>
                <button
                  onClick={() => handleSelectModel(selectedId)}
                  className="mt-3 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 cursor-pointer"
                >
                  {t("hfRetry")}
                </button>
              </div>
            ) : detail ? (
              <>
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
                  <div className="min-w-0 text-center">
                    <span className="block text-[10px] text-zinc-400">{t("hfDownloads")}</span>
                    <span className="mt-1 block truncate text-xs font-medium tabular-nums text-zinc-800 dark:text-zinc-200">
                      {detail.downloads.toLocaleString()}
                    </span>
                  </div>
                  <div className="min-w-0 text-center">
                    <span className="block text-[10px] text-zinc-400">{t("hfLikes")}</span>
                    <span className="mt-1 block truncate text-xs font-medium tabular-nums text-zinc-800 dark:text-zinc-200">
                      {detail.likes.toLocaleString()}
                    </span>
                  </div>
                  <div className="min-w-0 text-center">
                    <span className="block text-[10px] text-zinc-400">{t("hfUpdated")}</span>
                    <span className="mt-1 block truncate text-xs font-medium text-zinc-800 dark:text-zinc-200">
                      {formatHfDate(detail.lastModified) || "—"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1">
                  {detail.gated && (
                    <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                      {t("hfGated")}
                    </span>
                  )}
                  {getHfLicense(detail.tags) && (
                    <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                      {t("hfLicense")}: {getHfLicense(detail.tags)}
                    </span>
                  )}
                  {detail.pipelineTag && (
                    <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                      {detail.pipelineTag}
                    </span>
                  )}
                </div>

                {/* Save Directory Picker */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                    {t("civitaiSelectTarget")}
                  </label>
                  <div className="flex items-center gap-1.5">
                    {localSources.length > 0 ? (
                      <select
                        value={targetDir}
                        onChange={(e) => setTargetDir(e.target.value)}
                        className="flex-1 min-w-0 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                      >
                        {localSources.map((s) => (
                          <option key={s.id} value={s.path}>
                            {s.name} ({s.path})
                          </option>
                        ))}
                        {targetDir && !localSources.some((s) => s.path === targetDir) && (
                          <option value={targetDir}>{targetDir}</option>
                        )}
                      </select>
                    ) : (
                      <input
                        value={targetDir}
                        onChange={(e) => setTargetDir(e.target.value)}
                        placeholder={t("civitaiNoLocalSource")}
                        className="flex-1 min-w-0 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                      />
                    )}
                    <button
                      onClick={handleBrowse}
                      className="rounded-lg border border-zinc-200 bg-zinc-50 p-1.5 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 cursor-pointer"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Model Weight Files */}
                <div>
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                        {t("hfFiles")} ({detail.files.length})
                      </span>
                      <span className="text-[10px] text-zinc-400 tabular-nums">
                        {formatBytes(totalFileSize)} · {filteredFiles.length} {t("hfFilesVisible")}
                      </span>
                    </div>
                    {detail.files.length > 0 && (
                      <button
                        onClick={() => {
                          const visible = new Set(filteredFiles.map((file) => file.path));
                          setSelectedFilePaths((current) =>
                            allVisibleFilesSelected
                              ? current.filter((path) => !visible.has(path))
                              : [...new Set([...current, ...visible])]
                          );
                        }}
                        disabled={filteredFiles.length === 0}
                        className="shrink-0 rounded-md px-2 py-1 text-[10px] font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                      >
                        {t(allVisibleFilesSelected ? "hfDeselectVisible" : "hfSelectVisible")}
                      </button>
                    )}
                  </div>
                  {detail.files.length === 0 ? (
                    <p className="rounded-xl border border-zinc-200/70 bg-zinc-50 p-4 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/50">
                      {t("hfNoFiles")}
                    </p>
                  ) : (
                    <>
                      <div className="relative mb-2">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                        <input
                          value={fileSearch}
                          onChange={(event) => setFileSearch(event.target.value)}
                          placeholder={t("hfSearchFiles")}
                          aria-label={t("hfSearchFiles")}
                          className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-8 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                        />
                      </div>
                      {selectedDownloadFiles.length > 0 && (
                        <button
                          onClick={handleDownloadSelected}
                          disabled={batchDownloading}
                          className="mb-2 flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 cursor-pointer"
                        >
                          {batchDownloading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          {t("hfDownloadSelected")} ({selectedDownloadFiles.length} ·{" "}
                          {formatBytes(selectedFileSize)})
                        </button>
                      )}
                      {filteredFiles.length === 0 ? (
                        <p className="rounded-xl border border-zinc-200/70 bg-zinc-50 p-4 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/50">
                          {t("hfNoMatchingFiles")}
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {filteredFiles.map((file) => (
                            <div
                              key={file.path}
                              className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/60 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/50"
                            >
                              <input
                                type="checkbox"
                                checked={selectedFilePaths.includes(file.path)}
                                onChange={(event) =>
                                  setSelectedFilePaths((current) =>
                                    event.target.checked
                                      ? [...new Set([...current, file.path])]
                                      : current.filter((path) => path !== file.path)
                                  )
                                }
                                aria-label={`${t("hfSelectFile")}: ${file.path}`}
                                className="h-4 w-4 shrink-0 accent-zinc-900 dark:accent-white"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <FileBox className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                                  <span
                                    title={file.path}
                                    className="truncate text-xs font-medium text-zinc-800 dark:text-zinc-200"
                                  >
                                    {file.path}
                                  </span>
                                </div>
                                {file.size > 0 && (
                                  <span className="text-[10px] text-zinc-400 tabular-nums pl-5">
                                    {formatBytes(file.size)}
                                  </span>
                                )}
                              </div>
                              <button
                                onClick={() => handleDownloadFile(file)}
                                aria-label={`${t("hfDownloadFile")}: ${file.path}`}
                                title={t("hfDownloadFile")}
                                className="flex shrink-0 items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 cursor-pointer"
                              >
                                <Download className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </aside>
      )}

      {/* HF Token Modal */}
      {tokenModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
            <div className="flex h-12 items-center justify-between border-b border-zinc-200/70 px-5 dark:border-zinc-800/70">
              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                HuggingFace Access Token
              </span>
              <button
                onClick={() => setTokenModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                {t("hfTokenHint")}
              </p>
              <input
                type="password"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="hf_..."
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-zinc-200/70 px-5 py-3 dark:border-zinc-800/70">
              <button
                onClick={() => setTokenModalOpen(false)}
                className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400 cursor-pointer"
              >
                {t("cancel")}
              </button>
              <button
                onClick={async () => {
                  await onSaveHfToken(tokenInput.trim());
                  onNotify(t("hfTokenSaved"));
                  setTokenModalOpen(false);
                }}
                className="rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 cursor-pointer"
              >
                {t("save")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
