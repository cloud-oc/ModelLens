import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FolderPlus, Layers, Radar } from "lucide-react";
import { api } from "./api";
import { createTranslator } from "./i18n";
import { Sidebar, type CategoryCount, type MainTab } from "./components/Sidebar";
import { Toolbar } from "./components/Toolbar";
import { ModelCard } from "./components/ModelCard";
import { ModelListRow } from "./components/ModelListRow";
import { DetailDrawer } from "./components/DetailDrawer";
import { SettingsModal } from "./components/SettingsModal";
import { CrawlModal } from "./components/CrawlModal";
import { ExploreView } from "./components/ExploreView";
import type {
  AppConfig,
  CivitaiModelSummary,
  CrawlStatus,
  FilterOptions,
  ModelFilters,
  ModelItem,
  SubdirectoryItem,
} from "./types";

const DEFAULT_CONFIG: AppConfig = {
  modelSources: [],
  supportedExtensions: [".safetensors", ".ckpt", ".pt", ".pth", ".bin"],
  blockedTags: [],
  showSubdirectoryModels: true,
  theme: "system",
  locale: "zh-CN",
  imageCache: { maxCacheSizeMB: 200 },
  civitaiApiKey: "",
  civitaiUsername: "",
  civitaiBookmarks: [],
  hfToken: "",
};

const DEFAULT_CRAWL: CrawlStatus = {
  state: "idle",
  total: 0,
  processed: 0,
  succeeded: 0,
  skipped: 0,
  failed: 0,
  currentFile: "",
  logs: [],
};

export function App() {
  const [activeTab, setActiveTab] = useState<MainTab>("library");
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [activeSourceId, setActiveSourceId] = useState<string | null>(null);
  const [subdirectories, setSubdirectories] = useState<SubdirectoryItem[]>([]);
  const [activeDirectory, setActiveDirectory] = useState<string | null>(null);
  const [models, setModels] = useState<ModelItem[]>([]);
  const [categories, setCategories] = useState<CategoryCount[]>([]);
  const [filterOptions, setFilterOptions] = useState<FilterOptions>({
    modelTypes: [],
    baseModels: [],
    tags: [],
  });
  const [filters, setFilters] = useState<ModelFilters>({});
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [selectedModel, setSelectedModel] = useState<ModelItem | null>(null);
  const [loading, setLoading] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"sources" | "general" | "tools" | "cache" | "about">("sources");
  const [crawlModalOpen, setCrawlModalOpen] = useState(false);
  const [crawlStatus, setCrawlStatus] = useState<CrawlStatus>(DEFAULT_CRAWL);
  const [toast, setToast] = useState<{ msg: string; type: "info" | "error" } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const t = useMemo(() => createTranslator(config.locale), [config.locale]);

  const activeSource = useMemo(
    () => config.modelSources.find((s) => s.id === activeSourceId) || null,
    [config.modelSources, activeSourceId]
  );

  const notify = useCallback((msg: string, type: "info" | "error" = "info") => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 2800);
  }, []);

  // Apply theme class to document root
  useEffect(() => {
    const root = document.documentElement;
    const apply = (dark: boolean) => root.classList.toggle("dark", dark);

    if (config.theme === "dark") {
      apply(true);
      return;
    }
    if (config.theme === "light") {
      apply(false);
      return;
    }

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    apply(mq.matches);
    const handler = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [config.theme]);

  // Initial config load & crawl listener
  useEffect(() => {
    api
      .getConfig()
      .then((cfg) => {
        setConfig(cfg);
        if (cfg.modelSources.length > 0) {
          setActiveSourceId(cfg.modelSources[0].id);
        }
      })
      .catch((err) => notify(String(err), "error"));

    let unlisten: (() => void) | undefined;
    api
      .onCrawlProgress((status) => {
        setCrawlStatus(status);
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      if (unlisten) unlisten();
    };
  }, [notify]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "Escape") {
        if (settingsOpen) setSettingsOpen(false);
        else if (crawlModalOpen) setCrawlModalOpen(false);
        else if (selectedModel) setSelectedModel(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [settingsOpen, crawlModalOpen, selectedModel]);

  // Load subdirectories when activeSourceId changes
  useEffect(() => {
    if (!activeSourceId) {
      setSubdirectories([]);
      setActiveDirectory(null);
      setModels([]);
      return;
    }
    setActiveDirectory(null);
    setSelectedModel(null);
    api
      .listSubdirectories(activeSourceId)
      .then(setSubdirectories)
      .catch(() => setSubdirectories([]));
  }, [activeSourceId]);

  // Load models when source, directory, or filters change
  const loadModels = useCallback(async () => {
    if (!activeSourceId) {
      setModels([]);
      return;
    }
    setLoading(true);
    try {
      const list = await api.listModels(activeSourceId, activeDirectory, filters);
      setModels(list);

      // Update filter options & dynamic sidebar categories when no filters are active
      if (!filters.search && !filters.modelType && !filters.baseModel && !filters.tag) {
        const opts = await api.extractFilterOptions(list);
        setFilterOptions(opts);

        const countMap = new Map<string, number>();
        for (const m of list) {
          if (m.modelType) {
            countMap.set(m.modelType, (countMap.get(m.modelType) || 0) + 1);
          }
        }
        const sortedCats: CategoryCount[] = Array.from(countMap.entries())
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
        setCategories(sortedCats);
      }

      // Keep selectedModel fresh if still present
      setSelectedModel((prev) =>
        prev ? list.find((m) => m.id === prev.id) || null : null
      );
    } catch (err) {
      notify(String(err), "error");
    } finally {
      setLoading(false);
    }
  }, [activeSourceId, activeDirectory, filters, notify]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadModels();
    }, filters.search ? 150 : 0);
    return () => clearTimeout(timer);
  }, [loadModels, filters.search]);

  const handleSaveConfig = async (next: AppConfig) => {
    try {
      await api.saveConfig(next);
      setConfig(next);
      if (activeSourceId && !next.modelSources.some((s) => s.id === activeSourceId)) {
        setActiveSourceId(next.modelSources[0]?.id || null);
      } else if (!activeSourceId && next.modelSources.length > 0) {
        setActiveSourceId(next.modelSources[0].id);
      }
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleCopyTrigger = (trigger: string) => {
    navigator.clipboard.writeText(trigger);
    notify(`${t("copied")}: ${trigger}`);
  };

  const handleStartCrawl = async () => {
    if (!activeSourceId) return;
    try {
      await api.startBatchCrawl(activeSourceId, activeDirectory);
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const canCrawl = Boolean(
    activeSource && activeSource.type === "local" && !activeSource.readOnly
  );

  const localSources = useMemo(
    () => config.modelSources.filter((s) => s.type === "local" && !s.readOnly),
    [config.modelSources]
  );

  const handleSaveCivitaiAccount = async (apiKey: string, username: string) => {
    await handleSaveConfig({
      ...config,
      civitaiApiKey: apiKey,
      civitaiUsername: username,
    });
  };

  const handleToggleCivitaiBookmark = async (model: CivitaiModelSummary) => {
    const exists = config.civitaiBookmarks.some((b) => b.modelId === model.id);
    const nextBookmarks = exists
      ? config.civitaiBookmarks.filter((b) => b.modelId !== model.id)
      : [
          {
            modelId: model.id,
            name: model.name,
            modelType: model.modelType,
            baseModel: model.baseModel,
            previewUrl: model.previewUrl,
            creator: model.creator,
            savedAt: Date.now(),
          },
          ...config.civitaiBookmarks,
        ];
    await handleSaveConfig({ ...config, civitaiBookmarks: nextBookmarks });
    notify(exists ? t("civitaiBookmarkRemoved") : t("civitaiBookmarkAdded"));
  };

  const handleQuickAutoScan = async () => {
    try {
      const found = await api.autoScanLocalModels();
      if (found.length === 0) {
        notify(t("scanNoneFound"));
        return;
      }
      const newSources = found
        .filter(
          (d) =>
            !config.modelSources.some(
              (s) => s.type === "local" && s.path.toLowerCase() === d.path.toLowerCase()
            )
        )
        .map((d) => ({
          id: crypto.randomUUID(),
          name: d.name,
          type: "local" as const,
          path: d.path,
          url: "",
          username: "",
          password: "",
          subDirectory: "",
          readOnly: false,
        }));
      if (newSources.length > 0) {
        await handleSaveConfig({
          ...config,
          modelSources: [...config.modelSources, ...newSources],
        });
        notify(`${t("scanFound")}: ${newSources.length}`);
      }
    } catch (err) {
      notify(String(err), "error");
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#fafafa] text-zinc-900 dark:bg-[#0b0c0e] dark:text-zinc-100">
      {/* Left Sidebar */}
      <Sidebar
        activeTab={activeTab}
        sources={config.modelSources}
        activeSourceId={activeSourceId}
        categories={categories}
        activeCategory={filters.modelType}
        subdirectories={subdirectories}
        activeDirectory={activeDirectory}
        t={t}
        onSelectTab={setActiveTab}
        onSelectSource={(id) => {
          setActiveSourceId(id);
          setFilters({});
          setActiveTab("library");
        }}
        onSelectCategory={(cat) => {
          setFilters((prev) => ({ ...prev, modelType: cat }));
          setActiveTab("library");
        }}
        onSelectDirectory={(dir) => {
          setActiveDirectory(dir);
          setFilters((prev) => ({ ...prev, modelType: undefined }));
          setActiveTab("library");
        }}
        onOpenSettings={(tab = "sources") => {
          setSettingsTab(tab);
          setSettingsOpen(true);
        }}
      />

      {activeTab === "explore" ? (
        <ExploreView
          civitaiApiKey={config.civitaiApiKey}
          civitaiUsername={config.civitaiUsername}
          civitaiBookmarks={config.civitaiBookmarks}
          hfToken={config.hfToken}
          localSources={localSources}
          t={t}
          onSaveCivitaiAccount={handleSaveCivitaiAccount}
          onToggleCivitaiBookmark={handleToggleCivitaiBookmark}
          onSaveHfToken={async (token) => {
            await handleSaveConfig({ ...config, hfToken: token });
          }}
          onNotify={notify}
        />
      ) : (
        <>
          {/* Center Column */}
      <div className="flex flex-1 flex-col min-w-0">
        <Toolbar
          searchInputRef={searchInputRef}
          filters={filters}
          filterOptions={filterOptions}
          viewMode={viewMode}
          modelCount={models.length}
          loading={loading}
          canCrawl={canCrawl}
          crawlStatus={crawlStatus}
          t={t}
          onFiltersChange={setFilters}
          onViewModeChange={setViewMode}
          onRefresh={loadModels}
          onOpenCrawlModal={() => setCrawlModalOpen(true)}
        />

        {/* Main Gallery / List */}
        <main className="flex-1 overflow-y-auto p-5">
          {config.modelSources.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-zinc-200 bg-zinc-900 text-lg font-bold tracking-tighter text-white shadow-xs dark:border-zinc-800 dark:bg-white dark:text-zinc-950">
                ML
              </div>
              <h2 className="mt-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                {t("noSourcesTitle")}
              </h2>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                {t("noSourcesDesc")}
              </p>
              <div className="mt-5 flex items-center gap-2.5">
                <button
                  onClick={handleQuickAutoScan}
                  className="flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 transition-colors cursor-pointer"
                >
                  <Radar className="h-4 w-4" />
                  {t("autoScan")}
                </button>
                <button
                  onClick={() => {
                    setSettingsTab("sources");
                    setSettingsOpen(true);
                  }}
                  className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <FolderPlus className="h-4 w-4" />
                  {t("addSource")}
                </button>
              </div>
            </div>
          ) : models.length === 0 && !loading ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <Layers className="h-10 w-10 text-zinc-300 dark:text-zinc-700 stroke-[1.5]" />
              <h3 className="mt-3 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                {t("noModelsTitle")}
              </h3>
              <p className="mt-1 text-xs text-zinc-400 dark:text-zinc-500">
                {t("noModelsDesc")}
              </p>
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {models.map((model) => (
                <ModelCard
                  key={model.id}
                  model={model}
                  isLocal={activeSource?.type === "local"}
                  selected={selectedModel?.id === model.id}
                  t={t}
                  onSelect={setSelectedModel}
                  onCopyTrigger={handleCopyTrigger}
                />
              ))}
            </div>
          ) : (
            <div className="space-y-1.5 max-w-5xl mx-auto">
              {models.map((model) => (
                <ModelListRow
                  key={model.id}
                  model={model}
                  isLocal={activeSource?.type === "local"}
                  selected={selectedModel?.id === model.id}
                  t={t}
                  onSelect={setSelectedModel}
                  onCopyTrigger={handleCopyTrigger}
                />
              ))}
            </div>
          )}
        </main>
      </div>

      {/* Right Detail Drawer */}
      <DetailDrawer
        model={selectedModel}
        source={activeSource}
        t={t}
        onClose={() => setSelectedModel(null)}
        onSaved={loadModels}
        onNotify={notify}
      />
        </>
      )}

      {/* Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        config={config}
        t={t}
        onClose={() => setSettingsOpen(false)}
        onSaveConfig={handleSaveConfig}
        onNotify={notify}
      />

      {/* Civitai Crawl Modal */}
      <CrawlModal
        open={crawlModalOpen}
        status={crawlStatus}
        t={t}
        onClose={() => setCrawlModalOpen(false)}
        onStart={handleStartCrawl}
        onPause={() => api.pauseCrawl()}
        onResume={() => api.resumeCrawl()}
        onCancel={() => api.cancelCrawl()}
      />

      {/* Subtle Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 rounded-xl border px-3.5 py-2 text-xs font-medium shadow-lg backdrop-blur-md transition-all ${
            toast.type === "error"
              ? "border-red-200 bg-red-50/95 text-red-700 dark:border-red-900 dark:bg-red-950/95 dark:text-red-300"
              : "border-zinc-200 bg-white/95 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900/95 dark:text-zinc-100"
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default App;
