import { useEffect, useState } from "react";
import { FileImage, LoaderCircle, Upload } from "lucide-react";
import { formatBytes } from "../i18n";
import { parseGenerationParameters, readPngInfo, type PngInfo } from "../pngInfo";

interface PngInfoInspectorProps {
  t: (key: string) => string;
}

interface SelectedImage {
  name: string;
  size: number;
  previewUrl: string;
}

export function PngInfoInspector({ t }: PngInfoInspectorProps) {
  const [selectedImage, setSelectedImage] = useState<SelectedImage | null>(null);
  const [info, setInfo] = useState<PngInfo | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(
    () => () => {
      if (selectedImage) URL.revokeObjectURL(selectedImage.previewUrl);
    },
    [selectedImage]
  );

  const handleSelect = async (file?: File) => {
    if (!file) return;
    setSelectedImage({
      name: file.name,
      size: file.size,
      previewUrl: URL.createObjectURL(file),
    });
    setInfo(null);
    setError("");
    setLoading(true);
    try {
      setInfo(await readPngInfo(file));
    } catch (reason) {
      setError(`${t("pngReadFailed")}: ${reason instanceof Error ? reason.message : String(reason)}`);
    } finally {
      setLoading(false);
    }
  };

  const parameters = info?.textEntries.find((entry) => entry.keyword.toLowerCase() === "parameters");
  const parsedParameters = parameters ? parseGenerationParameters(parameters.text) : null;
  const hasParsedParameters = Boolean(
    parsedParameters &&
    (parsedParameters.prompt || parsedParameters.negativePrompt || parsedParameters.settings.length)
  );
  const remainingEntries = info?.textEntries.filter(
    (entry) => !(hasParsedParameters && entry === parameters)
  ) ?? [];

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
          {t("pngInfoInspector")}
        </h3>
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900">
          {loading ? (
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="h-3.5 w-3.5" />
          )}
          {t("choosePng")}
          <input
            type="file"
            accept="image/png,.png"
            className="sr-only"
            disabled={loading}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              void handleSelect(file);
            }}
          />
        </label>
      </div>
      <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        {t("pngInfoHint")}
      </p>

      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </p>
      )}

      {selectedImage && info && (
        <div className="space-y-3 rounded-xl border border-zinc-200/80 bg-zinc-50/60 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={selectedImage.previewUrl}
              alt={selectedImage.name}
              className="h-16 w-16 shrink-0 rounded-lg border border-zinc-200 object-contain dark:border-zinc-700"
            />
            <div className="min-w-0 text-[11px]">
              <div className="truncate font-medium text-zinc-800 dark:text-zinc-200" title={selectedImage.name}>
                {selectedImage.name}
              </div>
              <div className="mt-1 text-zinc-500 dark:text-zinc-400">
                {info.width} × {info.height} · {formatBytes(selectedImage.size)}
              </div>
            </div>
          </div>

          {hasParsedParameters && parsedParameters && (
            <div className="space-y-2 border-t border-zinc-200/80 pt-3 dark:border-zinc-800">
              {parsedParameters.prompt && (
                <MetadataField label={t("pngPrompt")} value={parsedParameters.prompt} />
              )}
              {parsedParameters.negativePrompt && (
                <MetadataField label={t("pngNegativePrompt")} value={parsedParameters.negativePrompt} />
              )}
              {parsedParameters.settings.length > 0 && (
                <div>
                  <div className="mb-1 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                    {t("pngGenerationSettings")}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {parsedParameters.settings.map(({ key, value }) => (
                      <span
                        key={key}
                        className="max-w-full truncate rounded-md bg-white px-2 py-1 text-[10px] text-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                        title={`${key}: ${value}`}
                      >
                        <span className="font-medium">{key}:</span> {value}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {remainingEntries.length > 0 && (
            <div className="space-y-2 border-t border-zinc-200/80 pt-3 dark:border-zinc-800">
              <div className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                {t("pngOtherMetadata")}
              </div>
              {remainingEntries.map((entry, index) => (
                <MetadataField
                  key={`${entry.keyword}-${index}`}
                  label={entry.keyword}
                  value={entry.text}
                />
              ))}
            </div>
          )}

          {info.textEntries.length === 0 && (
            <p className="border-t border-zinc-200/80 pt-3 text-[11px] text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              {t("pngNoMetadata")}
            </p>
          )}
        </div>
      )}

      {!selectedImage && !loading && (
        <div className="flex items-center gap-2 rounded-lg border border-dashed border-zinc-300 px-3 py-3 text-[11px] text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
          <FileImage className="h-4 w-4 shrink-0" />
          {t("pngNoSelection")}
        </div>
      )}
    </section>
  );
}

function MetadataField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="mb-1 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">{label}</div>
      <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white px-2.5 py-2 text-[11px] leading-relaxed text-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
        {value}
      </pre>
    </div>
  );
}
