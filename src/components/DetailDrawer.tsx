import { useEffect, useState } from "react";
import {
  ArrowUpCircle,
  Box,
  Check,
  Copy,
  Cpu,
  ExternalLink,
  Lock,
  Pencil,
  Save,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../api";
import { formatBytes } from "../i18n";
import type { CivitaiUpdateInfo, ModelItem, ModelSource, SafetensorsInfo } from "../types";

interface DetailDrawerProps {
  model: ModelItem | null;
  source: ModelSource | null;
  t: (key: string) => string;
  onClose: () => void;
  onSaved: () => void;
  onNotify: (msg: string, type?: "info" | "error") => void;
}

export function DetailDrawer({
  model,
  source,
  t,
  onClose,
  onSaved,
  onNotify,
}: DetailDrawerProps) {
  const [imgSrc, setImgSrc] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [copiedTrigger, setCopiedTrigger] = useState(false);
  const [stInfo, setStInfo] = useState<SafetensorsInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<CivitaiUpdateInfo | null>(null);

  // Edit fields
  const [modelType, setModelType] = useState("");
  const [baseModel, setBaseModel] = useState("");
  const [triggerWord, setTriggerWord] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (!model) return;
    setEditing(false);
    setStInfo(null);
    setUpdateInfo(null);
    setModelType(model.modelType);
    setBaseModel(model.baseModel);
    setTriggerWord(model.triggerWord);
    setTagsText(model.tags.join(", "));
    setDescription(model.description);

    // Inspect .safetensors embedded header automatically for local files
    if (
      source?.type === "local" &&
      model.file.toLowerCase().endsWith(".safetensors")
    ) {
      api
        .inspectSafetensorsHeader(model.file)
        .then((info) => {
          const hasAny =
            info.architecture ||
            info.baseModel ||
            info.networkDim ||
            info.resolution ||
            info.topTags.length > 0;
          if (hasAny) setStInfo(info);
        })
        .catch(() => {});
    }

    if (model.image) {
      if (source?.type === "local") {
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
    } else {
      setImgSrc("");
    }
  }, [model, source?.type]);

  if (!model) return null;

  const isReadOnly = source?.readOnly ?? false;
  const canCivitaiSync = source?.type === "local" && !isReadOnly;
  const civitaiModelId = Number(model.rawJson?.modelId || 0);
  const civitaiVersionId = Number(model.rawJson?.modelVersionId || 0);

  const handleCheckUpdate = async () => {
    if (!civitaiModelId) return;
    setCheckingUpdate(true);
    try {
      const info = await api.checkCivitaiUpdate(civitaiModelId, civitaiVersionId);
      setUpdateInfo(info);
      if (!info.hasUpdate) {
        onNotify(t("upToDate"));
      }
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleCopyTrigger = () => {
    if (!model.triggerWord) return;
    navigator.clipboard.writeText(model.triggerWord);
    setCopiedTrigger(true);
    setTimeout(() => setCopiedTrigger(false), 1500);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const tags = tagsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await api.saveModelMetadata({
        sourceId: model.sourceId,
        file: model.file,
        jsonPath: model.jsonPath,
        modelType: modelType.trim() || model.modelType,
        baseModel: baseModel.trim(),
        triggerWord: triggerWord.trim(),
        description,
        tags,
        rawJson: model.rawJson,
      });
      setEditing(false);
      onNotify(t("savedSuccess"));
      onSaved();
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleCivitaiSync = async () => {
    setSyncing(true);
    try {
      await api.syncModelCivitai(model.sourceId, model.file);
      onNotify(t("syncSuccess"));
      onSaved();
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setSyncing(false);
    }
  };

  return (
    <aside className="flex h-full w-96 shrink-0 flex-col border-l border-zinc-200/80 bg-white dark:border-zinc-800/80 dark:bg-zinc-950">
      {/* Header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200/70 px-4 dark:border-zinc-800/70">
        <h2
          title={model.name}
          className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100 pr-2"
        >
          {model.name}
        </h2>
        <button
          onClick={onClose}
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Preview Image */}
        <div className="overflow-hidden rounded-xl border border-zinc-200/70 bg-zinc-100 dark:border-zinc-800/70 dark:bg-zinc-900 aspect-[4/3] flex items-center justify-center">
          {imgSrc ? (
            <img
              src={imgSrc}
              alt={model.name}
              className="h-full w-full object-contain"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 text-zinc-300 dark:text-zinc-700">
              <Box className="h-10 w-10 stroke-[1.5]" />
              <span className="text-xs uppercase tracking-wider">{model.modelType}</span>
            </div>
          )}
        </div>

        {/* Action Row */}
        <div className="flex flex-wrap items-center gap-2">
          {!isReadOnly && !editing && (
            <button
              onClick={() => setEditing(true)}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              {t("editMetadata")}
            </button>
          )}

          {canCivitaiSync && !editing && (
            <button
              onClick={handleCivitaiSync}
              disabled={syncing}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <Sparkles className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? t("syncing") : t("civitaiSync")}
            </button>
          )}

          {model.fromUrl && (
            <button
              onClick={() => api.openExternalUrl(model.fromUrl!)}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t("openCivitai")}
            </button>
          )}

          {civitaiModelId > 0 && !editing && (
            <button
              onClick={handleCheckUpdate}
              disabled={checkingUpdate}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <ArrowUpCircle className={`h-3.5 w-3.5 ${checkingUpdate ? "animate-spin" : ""}`} />
              {t("checkUpdate")}
            </button>
          )}
        </div>

        {updateInfo?.hasUpdate && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-800 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-300">
            <span className="truncate">
              {t("updateAvailable")}: <strong>{updateInfo.latestVersionName}</strong>
            </span>
            <button
              onClick={() => api.openExternalUrl(updateInfo.modelUrl)}
              className="shrink-0 font-medium underline cursor-pointer"
            >
              {t("openCivitai")}
            </button>
          </div>
        )}

        {isReadOnly && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>{t("readOnlyHint")}</span>
          </div>
        )}

        {editing ? (
          <div className="space-y-3.5">
            <div>
              <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                {t("modelType")}
              </label>
              <input
                value={modelType}
                onChange={(e) => setModelType(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                {t("baseModel")}
              </label>
              <input
                value={baseModel}
                onChange={(e) => setBaseModel(e.target.value)}
                placeholder="SD 1.5 / SDXL 1.0 / Flux.1 D"
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                {t("triggerWord")}
              </label>
              <input
                value={triggerWord}
                onChange={(e) => setTriggerWord(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                {t("tags")}
              </label>
              <input
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="anime, character, style"
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                {t("description")}
              </label>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 resize-none"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 transition-colors cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {t("save")}
              </button>
              <button
                onClick={() => setEditing(false)}
                className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                {t("cancel")}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Key-Value Grid */}
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-200/70 bg-zinc-50/50 p-3 dark:border-zinc-800/70 dark:bg-zinc-900/40">
              <div>
                <div className="text-[11px] text-zinc-400">{t("modelType")}</div>
                <div className="mt-0.5 text-xs font-medium text-zinc-900 dark:text-zinc-100">
                  {model.modelType}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-400">{t("baseModel")}</div>
                <div className="mt-0.5 text-xs font-medium text-zinc-900 dark:text-zinc-100">
                  {model.baseModel || "—"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-400">{t("fileSize")}</div>
                <div className="mt-0.5 text-xs font-medium text-zinc-900 dark:text-zinc-100 tabular-nums">
                  {formatBytes(model.size)}
                </div>
              </div>
            </div>

            {/* Trigger Word */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  {t("triggerWord")}
                </span>
                {model.triggerWord && (
                  <button
                    onClick={handleCopyTrigger}
                    className="flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    {copiedTrigger ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-500" />
                        {t("copied")}
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        {t("copyTrigger")}
                      </>
                    )}
                  </button>
                )}
              </div>
              <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/70 px-3 py-2 text-xs text-zinc-800 dark:border-zinc-800/70 dark:bg-zinc-900/60 dark:text-zinc-200 break-words">
                {model.triggerWord || (
                  <span className="text-zinc-400">{t("noTriggerWord")}</span>
                )}
              </div>
            </div>

            {/* Tags */}
            {model.tags.length > 0 && (
              <div>
                <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-400 mb-1.5">
                  {t("tags")}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {model.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Description */}
            <div>
              <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-400 mb-1.5">
                {t("description")}
              </span>
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap break-words">
                {model.description || t("noDescription")}
              </p>
            </div>

            {/* Safetensors Embedded Header */}
            {stInfo && (
              <div className="rounded-xl border border-zinc-200/70 bg-zinc-50/50 p-3 space-y-2.5 dark:border-zinc-800/70 dark:bg-zinc-900/40">
                <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  <Cpu className="h-3.5 w-3.5" />
                  <span>{t("safetensorsHeader")}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {stInfo.baseModel && (
                    <div className="col-span-2">
                      <span className="text-[10px] text-zinc-400">Base / Arch</span>
                      <div className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                        {stInfo.baseModel}
                      </div>
                    </div>
                  )}
                  {stInfo.networkDim && (
                    <div>
                      <span className="text-[10px] text-zinc-400">Dim / Alpha</span>
                      <div className="font-medium tabular-nums text-zinc-800 dark:text-zinc-200">
                        {stInfo.networkDim}
                        {stInfo.networkAlpha ? ` / ${stInfo.networkAlpha}` : ""}
                      </div>
                    </div>
                  )}
                  {stInfo.resolution && (
                    <div>
                      <span className="text-[10px] text-zinc-400">Resolution</span>
                      <div className="font-medium tabular-nums text-zinc-800 dark:text-zinc-200">
                        {stInfo.resolution}
                      </div>
                    </div>
                  )}
                </div>
                {stInfo.topTags.length > 0 && (
                  <div>
                    <span className="block text-[10px] text-zinc-400 mb-1">
                      {t("topTrainingTags")}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {stInfo.topTags.map((tag) => (
                        <button
                          key={tag}
                          onClick={() => {
                            navigator.clipboard.writeText(tag);
                            onNotify(`${t("copied")}: ${tag}`);
                          }}
                          className="rounded bg-white px-1.5 py-0.5 text-[10px] text-zinc-600 border border-zinc-200/80 hover:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-300 dark:border-zinc-700 cursor-pointer"
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {Object.keys(stInfo.rawMetadata).length > 0 && (
                  <details className="border-t border-zinc-200/70 pt-2 dark:border-zinc-800/70">
                    <summary className="cursor-pointer text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                      {t("allSafetensorsMetadata")}
                    </summary>
                    <dl className="mt-2 max-h-48 space-y-2 overflow-auto">
                      {Object.entries(stInfo.rawMetadata).map(([key, value]) => (
                        <div key={key}>
                          <dt className="text-[10px] text-zinc-400">{key}</dt>
                          <dd className="whitespace-pre-wrap break-words text-[10px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                            {value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                )}
              </div>
            )}

            {/* File Path */}
            <div>
              <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-400 mb-1">
                {t("filePath")}
              </span>
              <code className="block rounded-lg bg-zinc-100/80 px-2.5 py-2 text-[11px] text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400 break-all">
                {model.file}
              </code>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
