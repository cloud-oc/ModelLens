import {
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { CrawlStatus, FilterOptions, ModelFilters } from "../types";
import type { RefObject } from "react";

interface ToolbarProps {
  searchInputRef: RefObject<HTMLInputElement | null>;
  filters: ModelFilters;
  filterOptions: FilterOptions;
  viewMode: "grid" | "list";
  modelCount: number;
  loading: boolean;
  canCrawl: boolean;
  crawlStatus: CrawlStatus;
  t: (key: string) => string;
  onFiltersChange: (next: ModelFilters) => void;
  onViewModeChange: (mode: "grid" | "list") => void;
  onRefresh: () => void;
  onOpenCrawlModal: () => void;
}

export function Toolbar({
  searchInputRef,
  filters,
  filterOptions,
  viewMode,
  modelCount,
  loading,
  canCrawl,
  crawlStatus,
  t,
  onFiltersChange,
  onViewModeChange,
  onRefresh,
  onOpenCrawlModal,
}: ToolbarProps) {
  const hasActiveFilters = Boolean(
    filters.search || filters.modelType || filters.baseModel || filters.tag
  );
  const isCrawling = crawlStatus.state === "running" || crawlStatus.state === "paused";

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-200/80 bg-white/80 px-5 backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-950/80">
      {/* Search + Filters */}
      <div className="flex flex-1 items-center gap-2 min-w-0">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            ref={searchInputRef}
            type="text"
            value={filters.search || ""}
            onChange={(e) => onFiltersChange({ ...filters, search: e.target.value })}
            placeholder={t("searchPlaceholder")}
            className="h-8 w-full rounded-lg border border-zinc-200 bg-zinc-50/80 pl-8 pr-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-100 dark:focus:border-zinc-600 dark:focus:bg-zinc-900 transition-colors"
          />
          {filters.search ? (
            <button
              onClick={() => onFiltersChange({ ...filters, search: "" })}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-zinc-200 bg-white px-1 text-[10px] font-medium text-zinc-400 dark:border-zinc-700 dark:bg-zinc-800">
              {navigator.userAgent.includes("Mac") ? "⌘K" : "Ctrl K"}
            </kbd>
          )}
        </div>

        {/* Model Type Select */}
        <select
          value={filters.modelType || ""}
          onChange={(e) =>
            onFiltersChange({ ...filters, modelType: e.target.value || undefined })
          }
          className="h-8 rounded-lg border border-zinc-200 bg-zinc-50/80 px-2.5 text-xs text-zinc-700 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-300 cursor-pointer"
        >
          <option value="">{t("allTypes")}</option>
          {filterOptions.modelTypes.map((mt) => (
            <option key={mt} value={mt}>
              {mt}
            </option>
          ))}
        </select>

        {/* Base Model Select */}
        {filterOptions.baseModels.length > 0 && (
          <select
            value={filters.baseModel || ""}
            onChange={(e) =>
              onFiltersChange({ ...filters, baseModel: e.target.value || undefined })
            }
            className="h-8 rounded-lg border border-zinc-200 bg-zinc-50/80 px-2.5 text-xs text-zinc-700 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-300 cursor-pointer max-w-[140px]"
          >
            <option value="">{t("allBaseModels")}</option>
            {filterOptions.baseModels.map((bm) => (
              <option key={bm} value={bm}>
                {bm}
              </option>
            ))}
          </select>
        )}

        {hasActiveFilters && (
          <button
            onClick={() => onFiltersChange({})}
            className="h-8 rounded-lg px-2 text-xs text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 transition-colors cursor-pointer"
          >
            {t("clearFilters")}
          </button>
        )}
      </div>

      {/* Right Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-xs text-zinc-400 dark:text-zinc-500 tabular-nums mr-1">
          {modelCount} {t("modelsCount")}
        </span>

        {canCrawl && (
          <button
            onClick={onOpenCrawlModal}
            className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
              isCrawling
                ? "border-indigo-500/40 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            }`}
          >
            <Sparkles className={`h-3.5 w-3.5 ${isCrawling ? "animate-pulse" : ""}`} />
            <span>
              {isCrawling
                ? `${crawlStatus.processed}/${crawlStatus.total}`
                : t("civitaiSync")}
            </span>
          </button>
        )}

        <button
          onClick={onRefresh}
          title={t("refresh")}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 transition-colors cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>

        {/* View Mode Switcher */}
        <div className="flex items-center rounded-lg border border-zinc-200 bg-zinc-100/80 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
          <button
            onClick={() => onViewModeChange("grid")}
            title={t("gridView")}
            className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
              viewMode === "grid"
                ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-white"
                : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => onViewModeChange("list")}
            title={t("listView")}
            className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
              viewMode === "list"
                ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-white"
                : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            <List className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
