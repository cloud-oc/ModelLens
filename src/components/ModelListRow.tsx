import { useEffect, useState } from "react";
import { Box, Check, Copy } from "lucide-react";
import { api } from "../api";
import { formatBytes } from "../i18n";
import type { ModelItem } from "../types";

interface ModelListRowProps {
  model: ModelItem;
  isLocal: boolean;
  selected: boolean;
  t: (key: string) => string;
  onSelect: (model: ModelItem) => void;
  onCopyTrigger: (trigger: string) => void;
}

export function ModelListRow({
  model,
  isLocal,
  selected,
  t,
  onSelect,
  onCopyTrigger,
}: ModelListRowProps) {
  const [imgSrc, setImgSrc] = useState<string>(() =>
    isLocal && model.image ? api.getLocalImageSrc(model.image) : ""
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!model.image) {
      setImgSrc("");
      return;
    }
    if (isLocal) {
      setImgSrc(api.getLocalImageSrc(model.image));
      return;
    }
    let active = true;
    api
      .getModelImage(model.sourceId, model.image, false)
      .then((url) => {
        if (active) setImgSrc(url);
      })
      .catch(() => {
        if (active) setImgSrc("");
      });
    return () => {
      active = false;
    };
  }, [model.sourceId, model.image, isLocal]);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!model.triggerWord) return;
    onCopyTrigger(model.triggerWord);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div
      onClick={() => onSelect(model)}
      className={`group flex items-center gap-3.5 rounded-xl border px-3 py-2 transition-colors cursor-pointer ${
        selected
          ? "border-zinc-900 bg-zinc-50 dark:border-zinc-200 dark:bg-zinc-900"
          : "border-zinc-200/70 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-zinc-800/70 dark:bg-zinc-900/40 dark:hover:border-zinc-700 dark:hover:bg-zinc-900/80"
      }`}
    >
      {/* Thumbnail */}
      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center">
        {imgSrc ? (
          <img src={imgSrc} alt={model.name} className="h-full w-full object-cover" />
        ) : (
          <Box className="h-4 w-4 text-zinc-400" />
        )}
      </div>

      {/* Name + Trigger */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13px] font-medium text-zinc-900 dark:text-zinc-100">
            {model.name}
          </span>
          <span className="shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
            {model.modelType}
          </span>
          {model.baseModel && (
            <span className="shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              {model.baseModel}
            </span>
          )}
        </div>
        <p className="truncate text-xs text-zinc-400 dark:text-zinc-500 mt-0.5">
          {model.triggerWord || model.tags.join(", ") || model.file}
        </p>
      </div>

      {/* Size */}
      <span className="hidden sm:inline-block shrink-0 text-xs text-zinc-400 dark:text-zinc-500 tabular-nums w-20 text-right">
        {formatBytes(model.size)}
      </span>

      {/* Quick Copy Trigger */}
      {model.triggerWord && (
        <button
          onClick={handleCopy}
          title={t("copyTrigger")}
          className="flex h-7 items-center gap-1 rounded-lg border border-zinc-200 px-2 text-[11px] text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
        >
          {copied ? (
            <Check className="h-3 w-3 text-emerald-500" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
        </button>
      )}
    </div>
  );
}
