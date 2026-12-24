import { useCallback, useEffect, useState } from "react";
import {
  Bookmark,
  Compass,
  Download,
  Heart,
  Loader2,
  Search,
  ThumbsUp,
  User,
  UserCheck,
  X,
} from "lucide-react";
import { api } from "../api";
import { formatBytes } from "../i18n";
import { CivitaiDetailDrawer } from "./CivitaiDetailDrawer";
import { CivitaiAccountModal } from "./CivitaiAccountModal";
import type {
  CivitaiBookmark,
  CivitaiModelSummary,
  DownloadTask,
  ModelSource,
} from "../types";

interface CivitaiViewProps {
  apiKey: string;
  username: string;
  bookmarks: CivitaiBookmark[];
  localSources: ModelSource[];
  t: (key: string) => string;
  onSaveAccount: (apiKey: string, username: string) => Promise<void>;
  onToggleBookmark: (model: CivitaiModelSummary) => Promise<void>;
  onNotify: (msg: string, type?: "info" | "error") => void;
}

const MODEL_TYPES = ["LORA", "Checkpoint", "VAE", "Controlnet", "TextualInversion", "Poses"];
const BASE_MODELS = ["Flux.1 D", "SDXL 1.0", "Pony", "Illustrious", "NoobAI", "SD 1.5"];

export function CivitaiView({
  apiKey,
  username,
  bookmarks,
  localSources,
  t,
  onSaveAccount,
  onToggleBookmark,
  onNotify,
}: CivitaiViewProps) {
  const [subTab, setSubTab] = useState<"all" | "bookmarks" | "favorites">("all");
  const [query, setQuery] = useState("");
  const [modelType, setModelType] = useState("");
  const [baseModel, setBaseModel] = useState("");
  const [sort, setSort] = useState("Highest Rated");
  const [period, setPeriod] = useState("Month");

  const [models, setModels] = useState<CivitaiModelSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);

  const [selectedModel, setSelectedModel] = useState<CivitaiModelSummary | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const [downloads, setDownloads] = useState<DownloadTask[]>([]);

  const isLoggedIn = Boolean(apiKey.trim());
  const activeDownloadCount = downloads.filter((d) => d.status === "downloading").length;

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

  const fetchModels = useCallback(
    async (append = false) => {
      if (subTab === "bookmarks") return;
      if (subTab === "favorites" && !isLoggedIn) {
        setModels([]);
        setHasMore(false);
        return;
      }

      setLoading(true);
      try {
        const nextPage = append ? page + 1 : 1;
        const resp = await api.civitaiSearchModels({
          query: query.trim() || undefined,
          modelType: modelType || undefined,
          baseModel: baseModel || undefined,
          sort,
          period,
          nsfw: false,
          favorites: subTab === "favorites" ? true : undefined,
          limit: 24,
          cursor: append && !query.trim() ? nextCursor || undefined : undefined,
          page: query.trim() ? nextPage : undefined,
        });

        setModels((prev) => (append ? [...prev, ...resp.items] : resp.items));
        setNextCursor(resp.nextCursor || null);
        setPage(nextPage);
        setHasMore(
          Boolean(resp.nextCursor) ||
            Boolean(resp.currentPage && resp.totalPages && resp.currentPage < resp.totalPages)
        );
      } catch (err) {
        onNotify(String(err), "error");
      } finally {
        setLoading(false);
      }
    },
    [subTab, isLoggedIn, query, modelType, baseModel, sort, period, nextCursor, page, onNotify]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchModels(false);
    }, query ? 350 : 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab, query, modelType, baseModel, sort, period, apiKey]);

  const handleOpenBookmarkDetail = async (bm: CivitaiBookmark) => {
    try {
      const detail = await api.civitaiGetModelDetail(bm.modelId);
      setSelectedModel(detail);
    } catch (err) {
      onNotify(String(err), "error");
    }
  };

  const isBookmarked = (id: number) => bookmarks.some((b) => b.modelId === id);

  return (
    <div className="flex flex-1 min-w-0 h-full overflow-hidden">
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top CivArchive-style Minimalist Toolbar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-200/80 bg-white/80 px-5 backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-950/80">
          <div className="flex flex-1 items-center gap-2 min-w-0">
            {/* Sub-tab Switcher */}
            <div className="flex items-center rounded-lg border border-zinc-200 bg-zinc-100/80 p-0.5 dark:border-zinc-800 dark:bg-zinc-900 shrink-0">
              <button
                onClick={() => setSubTab("all")}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                  subTab === "all"
                    ? "bg-white font-medium text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-white"
                    : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400"
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                {t("civitaiBrowseAll")}
              </button>
              <button
                onClick={() => setSubTab("bookmarks")}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                  subTab === "bookmarks"
                    ? "bg-white font-medium text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-white"
                    : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400"
                }`}
              >
                <Bookmark className="h-3.5 w-3.5" />
                {t("civitaiMyBookmarks")}
                {bookmarks.length > 0 && (
                  <span className="text-[10px] text-zinc-400 tabular-nums">
                    {bookmarks.length}
                  </span>
                )}
              </button>
              <button
                onClick={() => setSubTab("favorites")}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                  subTab === "favorites"
                    ? "bg-white font-medium text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-white"
                    : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400"
                }`}
              >
                <Heart className="h-3.5 w-3.5" />
                {t("civitaiAccountFavorites")}
              </button>
            </div>

            {subTab !== "bookmarks" && (
              <>
                <div className="relative flex-1 max-w-xs">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t("civitaiSearchPlaceholder")}
                    className="h-8 w-full rounded-lg border border-zinc-200 bg-zinc-50/80 pl-8 pr-7 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-100"
                  />
                  {query && (
                    <button
                      onClick={() => setQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={modelType}
                  onChange={(e) => setModelType(e.target.value)}
                  className="h-8 rounded-lg border border-zinc-200 bg-zinc-50/80 px-2 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-300 cursor-pointer"
                >
                  <option value="">{t("allTypes")}</option>
                  {MODEL_TYPES.map((mt) => (
                    <option key={mt} value={mt}>
                      {mt}
                    </option>
                  ))}
                </select>

                <select
                  value={baseModel}
                  onChange={(e) => setBaseModel(e.target.value)}
                  className="h-8 rounded-lg border border-zinc-200 bg-zinc-50/80 px-2 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-300 cursor-pointer"
                >
                  <option value="">{t("allBaseModels")}</option>
                  {BASE_MODELS.map((bm) => (
                    <option key={bm} value={bm}>
                      {bm}
                    </option>
                  ))}
                </select>

                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  className="hidden xl:block h-8 rounded-lg border border-zinc-200 bg-zinc-50/80 px-2 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-300 cursor-pointer"
                >
                  <option value="Highest Rated">{t("civitaiSortHighest")}</option>
                  <option value="Most Downloaded">{t("civitaiSortDownloads")}</option>
                  <option value="Newest">{t("civitaiSortNewest")}</option>
                </select>

                <select
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                  className="hidden 2xl:block h-8 rounded-lg border border-zinc-200 bg-zinc-50/80 px-2 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-300 cursor-pointer"
                >
                  <option value="AllTime">{t("civitaiPeriodAll")}</option>
                  <option value="Month">{t("civitaiPeriodMonth")}</option>
                  <option value="Week">{t("civitaiPeriodWeek")}</option>
                  <option value="Day">{t("civitaiPeriodDay")}</option>
                </select>
              </>
            )}
          </div>

          {/* Right: Downloads + Account */}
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
              onClick={() => setAccountModalOpen(true)}
              className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                isLoggedIn
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
              }`}
            >
              {isLoggedIn ? <UserCheck className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
              <span className="max-w-[90px] truncate">
                {isLoggedIn ? username || t("civitaiLoggedIn") : t("civitaiLogin")}
              </span>
            </button>

            {/* Downloads Popover */}
            {downloadsOpen && (
              <div className="absolute right-0 top-11 z-40 w-80 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-950">
                <div className="flex items-center justify-between border-b border-zinc-200/70 px-3.5 py-2.5 dark:border-zinc-800">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {t("civitaiDownloads")}
                  </span>
                  {downloads.length > 0 && (
                    <button
                      onClick={() => api.civitaiClearDownloads().then(() => setDownloads((d) => d.filter((x) => x.status === "downloading")))}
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

        {/* Main Gallery Area */}
        <main className="flex-1 overflow-y-auto p-5">
          {subTab === "bookmarks" ? (
            bookmarks.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <Bookmark className="h-9 w-9 text-zinc-300 dark:text-zinc-700 stroke-[1.5]" />
                <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400 max-w-xs">
                  {t("civitaiNoBookmarks")}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {bookmarks.map((bm) => (
                  <div
                    key={bm.modelId}
                    onClick={() => handleOpenBookmarkDetail(bm)}
                    className="group relative flex flex-col overflow-hidden rounded-xl border border-zinc-200/80 bg-white hover:border-zinc-300 hover:shadow-sm transition-all cursor-pointer dark:border-zinc-800/80 dark:bg-zinc-900/70"
                  >
                    <div className="relative aspect-[3/4] w-full overflow-hidden bg-zinc-100 dark:bg-zinc-900">
                      {bm.previewUrl && (
                        <img
                          src={bm.previewUrl}
                          alt={bm.name}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      )}
                      <div className="absolute left-2 top-2 flex flex-wrap gap-1">
                        <span className="rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-md">
                          {bm.modelType}
                        </span>
                        {bm.baseModel && (
                          <span className="rounded-md bg-white/85 px-1.5 py-0.5 text-[10px] font-medium text-zinc-800 backdrop-blur-md dark:bg-zinc-900/80 dark:text-zinc-200">
                            {bm.baseModel}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="px-3 py-2.5">
                      <h3 className="truncate text-[13px] font-medium text-zinc-900 dark:text-zinc-100">
                        {bm.name}
                      </h3>
                      <p className="truncate text-[11px] text-zinc-400">by {bm.creator}</p>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : subTab === "favorites" && !isLoggedIn ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <Heart className="h-9 w-9 text-zinc-300 dark:text-zinc-700 stroke-[1.5]" />
              <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400 max-w-xs">
                {t("civitaiNeedLogin")}
              </p>
              <button
                onClick={() => setAccountModalOpen(true)}
                className="mt-4 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 cursor-pointer"
              >
                {t("civitaiLogin")}
              </button>
            </div>
          ) : loading && models.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-zinc-400">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span className="text-xs">{t("civitaiLoading")}</span>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {models.map((m) => {
                  const fav = isBookmarked(m.id);
                  return (
                    <div
                      key={m.id}
                      onClick={() => setSelectedModel(m)}
                      className={`group relative flex flex-col overflow-hidden rounded-xl border bg-white transition-all duration-150 cursor-pointer dark:bg-zinc-900/70 ${
                        selectedModel?.id === m.id
                          ? "border-zinc-900 ring-1 ring-zinc-900 dark:border-zinc-100 dark:ring-zinc-100"
                          : "border-zinc-200/80 hover:border-zinc-300 hover:shadow-sm dark:border-zinc-800/80 dark:hover:border-zinc-700"
                      }`}
                    >
                      <div className="relative aspect-[3/4] w-full overflow-hidden bg-zinc-100 dark:bg-zinc-900">
                        {m.previewUrl && (
                          <img
                            src={m.previewUrl}
                            alt={m.name}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        )}

                        <div className="absolute left-2 top-2 flex flex-wrap gap-1 pr-8">
                          <span className="rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-md">
                            {m.modelType}
                          </span>
                          {m.baseModel && (
                            <span className="rounded-md bg-white/85 px-1.5 py-0.5 text-[10px] font-medium text-zinc-800 backdrop-blur-md dark:bg-zinc-900/80 dark:text-zinc-200">
                              {m.baseModel}
                            </span>
                          )}
                        </div>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleBookmark(m);
                          }}
                          className={`absolute right-2 top-2 rounded-lg p-1.5 backdrop-blur-md transition-all cursor-pointer ${
                            fav
                              ? "bg-rose-500 text-white"
                              : "bg-black/45 text-white/85 opacity-0 group-hover:opacity-100 hover:bg-black/70"
                          }`}
                        >
                          <Heart className={`h-3.5 w-3.5 ${fav ? "fill-current" : ""}`} />
                        </button>

                        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between text-[10px] text-white/95">
                          <span className="flex items-center gap-1 rounded-md bg-black/55 px-1.5 py-0.5 backdrop-blur-md tabular-nums">
                            <Download className="h-2.5 w-2.5" />
                            {m.downloadCount.toLocaleString()}
                          </span>
                          <span className="flex items-center gap-1 rounded-md bg-black/55 px-1.5 py-0.5 backdrop-blur-md tabular-nums">
                            <ThumbsUp className="h-2.5 w-2.5" />
                            {m.thumbsUpCount.toLocaleString()}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col gap-0.5 px-3 py-2.5">
                        <h3
                          title={m.name}
                          className="truncate text-[13px] font-medium text-zinc-900 dark:text-zinc-100"
                        >
                          {m.name}
                        </h3>
                        <p className="truncate text-[11px] text-zinc-400">by {m.creator}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {hasMore && (
                <div className="mt-6 flex justify-center">
                  <button
                    onClick={() => fetchModels(true)}
                    disabled={loading}
                    className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 cursor-pointer"
                  >
                    {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {t("civitaiLoadMore")}
                  </button>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Right Detail Drawer */}
      <CivitaiDetailDrawer
        model={selectedModel}
        localSources={localSources}
        isBookmarked={selectedModel ? isBookmarked(selectedModel.id) : false}
        t={t}
        onClose={() => setSelectedModel(null)}
        onToggleBookmark={onToggleBookmark}
        onNotify={onNotify}
      />

      {/* Account Login Modal */}
      <CivitaiAccountModal
        open={accountModalOpen}
        apiKey={apiKey}
        username={username}
        t={t}
        onClose={() => setAccountModalOpen(false)}
        onSaveAccount={onSaveAccount}
        onNotify={onNotify}
      />
    </div>
  );
}
