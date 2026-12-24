import { useEffect, useState } from "react";
import { Box, Check, Copy } from "lucide-react";
import { api } from "../api";
import type { ModelItem } from "../types";

interface ModelCardProps {
  model: ModelItem;
  isLocal: boolean;
  selected: boolean;
  t: (key: string) => string;
  onSelect: (model: ModelItem) => void;
  onCopyTrigger: (trigger: string) => void;
}

export function ModelCard({
  model,
  isLocal,
  selected,
  t,
  onSelect,
  onCopyTrigger,
}: ModelCardProps) {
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
      className={`group relative flex flex-col overflow-hidden rounded-xl border bg-white transition-all duration-150 cursor-pointer dark:bg-zinc-900/70 ${
        selected
          ? "border-zinc-900 ring-1 ring-zinc-900 dark:border-zinc-100 dark:ring-zinc-100"
          : "border-zinc-200/80 hover:border-zinc-300 hover:shadow-sm dark:border-zinc-800/80 dark:hover:border-zinc-700"
      }`}
    >
      {/* Preview Image */}
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-zinc-100 dark:bg-zinc-900">
        {imgSrc ? (
          <img
            src={imgSrc}
            alt={model.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-zinc-300 dark:text-zinc-700">
            <Box className="h-8 w-8 stroke-[1.5]" />
            <span className="text-[11px] font-medium uppercase tracking-wider">
              {model.modelType}
            </span>
          </div>
        )}

        {/* Top Badges */}
        <div className="absolute left-2 top-2 flex flex-wrap gap-1">
          <span className="rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-md">
            {model.modelType}
          </span>
          {model.baseModel && (
            <span className="rounded-md bg-white/85 px-1.5 py-0.5 text-[10px] font-medium text-zinc-800 backdrop-blur-md dark:bg-zinc-900/80 dark:text-zinc-200">
              {model.baseModel}
            </span>
          )}
        </div>

        {/* Hover Quick Copy Trigger */}
        {model.triggerWord && (
          <button
            onClick={handleCopy}
            title={t("copyTrigger")}
            className="absolute right-2 bottom-2 flex items-center gap-1 rounded-lg bg-black/70 px-2 py-1 text-[11px] font-medium text-white opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100 hover:bg-black/85 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                <span>{t("copied")}</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>{t("triggerWord")}</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Info Footer */}
      <div className="flex flex-col gap-0.5 px-3 py-2.5">
        <h3
          title={model.name}
          className="truncate text-[13px] font-medium text-zinc-900 dark:text-zinc-100"
        >
          {model.name}
        </h3>
        {model.triggerWord ? (
          <p className="truncate text-[11px] text-zinc-400 dark:text-zinc-500">
            {model.triggerWord}
          </p>
        ) : (
          <p className="truncate text-[11px] text-zinc-300 dark:text-zinc-600">
            {model.tags.slice(0, 3).join(" · ") || "—"}
          </p>
        )}
      </div>
    </div>
  );
}
