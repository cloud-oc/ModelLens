import { Pause, Play, Sparkles, Square, X } from "lucide-react";
import type { CrawlStatus } from "../types";

interface CrawlModalProps {
  open: boolean;
  status: CrawlStatus;
  t: (key: string) => string;
  onClose: () => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
}

export function CrawlModal({
  open,
  status,
  t,
  onClose,
  onStart,
  onPause,
  onResume,
  onCancel,
}: CrawlModalProps) {
  if (!open) return null;

  const isRunning = status.state === "running";
  const isPaused = status.state === "paused";
  const isActive = isRunning || isPaused;
  const percent =
    status.total > 0 ? Math.round((status.processed / status.total) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
      <div className="flex w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
        {/* Header */}
        <div className="flex h-12 items-center justify-between border-b border-zinc-200/70 px-5 dark:border-zinc-800/70">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-500" />
            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              {t("crawlTitle")}
            </span>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {status.state === "idle" ? (
            <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              {t("crawlIdle")}
            </p>
          ) : (
            <>
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="truncate font-medium text-zinc-700 dark:text-zinc-200 max-w-[300px]">
                    {status.currentFile || status.state.toUpperCase()}
                  </span>
                  <span className="tabular-nums text-zinc-400">
                    {status.processed} / {status.total} ({percent}%)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-zinc-50 py-2 dark:bg-zinc-900">
                  <div className="text-[10px] text-zinc-400">{t("succeeded")}</div>
                  <div className="text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {status.succeeded}
                  </div>
                </div>
                <div className="rounded-lg bg-zinc-50 py-2 dark:bg-zinc-900">
                  <div className="text-[10px] text-zinc-400">{t("skipped")}</div>
                  <div className="text-sm font-semibold tabular-nums text-zinc-600 dark:text-zinc-300">
                    {status.skipped}
                  </div>
                </div>
                <div className="rounded-lg bg-zinc-50 py-2 dark:bg-zinc-900">
                  <div className="text-[10px] text-zinc-400">{t("failed")}</div>
                  <div className="text-sm font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                    {status.failed}
                  </div>
                </div>
              </div>

              {status.logs.length > 0 && (
                <div className="max-h-44 overflow-y-auto rounded-xl border border-zinc-200/70 bg-zinc-50/70 p-2.5 space-y-1 dark:border-zinc-800 dark:bg-zinc-900/60">
                  {status.logs.slice(-30).map((log, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="truncate text-zinc-700 dark:text-zinc-300">
                        {log.modelName}
                      </span>
                      <span
                        className={`shrink-0 ${
                          log.status === "success"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : log.status === "skipped"
                            ? "text-zinc-400"
                            : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {log.message}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex items-center justify-end gap-2 border-t border-zinc-200/70 px-5 py-3 dark:border-zinc-800/70">
          {!isActive ? (
            <button
              onClick={onStart}
              className="flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {t("startCrawl")}
            </button>
          ) : (
            <>
              {isRunning ? (
                <button
                  onClick={onPause}
                  className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 cursor-pointer"
                >
                  <Pause className="h-3.5 w-3.5" />
                  {t("pause")}
                </button>
              ) : (
                <button
                  onClick={onResume}
                  className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  {t("resume")}
                </button>
              )}
              <button
                onClick={onCancel}
                className="flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
              >
                <Square className="h-3.5 w-3.5" />
                {t("stop")}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
