import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Heart,
  Star,
  X,
} from "lucide-react";
import { api } from "../api";
import { formatBytes } from "../i18n";
import type { CivitaiModelSummary, ModelSource } from "../types";

interface CivitaiDetailDrawerProps {
  model: CivitaiModelSummary | null;
  localSources: ModelSource[];
  isBookmarked: boolean;
  t: (key: string) => string;
  onClose: () => void;
  onToggleBookmark: (model: CivitaiModelSummary) => void;
  onNotify: (msg: string, type?: "info" | "error") => void;
}

export function CivitaiDetailDrawer({
  model,
  localSources,
  isBookmarked,
  t,
  onClose,
  onToggleBookmark,
  onNotify,
}: CivitaiDetailDrawerProps) {
  const [selectedVerIdx, setSelectedVerIdx] = useState(0);
  const [selectedImgIdx, setSelectedImgIdx] = useState(0);
  const [targetDir, setTargetDir] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSelectedVerIdx(0);
    setSelectedImgIdx(0);
  }, [model?.id]);

  useEffect(() => {
    if (!targetDir && localSources.length > 0) {
      setTargetDir(localSources[0].path);
    }
  }, [localSources, targetDir]);

  if (!model) return null;

  const version = model.versions[selectedVerIdx] || model.versions[0];
  const images = version?.images?.length ? version.images : model.previewUrl ? [model.previewUrl] : [];
  const activeImg = images[selectedImgIdx] || images[0] || "";
  const primaryFile = version?.files?.find((f) => f.primary) || version?.files?.[0];
  const triggerWord = version?.trainedWords?.join(", ") || "";

  const handleCopyTrigger = () => {
    if (!triggerWord) return;
    navigator.clipboard.writeText(triggerWord);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleBrowse = async () => {
    const picked = await api.pickDirectory();
    if (picked) setTargetDir(picked);
  };

  const handleDownload = async () => {
    if (!version || !primaryFile) return;
    let dir = targetDir;
    if (!dir) {
      const picked = await api.pickDirectory();
      if (!picked) return;
      dir = picked;
      setTargetDir(picked);
    }
    try {
      await api.civitaiDownloadModel({
        modelId: model.id,
        versionId: version.id,
        modelName: model.name,
        modelType: model.modelType,
        baseModel: version.baseModel || model.baseModel,
        triggerWord,
        description: model.description,
        tags: model.tags,
        previewUrl: activeImg,
        fileName: primaryFile.name,
        downloadUrl: primaryFile.downloadUrl || version.downloadUrl,
        targetDir: dir,
      });
      onNotify(`${t("civitaiDownloadStarted")}: ${primaryFile.name}`);
    } catch (err) {
      onNotify(String(err), "error");
    }
  };

  return (
    <aside className="absolute inset-y-0 right-0 z-30 flex h-full w-full max-w-[420px] flex-col border-l border-zinc-200/80 bg-white shadow-xl dark:border-zinc-800/80 dark:bg-zinc-950 xl:relative xl:inset-auto xl:z-0 xl:w-[420px] xl:shrink-0 xl:shadow-none">
      {/* Header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200/70 px-4 dark:border-zinc-800/70">
        <div className="min-w-0 pr-2">
          <h2 className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {model.name}
          </h2>
          <p className="text-[11px] text-zinc-400 truncate">by {model.creator}</p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => onToggleBookmark(model)}
            className={`rounded-lg p-1.5 transition-colors cursor-pointer ${
              isBookmarked
                ? "text-rose-500 bg-rose-50 dark:bg-rose-950/40"
                : "text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
            }`}
          >
            <Heart className={`h-4 w-4 ${isBookmarked ? "fill-current" : ""}`} />
          </button>
          <button
            onClick={() => api.openExternalUrl(`https://civitai.com/models/${model.id}`)}
            title={t("openCivitai")}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
          >
            <ExternalLink className="h-4 w-4" />
          </button>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Main Image + Thumbnails */}
        {activeImg && (
          <div className="space-y-2">
            <div className="overflow-hidden rounded-xl border border-zinc-200/70 bg-zinc-100 dark:border-zinc-800/70 dark:bg-zinc-900 aspect-[4/3] flex items-center justify-center">
              <img
                src={activeImg}
                alt={model.name}
                className="h-full w-full object-contain"
              />
            </div>
            {images.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {images.map((img, i) => (
                  <button
                    key={i}
                    onClick={() => setSelectedImgIdx(i)}
                    className={`h-12 w-12 shrink-0 overflow-hidden rounded-lg border transition-all cursor-pointer ${
                      i === selectedImgIdx
                        ? "border-zinc-900 ring-1 ring-zinc-900 dark:border-white dark:ring-white"
                        : "border-zinc-200 opacity-70 hover:opacity-100 dark:border-zinc-800"
                    }`}
                  >
                    <img src={img} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
          <div className="min-w-0 text-center">
            <span className="flex items-center justify-center gap-1 text-[10px] text-zinc-400">
              <Download className="h-3 w-3" />
              {t("civitaiDownloadsCount")}
            </span>
            <span className="mt-1 block truncate text-xs font-medium tabular-nums text-zinc-800 dark:text-zinc-200">
              {model.downloadCount.toLocaleString()}
            </span>
          </div>
          <div className="min-w-0 text-center">
            <span className="flex items-center justify-center gap-1 text-[10px] text-zinc-400">
              <Heart className="h-3 w-3" />
              {t("civitaiLikesCount")}
            </span>
            <span className="mt-1 block truncate text-xs font-medium tabular-nums text-zinc-800 dark:text-zinc-200">
              {model.thumbsUpCount.toLocaleString()}
            </span>
          </div>
          <div className="min-w-0 text-center">
            <span className="flex items-center justify-center gap-1 text-[10px] text-zinc-400">
              <Star className="h-3 w-3" />
              {t("civitaiRating")}
            </span>
            <span className="mt-1 block truncate text-xs font-medium tabular-nums text-zinc-800 dark:text-zinc-200">
              {model.rating > 0 ? model.rating.toFixed(1) : "—"}
            </span>
          </div>
        </div>

        {/* Version Selector */}
        {model.versions.length > 0 && (
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wider text-zinc-400 mb-1.5">
              {t("civitaiVersion")}
            </label>
            <select
              value={selectedVerIdx}
              onChange={(e) => {
                setSelectedVerIdx(Number(e.target.value));
                setSelectedImgIdx(0);
              }}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            >
              {model.versions.map((ver, idx) => (
                <option key={ver.id} value={idx}>
                  {ver.name} {ver.baseModel ? `(${ver.baseModel})` : ""}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Download Box */}
        {primaryFile && (
          <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 space-y-2.5 dark:border-zinc-800 dark:bg-zinc-900/50">
            <div className="flex items-center justify-between text-xs">
              <span className="truncate font-medium text-zinc-800 dark:text-zinc-200 pr-2">
                {primaryFile.name}
              </span>
              <span className="shrink-0 tabular-nums text-zinc-400">
                {formatBytes(primaryFile.sizeKb * 1024)}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {localSources.length > 0 ? (
                <select
                  value={targetDir}
                  onChange={(e) => setTargetDir(e.target.value)}
                  className="flex-1 min-w-0 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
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
                  className="flex-1 min-w-0 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                />
              )}
              <button
                onClick={handleBrowse}
                title={t("browse")}
                className="rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 cursor-pointer"
              >
                <FolderOpen className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              onClick={handleDownload}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              {t("civitaiDownload")}
            </button>
          </div>
        )}

        {/* Trigger Words */}
        {triggerWord && (
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                {t("triggerWord")}
              </span>
              <button
                onClick={handleCopyTrigger}
                className="flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                {copied ? t("copied") : t("copyTrigger")}
              </button>
            </div>
            <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/70 px-3 py-2 text-xs text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-200 break-words">
              {triggerWord}
            </div>
          </div>
        )}

        {/* Tags */}
        {model.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {model.tags.slice(0, 12).map((tag) => (
              <span
                key={tag}
                className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* Description */}
        {model.description && (
          <div>
            <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-400 mb-1">
              {t("description")}
            </span>
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap break-words">
              {model.description}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
