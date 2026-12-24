import { useState } from "react";
import { Compass, Sparkles } from "lucide-react";
import { CivitaiView } from "./CivitaiView";
import { HuggingFaceView } from "./HuggingFaceView";
import type { CivitaiBookmark, CivitaiModelSummary, ModelSource } from "../types";

interface ExploreViewProps {
  civitaiApiKey: string;
  civitaiUsername: string;
  civitaiBookmarks: CivitaiBookmark[];
  hfToken: string;
  localSources: ModelSource[];
  t: (key: string) => string;
  onSaveCivitaiAccount: (apiKey: string, username: string) => Promise<void>;
  onToggleCivitaiBookmark: (model: CivitaiModelSummary) => Promise<void>;
  onSaveHfToken: (token: string) => Promise<void>;
  onNotify: (msg: string, type?: "info" | "error") => void;
}

export function ExploreView({
  civitaiApiKey,
  civitaiUsername,
  civitaiBookmarks,
  hfToken,
  localSources,
  t,
  onSaveCivitaiAccount,
  onToggleCivitaiBookmark,
  onSaveHfToken,
  onNotify,
}: ExploreViewProps) {
  const [provider, setProvider] = useState<"civitai" | "huggingface">("civitai");

  return (
    <div className="flex flex-1 flex-col min-w-0 h-full overflow-hidden">
      {/* Provider Sub-Tab Bar */}
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-zinc-200/80 bg-zinc-50/70 px-5 dark:border-zinc-800/80 dark:bg-zinc-950/70">
        <button
          onClick={() => setProvider("civitai")}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
            provider === "civitai"
              ? "bg-white text-zinc-950 shadow-xs ring-1 ring-zinc-200/80 dark:bg-zinc-800 dark:text-white dark:ring-zinc-700"
              : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
          }`}
        >
          <Compass className="h-3.5 w-3.5" />
          {t("navCivitai")}
        </button>
        <button
          onClick={() => setProvider("huggingface")}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
            provider === "huggingface"
              ? "bg-white text-zinc-950 shadow-xs ring-1 ring-zinc-200/80 dark:bg-zinc-800 dark:text-white dark:ring-zinc-700"
              : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {t("navHuggingFace")}
        </button>
      </div>

      {/* Active Provider View */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {provider === "civitai" ? (
          <CivitaiView
            apiKey={civitaiApiKey}
            username={civitaiUsername}
            bookmarks={civitaiBookmarks}
            localSources={localSources}
            t={t}
            onSaveAccount={onSaveCivitaiAccount}
            onToggleBookmark={onToggleCivitaiBookmark}
            onNotify={onNotify}
          />
        ) : (
          <HuggingFaceView
            hfToken={hfToken}
            localSources={localSources}
            t={t}
            onSaveHfToken={onSaveHfToken}
            onNotify={onNotify}
          />
        )}
      </div>
    </div>
  );
}
