import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  FolderOpen,
  HardDrive,
  Info,
  Loader2,
  Lock,
  Plus,
  Radar,
  Sliders,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { api } from "../api";
import { formatBytes } from "../i18n";
import { PngInfoInspector } from "./PngInfoInspector";
import type {
  AppConfig,
  CacheStats,
  DiscoveredModelDir,
  ModelSource,
  SourceType,
  StorageInsights,
} from "../types";

interface SettingsModalProps {
  open: boolean;
  initialTab?: "sources" | "general" | "tools" | "cache" | "about";
  config: AppConfig;
  t: (key: string) => string;
  onClose: () => void;
  onSaveConfig: (next: AppConfig) => Promise<void>;
  onNotify: (msg: string, type?: "info" | "error") => void;
}

const emptySource = (): ModelSource => ({
  id: crypto.randomUUID(),
  name: "",
  type: "local",
  path: "",
  url: "",
  username: "",
  password: "",
  subDirectory: "",
  readOnly: false,
});

export function SettingsModal({
  open,
  initialTab = "sources",
  config,
  t,
  onClose,
  onSaveConfig,
  onNotify,
}: SettingsModalProps) {
  const [tab, setTab] = useState<"sources" | "general" | "tools" | "cache" | "about">(initialTab);
  const [draft, setDraft] = useState<AppConfig>(config);
  const [editingSource, setEditingSource] = useState<ModelSource | null>(null);
  const [testing, setTesting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [discoveredDirs, setDiscoveredDirs] = useState<DiscoveredModelDir[] | null>(null);
  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null);
  const [insights, setInsights] = useState<StorageInsights | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [comfyYaml, setComfyYaml] = useState("");
  const [appVersion, setAppVersion] = useState("2.0.0");

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setDraft(config);
      setEditingSource(null);
      api.getCacheStats().then(setCacheStats).catch(() => {});
      api.getAppVersion().then(setAppVersion).catch(() => {});
      api.generateComfyuiYaml().then(setComfyYaml).catch(() => {});
    }
  }, [open, initialTab, config]);

  if (!open) return null;

  const persist = async (next: AppConfig) => {
    setDraft(next);
    await onSaveConfig(next);
  };

  const handleBrowseDir = async () => {
    if (!editingSource) return;
    const picked = await api.pickDirectory();
    if (picked) {
      const folderName = picked.split(/[/\\]/).filter(Boolean).pop() || "Local Models";
      setEditingSource({
        ...editingSource,
        path: picked,
        name: editingSource.name || folderName,
      });
    }
  };

  const handleTestConnection = async () => {
    if (!editingSource) return;
    setTesting(true);
    try {
      const msg = await api.testSourceConnection(editingSource);
      onNotify(msg);
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setTesting(false);
    }
  };

  const handleSaveSource = async () => {
    if (!editingSource || !editingSource.name.trim()) return;
    const exists = draft.modelSources.some((s) => s.id === editingSource.id);
    const nextSources = exists
      ? draft.modelSources.map((s) => (s.id === editingSource.id ? editingSource : s))
      : [...draft.modelSources, editingSource];
    await persist({ ...draft, modelSources: nextSources });
    setEditingSource(null);
  };

  const handleDeleteSource = async (id: string) => {
    const nextSources = draft.modelSources.filter((s) => s.id !== id);
    await persist({ ...draft, modelSources: nextSources });
  };

  const handleAutoScan = async () => {
    setScanning(true);
    try {
      const found = await api.autoScanLocalModels();
      setDiscoveredDirs(found);
      if (found.length === 0) {
        onNotify(t("scanNoneFound"));
      }
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setScanning(false);
    }
  };

  const handleAddDiscovered = async (dir: DiscoveredModelDir) => {
    const already = draft.modelSources.some(
      (s) => s.type === "local" && s.path.toLowerCase() === dir.path.toLowerCase()
    );
    if (already) return;
    const newSource: ModelSource = {
      id: crypto.randomUUID(),
      name: dir.name,
      type: "local",
      path: dir.path,
      url: "",
      username: "",
      password: "",
      subDirectory: "",
      readOnly: false,
    };
    await persist({ ...draft, modelSources: [...draft.modelSources, newSource] });
  };

  const handleClearImageCache = async () => {
    await api.clearImageCache();
    api.clearMemoryImageCache();
    const stats = await api.getCacheStats();
    setCacheStats(stats);
    onNotify(t("cacheCleared"));
  };

  const handleClearMetadataCache = async () => {
    await api.clearMetadataCache();
    const stats = await api.getCacheStats();
    setCacheStats(stats);
    onNotify(t("cacheCleared"));
  };

  const handleAnalyzeStorage = async () => {
    setAnalyzing(true);
    try {
      const res = await api.analyzeStorageInsights();
      setInsights(res);
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setAnalyzing(false);
    }
  };

  const tabs = [
    { id: "sources" as const, label: t("tabSources"), icon: HardDrive },
    { id: "general" as const, label: t("tabGeneral"), icon: Sliders },
    { id: "tools" as const, label: t("tabTools"), icon: Wrench },
    { id: "cache" as const, label: t("tabCache"), icon: Database },
    { id: "about" as const, label: t("tabAbout"), icon: Info },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
      <div className="flex h-[560px] w-full max-w-2xl overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
        {/* Left Tab Nav */}
        <div className="flex w-44 shrink-0 flex-col border-r border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-zinc-800/80 dark:bg-zinc-900/40">
          <div className="px-2.5 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            {t("settings")}
          </div>
          <nav className="mt-1 space-y-0.5">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setTab(item.id);
                    setEditingSource(null);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors cursor-pointer ${
                    active
                      ? "bg-zinc-200/80 font-medium text-zinc-950 dark:bg-zinc-800 dark:text-white"
                      : "text-zinc-600 hover:bg-zinc-200/40 dark:text-zinc-400 dark:hover:bg-zinc-800/50"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right Panel */}
        <div className="flex flex-1 flex-col min-w-0">
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-zinc-200/70 px-5 dark:border-zinc-800/70">
            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              {tabs.find((x) => x.id === tab)?.label}
            </span>
            <button
              onClick={onClose}
              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {/* SOURCES TAB */}
            {tab === "sources" && !editingSource && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-zinc-500">
                    {draft.modelSources.length} {t("sources")}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleAutoScan}
                      disabled={scanning}
                      className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      {scanning ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Radar className="h-3.5 w-3.5" />
                      )}
                      {scanning ? t("scanning") : t("autoScan")}
                    </button>
                    <button
                      onClick={() => setEditingSource(emptySource())}
                      className="flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 transition-colors cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {t("addSource")}
                    </button>
                  </div>
                </div>

                {discoveredDirs && discoveredDirs.length > 0 && (
                  <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3 space-y-2 dark:border-indigo-900/50 dark:bg-indigo-950/20">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                        {t("scanFound")} ({discoveredDirs.length})
                      </span>
                      <button
                        onClick={() => setDiscoveredDirs(null)}
                        className="text-zinc-400 hover:text-zinc-600 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {discoveredDirs.map((dir) => {
                        const added = draft.modelSources.some(
                          (s) =>
                            s.type === "local" &&
                            s.path.toLowerCase() === dir.path.toLowerCase()
                        );
                        return (
                          <div
                            key={dir.path}
                            className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs dark:bg-zinc-900"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                                {dir.name}{" "}
                                <span className="text-[10px] text-zinc-400 tabular-nums">
                                  ({dir.modelCount})
                                </span>
                              </div>
                              <div className="truncate text-[10px] text-zinc-400">
                                {dir.path}
                              </div>
                            </div>
                            <button
                              disabled={added}
                              onClick={() => handleAddDiscovered(dir)}
                              className="shrink-0 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 cursor-pointer"
                            >
                              {added ? t("alreadyAdded") : t("addSource")}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  {draft.modelSources.map((src) => (
                    <div
                      key={src.id}
                      className="flex items-center justify-between rounded-xl border border-zinc-200/80 bg-zinc-50/50 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/50"
                    >
                      <div className="min-w-0 flex-1 pr-3">
                        <div className="flex items-center gap-2">
                          {src.type === "webdav" ? (
                            <Cloud className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                          ) : (
                            <HardDrive className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                          )}
                          <span className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                            {src.name}
                          </span>
                          {src.readOnly && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-zinc-200/80 px-1.5 py-0.5 text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                              <Lock className="h-2.5 w-2.5" />
                              {t("readOnly")}
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[11px] text-zinc-400 mt-0.5">
                          {src.type === "webdav" ? src.url : src.path}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => setEditingSource(src)}
                          className="rounded-lg px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-200/60 dark:text-zinc-400 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          {t("edit")}
                        </button>
                        <button
                          onClick={() => handleDeleteSource(src.id)}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* SOURCE EDITOR */}
            {tab === "sources" && editingSource && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                      {t("sourceName")}
                    </label>
                    <input
                      value={editingSource.name}
                      onChange={(e) =>
                        setEditingSource({ ...editingSource, name: e.target.value })
                      }
                      placeholder="My LoRAs"
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                      {t("sourceType")}
                    </label>
                    <select
                      value={editingSource.type}
                      onChange={(e) =>
                        setEditingSource({
                          ...editingSource,
                          type: e.target.value as SourceType,
                        })
                      }
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                    >
                      <option value="local">{t("local")}</option>
                      <option value="webdav">{t("webdav")}</option>
                    </select>
                  </div>
                </div>

                {editingSource.type === "local" ? (
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                      {t("localPath")}
                    </label>
                    <div className="flex gap-2">
                      <input
                        value={editingSource.path}
                        onChange={(e) =>
                          setEditingSource({ ...editingSource, path: e.target.value })
                        }
                        placeholder={
                          navigator.userAgent.includes("Win")
                            ? "D:/AI/Models"
                            : "~/AI/Models"
                        }
                        className="flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                      <button
                        onClick={handleBrowseDir}
                        className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900 cursor-pointer"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        {t("browse")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                        {t("webdavUrl")}
                      </label>
                      <input
                        value={editingSource.url}
                        onChange={(e) =>
                          setEditingSource({ ...editingSource, url: e.target.value })
                        }
                        placeholder="https://nas.example.com/webdav"
                        className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                          {t("username")}
                        </label>
                        <input
                          value={editingSource.username}
                          onChange={(e) =>
                            setEditingSource({ ...editingSource, username: e.target.value })
                          }
                          className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                          {t("password")}
                        </label>
                        <input
                          type="password"
                          value={editingSource.password}
                          onChange={(e) =>
                            setEditingSource({ ...editingSource, password: e.target.value })
                          }
                          className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                        {t("subDirectory")}
                      </label>
                      <input
                        value={editingSource.subDirectory}
                        onChange={(e) =>
                          setEditingSource({
                            ...editingSource,
                            subDirectory: e.target.value,
                          })
                        }
                        placeholder="/models"
                        className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                    </div>
                  </>
                )}

                <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={editingSource.readOnly}
                    onChange={(e) =>
                      setEditingSource({ ...editingSource, readOnly: e.target.checked })
                    }
                    className="rounded border-zinc-300 dark:border-zinc-700"
                  />
                  {t("readOnlyMode")}
                </label>

                <div className="flex items-center justify-between pt-2">
                  <button
                    onClick={handleTestConnection}
                    disabled={testing}
                    className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {t("testConnection")}
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setEditingSource(null)}
                      className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-400 cursor-pointer"
                    >
                      {t("cancel")}
                    </button>
                    <button
                      onClick={handleSaveSource}
                      className="rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 cursor-pointer"
                    >
                      {t("save")}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* GENERAL TAB */}
            {tab === "general" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                      {t("theme")}
                    </label>
                    <select
                      value={draft.theme}
                      onChange={(e) =>
                        persist({
                          ...draft,
                          theme: e.target.value as AppConfig["theme"],
                        })
                      }
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                    >
                      <option value="system">{t("themeSystem")}</option>
                      <option value="light">{t("themeLight")}</option>
                      <option value="dark">{t("themeDark")}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                      {t("language")}
                    </label>
                    <select
                      value={draft.locale}
                      onChange={(e) =>
                        persist({
                          ...draft,
                          locale: e.target.value as AppConfig["locale"],
                        })
                      }
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                    >
                      <option value="zh-CN">简体中文</option>
                      <option value="en-US">English</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.showSubdirectoryModels}
                    onChange={(e) =>
                      persist({ ...draft, showSubdirectoryModels: e.target.checked })
                    }
                  />
                  {t("showSubdirectoryModels")}
                </label>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                    {t("supportedExtensions")}
                  </label>
                  <input
                    value={draft.supportedExtensions.join(", ")}
                    onChange={(e) => {
                      const exts = e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean);
                      setDraft({ ...draft, supportedExtensions: exts });
                    }}
                    onBlur={() => persist(draft)}
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                    {t("blockedTags")}
                  </label>
                  <input
                    value={draft.blockedTags.join(", ")}
                    onChange={(e) => {
                      const tags = e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean);
                      setDraft({ ...draft, blockedTags: tags });
                    }}
                    onBlur={() => persist(draft)}
                    placeholder="nsfw, ..."
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>
            )}

            {/* TOOLS TAB */}
            {tab === "tools" && (
              <div className="space-y-5">
                <PngInfoInspector t={t} />

                {/* Storage & Duplicate Finder */}
                <div className="space-y-3 border-t border-zinc-200/70 pt-4 dark:border-zinc-800/70">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {t("storageAnalysis")}
                    </span>
                    <button
                      onClick={handleAnalyzeStorage}
                      disabled={analyzing}
                      className="flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-950 cursor-pointer"
                    >
                      {analyzing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {t("runAnalysis")}
                    </button>
                  </div>

                  {insights && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-2.5">
                        <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/60 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
                          <div className="text-[10px] text-zinc-400">{t("totalSpace")}</div>
                          <div className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                            {formatBytes(insights.totalBytes)}
                          </div>
                        </div>
                        <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/60 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
                          <div className="text-[10px] text-zinc-400">{t("duplicateGroups")}</div>
                          <div className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                            {insights.duplicates.length}
                          </div>
                        </div>
                        <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/60 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
                          <div className="text-[10px] text-zinc-400">{t("wastedSpace")}</div>
                          <div className="mt-0.5 text-sm font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                            {formatBytes(insights.wastedBytes)}
                          </div>
                        </div>
                      </div>

                      {/* Category Bars */}
                      {insights.byCategory.length > 0 && (
                        <div className="space-y-1.5">
                          {insights.byCategory.map((c) => {
                            const pct =
                              insights.totalBytes > 0
                                ? Math.max(2, Math.round((c.bytes / insights.totalBytes) * 100))
                                : 0;
                            return (
                              <div key={c.category} className="space-y-1">
                                <div className="flex justify-between text-[11px]">
                                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                                    {c.category} ({c.count})
                                  </span>
                                  <span className="tabular-nums text-zinc-400">
                                    {formatBytes(c.bytes)}
                                  </span>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                                  <div
                                    className="h-full rounded-full bg-zinc-900 dark:bg-zinc-200"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Duplicates List */}
                      {insights.duplicates.length === 0 ? (
                        <p className="text-xs text-zinc-400">{t("noDuplicates")}</p>
                      ) : (
                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                          {insights.duplicates.map((grp) => (
                            <div
                              key={grp.hash}
                              className="rounded-lg border border-amber-200/80 bg-amber-50/50 p-2 text-[11px] dark:border-amber-900/50 dark:bg-amber-950/20"
                            >
                              <div className="font-medium text-amber-800 dark:text-amber-300 mb-1">
                                {formatBytes(grp.size)} × {grp.files.length}
                              </div>
                              {grp.files.map((f) => (
                                <div key={f} className="truncate text-zinc-600 dark:text-zinc-400">
                                  {f}
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* ComfyUI Shared Model Paths YAML */}
                <div className="space-y-2 border-t border-zinc-200/70 pt-4 dark:border-zinc-800/70">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {t("comfyuiShare")}
                    </span>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(comfyYaml);
                        onNotify(t("copied"));
                      }}
                      className="flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 cursor-pointer"
                    >
                      <Copy className="h-3 w-3" />
                      {t("copyYaml")}
                    </button>
                  </div>
                  <pre className="max-h-36 overflow-auto rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 text-[11px] text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                    {comfyYaml}
                  </pre>
                </div>
              </div>
            )}

            {/* CACHE TAB */}
            {tab === "cache" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/60 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                    <div className="text-[11px] text-zinc-400">{t("metadataCacheEntries")}</div>
                    <div className="mt-1 text-lg font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                      {cacheStats?.metadataEntries ?? 0}
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/60 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                    <div className="text-[11px] text-zinc-400">{t("imageCacheSize")}</div>
                    <div className="mt-1 text-lg font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                      {formatBytes(cacheStats?.imageCacheBytes ?? 0)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    onClick={handleClearImageCache}
                    className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900 cursor-pointer"
                  >
                    {t("clearImageCache")}
                  </button>
                  <button
                    onClick={handleClearMetadataCache}
                    className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900 cursor-pointer"
                  >
                    {t("clearMetadataCache")}
                  </button>
                </div>
              </div>
            )}

            {/* ABOUT TAB */}
            {tab === "about" && (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-900 text-base font-bold tracking-tighter text-white dark:bg-white dark:text-zinc-950 shadow-sm">
                  ML
                </div>
                <h3 className="mt-3 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  ModelLens
                </h3>
                <span className="mt-0.5 text-xs text-zinc-400">v{appVersion}</span>
                <p className="mt-3 max-w-sm text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {t("aboutDesc")}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
