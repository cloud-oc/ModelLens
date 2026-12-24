import { useState } from "react";
import { ExternalLink, KeyRound, LogOut, UserCheck, X } from "lucide-react";
import { api } from "../api";

interface CivitaiAccountModalProps {
  open: boolean;
  apiKey: string;
  username: string;
  t: (key: string) => string;
  onClose: () => void;
  onSaveAccount: (apiKey: string, username: string) => Promise<void>;
  onNotify: (msg: string, type?: "info" | "error") => void;
}

export function CivitaiAccountModal({
  open,
  apiKey,
  username,
  t,
  onClose,
  onSaveAccount,
  onNotify,
}: CivitaiAccountModalProps) {
  const [keyInput, setKeyInput] = useState(apiKey);
  const [nameInput, setNameInput] = useState(username);
  const [verifying, setVerifying] = useState(false);

  if (!open) return null;

  const isLoggedIn = Boolean(apiKey.trim());

  const handleVerifyAndSave = async () => {
    if (!keyInput.trim()) return;
    setVerifying(true);
    try {
      await api.civitaiVerifyKey(keyInput.trim());
      await onSaveAccount(keyInput.trim(), nameInput.trim() || "CivitAI User");
      onNotify(t("civitaiLoginSuccess"));
      onClose();
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setVerifying(false);
    }
  };

  const handleLogout = async () => {
    await onSaveAccount("", "");
    setKeyInput("");
    setNameInput("");
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex h-12 items-center justify-between border-b border-zinc-200/70 px-5 dark:border-zinc-800/70">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-indigo-500" />
            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              {t("civitaiLogin")}
            </span>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            {t("civitaiApiKeyHint")}
          </p>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-medium text-zinc-500">
                {t("civitaiApiKeyLabel")}
              </label>
              <button
                onClick={() => api.openExternalUrl("https://civitai.com/user/account")}
                className="flex items-center gap-1 text-[11px] text-indigo-600 hover:underline dark:text-indigo-400 cursor-pointer"
              >
                {t("civitaiOpenKeyPage")}
                <ExternalLink className="h-3 w-3" />
              </button>
            </div>
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="civitai_api_key..."
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-500 mb-1">
              {t("civitaiUsernameLabel")}
            </label>
            <input
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Creator"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-zinc-200/70 px-5 py-3 dark:border-zinc-800/70">
          {isLoggedIn ? (
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              {t("civitaiLogout")}
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-400 cursor-pointer"
            >
              {t("cancel")}
            </button>
            <button
              onClick={handleVerifyAndSave}
              disabled={verifying || !keyInput.trim()}
              className="flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 cursor-pointer"
            >
              <UserCheck className="h-3.5 w-3.5" />
              {t("civitaiVerifyAndSave")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
