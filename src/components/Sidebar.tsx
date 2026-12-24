import {
  Cloud,
  Compass,
  Folder,
  FolderOpen,
  HardDrive,
  Library,
  Lock,
  Plus,
  Settings,
  Sparkles,
  Sun,
  Moon,
  Monitor,
  Languages,
} from "lucide-react";
import type { ModelSource, SubdirectoryItem } from "../types";

export type MainTab = "library" | "explore" | "huggingface";

interface SidebarProps {
  activeTab: MainTab;
  sources: ModelSource[];
  activeSourceId: string | null;
  subdirectories: SubdirectoryItem[];
  activeDirectory: string | null;
  theme: "system" | "light" | "dark";
  locale: "zh-CN" | "en-US";
  t: (key: string) => string;
  onSelectTab: (tab: MainTab) => void;
  onSelectSource: (id: string) => void;
  onSelectDirectory: (dir: string | null) => void;
  onOpenSettings: (tab?: "sources" | "general" | "cache" | "about") => void;
  onCycleTheme: () => void;
  onToggleLocale: () => void;
}

export function Sidebar({
  activeTab,
  sources,
  activeSourceId,
  subdirectories,
  activeDirectory,
  theme,
  locale,
  t,
  onSelectTab,
  onSelectSource,
  onSelectDirectory,
  onOpenSettings,
  onCycleTheme,
  onToggleLocale,
}: SidebarProps) {
  const ThemeIcon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-zinc-200/80 bg-zinc-50/70 dark:border-zinc-800/80 dark:bg-zinc-950/60 select-none">
      {/* Brand Header */}
      <div className="flex h-14 items-center gap-2.5 px-4 border-b border-zinc-200/60 dark:border-zinc-800/60">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900 text-[11px] font-bold tracking-tighter text-white dark:bg-white dark:text-zinc-950 shadow-xs">
          ML
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 leading-none">
            {t("appName")}
          </span>
          <span className="text-[10px] text-zinc-400 dark:text-zinc-500 mt-0.5 leading-none">
            v2.0
          </span>
        </div>
      </div>

      {/* Top-Level Tab Switcher */}
      <div className="px-2.5 pt-3 pb-1 space-y-1">
        <button
          onClick={() => onSelectTab("library")}
          className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all cursor-pointer ${
            activeTab === "library"
              ? "bg-zinc-900 text-white shadow-xs dark:bg-white dark:text-zinc-950"
              : "text-zinc-600 hover:bg-zinc-200/50 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-200"
          }`}
        >
          <Library className="h-3.5 w-3.5" />
          {t("navLibrary")}
        </button>
        <button
          onClick={() => onSelectTab("explore")}
          className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all cursor-pointer ${
            activeTab === "explore"
              ? "bg-zinc-900 text-white shadow-xs dark:bg-white dark:text-zinc-950"
              : "text-zinc-600 hover:bg-zinc-200/50 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-200"
          }`}
        >
          <Compass className="h-3.5 w-3.5" />
          {t("navExplore")}
        </button>
        <button
          onClick={() => onSelectTab("huggingface")}
          className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all cursor-pointer ${
            activeTab === "huggingface"
              ? "bg-zinc-900 text-white shadow-xs dark:bg-white dark:text-zinc-950"
              : "text-zinc-600 hover:bg-zinc-200/50 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-200"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {t("navHuggingFace")}
        </button>
      </div>

      {/* Scrollable Navigation */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2.5 space-y-5">
        {/* Data Sources Section */}
        <div>
          <div className="flex items-center justify-between px-2 mb-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              {t("sources")}
            </span>
            <button
              onClick={() => onOpenSettings("sources")}
              title={t("addSource")}
              className="rounded-md p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {sources.length === 0 ? (
            <button
              onClick={() => onOpenSettings("sources")}
              className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 py-2.5 text-xs text-zinc-500 hover:border-zinc-400 hover:text-zinc-800 dark:hover:border-zinc-500 dark:hover:text-zinc-200 transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              {t("addSource")}
            </button>
          ) : (
            <div className="space-y-0.5">
              {sources.map((src) => {
                const active = src.id === activeSourceId;
                const Icon = src.type === "webdav" ? Cloud : HardDrive;
                return (
                  <button
                    key={src.id}
                    onClick={() => onSelectSource(src.id)}
                    className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors cursor-pointer ${
                      active
                        ? "bg-zinc-200/80 text-zinc-950 font-medium dark:bg-zinc-800/90 dark:text-white"
                        : "text-zinc-600 hover:bg-zinc-200/40 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/40 dark:hover:text-zinc-200"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 opacity-75" />
                    <span className="truncate flex-1">{src.name}</span>
                    {src.readOnly && (
                      <span title={t("readOnly")} className="shrink-0 text-zinc-400 dark:text-zinc-500">
                        <Lock className="h-3 w-3" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Subdirectories Section */}
        {activeSourceId && (
          <div>
            <div className="px-2 mb-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                {t("folders")}
              </span>
            </div>
            <div className="space-y-0.5">
              <button
                onClick={() => onSelectDirectory(null)}
                className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors cursor-pointer ${
                  activeDirectory === null
                    ? "bg-zinc-200/80 text-zinc-950 font-medium dark:bg-zinc-800/90 dark:text-white"
                    : "text-zinc-600 hover:bg-zinc-200/40 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/40 dark:hover:text-zinc-200"
                }`}
              >
                <FolderOpen className="h-3.5 w-3.5 shrink-0 opacity-75" />
                <span className="truncate">{t("allModels")}</span>
              </button>

              {subdirectories.map((dir) => {
                const active = activeDirectory === dir.path;
                return (
                  <button
                    key={dir.path}
                    onClick={() => onSelectDirectory(dir.path)}
                    className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors cursor-pointer ${
                      active
                        ? "bg-zinc-200/80 text-zinc-950 font-medium dark:bg-zinc-800/90 dark:text-white"
                        : "text-zinc-600 hover:bg-zinc-200/40 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/40 dark:hover:text-zinc-200"
                    }`}
                  >
                    <Folder className="h-3.5 w-3.5 shrink-0 opacity-65" />
                    <span className="truncate">{dir.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex items-center justify-between border-t border-zinc-200/60 dark:border-zinc-800/60 px-3 py-2.5">
        <button
          onClick={() => onOpenSettings("general")}
          className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 transition-colors cursor-pointer"
        >
          <Settings className="h-3.5 w-3.5" />
          <span>{t("settings")}</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            onClick={onToggleLocale}
            title={locale === "zh-CN" ? "Switch to English" : "切换为简体中文"}
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 transition-colors cursor-pointer"
          >
            <Languages className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onCycleTheme}
            title={t("theme")}
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 transition-colors cursor-pointer"
          >
            <ThemeIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}
