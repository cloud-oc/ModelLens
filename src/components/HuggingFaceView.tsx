import { useCallback, useEffect, useState } from "react";
import {
  Download,
  ExternalLink,
  FileBox,
  FolderOpen,
  Heart,
  KeyRound,
  Loader2,
  Lock,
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

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<HfModelDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [targetDir, setTargetDir] = useState("");

  const [tokenModalOpen, setTokenModalOpen] = useState(false);
  const [tokenInput, setTokenInput] = useState(hfToken);
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const [downloads, setDownloads] = useState<DownloadTask[]>([]);

  const activeDownloadCount = downloads.filter((d) => d.status === "downloading").length;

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
    try {
      const list = await api.hfSearchModels({
        search: search.trim() || undefined,
        filter: filter || undefined,
        sort,
        limit: 36,
      });
      setModels(list);
    } catch (err) {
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
    setDetailLoading(true);
    try {
      const d = await api.hfGetModelDetail(repoId);
      setDetail(d);
    } catch (err) {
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

  return (
    <div className="flex flex-1 min-w-0 h-full overflow-hidden">
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Toolbar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-200/80 bg-white/80 px-5 backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-950/80">
          <div className="flex flex-1 items-center gap-2 min-w-0">
            <div className="relative flex-1 max-w-sm">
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

          <div className="flex items-center gap-2 shrink-0 relative">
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
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {models.map((m) => (
                <div
                  key={m.id}
                  onClick={() => handleSelectModel(m.id)}
                  className={`flex flex-col justify-between rounded-xl border bg-white p-4 transition-all cursor-pointer dark:bg-zinc-900/60 ${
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
                          Gated
                        </span>
                      )}
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {m.pipelineTag && (
                        <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                          {m.pipelineTag}
                        </span>
                      )}
                      {m.tags.slice(0, 3).map((tag) => (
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
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>
      </div>

      {/* Right Detail & File Downloader Drawer */}
      {selectedId && (
        <aside className="flex h-full w-[420px] shrink-0 flex-col border-l border-zinc-200/80 bg-white dark:border-zinc-800/80 dark:bg-zinc-950">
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
                }}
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
            ) : detail ? (
              <>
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
                  <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-400 mb-2">
                    {t("hfFiles")} ({detail.files.length})
                  </span>
                  {detail.files.length === 0 ? (
                    <p className="rounded-xl border border-zinc-200/70 bg-zinc-50 p-4 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/50">
                      {t("hfNoFiles")}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {detail.files.map((file) => (
                        <div
                          key={file.path}
                          className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/60 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/50"
                        >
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
                            className="flex shrink-0 items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 cursor-pointer"
                          >
                            <Download className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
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
