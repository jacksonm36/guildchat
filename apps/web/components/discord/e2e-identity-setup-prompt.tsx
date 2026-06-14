"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useE2E } from "./e2e-context";

type Mode = "choose" | "import";

export function E2eIdentitySetupPrompt() {
  const {
    ready,
    needsIdentitySetup,
    restoreIdentityFromBackup,
    createNewAccountIdentity,
  } = useE2E();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<Mode>("choose");
  const [busy, setBusy] = useState<"import" | "create" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingImportFile, setPendingImportFile] = useState<string | null>(null);
  const [importPassphrase, setImportPassphrase] = useState("");

  if (!ready || !needsIdentitySetup || typeof document === "undefined") {
    return null;
  }

  async function handleImportFileSelected(file: File | null) {
    if (!file) return;
    setError(null);
    try {
      setPendingImportFile(await file.text());
    } catch {
      setError("Could not read the backup file.");
      setPendingImportFile(null);
    }
  }

  async function restoreBackup() {
    if (!pendingImportFile) {
      setError("Choose a backup file first.");
      return;
    }
    if (!importPassphrase.trim()) {
      setError("Enter the backup passphrase.");
      return;
    }

    setBusy("import");
    setError(null);

    try {
      await restoreIdentityFromBackup(pendingImportFile, importPassphrase);
      setImportPassphrase("");
      setPendingImportFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (importError) {
      setError(
        importError instanceof Error ? importError.message : "Failed to restore backup",
      );
    } finally {
      setBusy(null);
    }
  }

  async function createNewKey() {
    setBusy("create");
    setError(null);

    try {
      await createNewAccountIdentity();
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Failed to create encryption identity",
      );
    } finally {
      setBusy(null);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="e2e-setup-title"
        className="w-full max-w-lg rounded-lg bg-[#313338] p-6 shadow-xl"
      >
        {mode === "choose" ? (
          <>
            <h2 id="e2e-setup-title" className="text-xl font-semibold text-white">
              Set up encryption for this account
            </h2>
            <p className="mt-2 text-sm text-[#949ba4]">
              This account does not have an encryption key yet. Restore a backup from another
              device, or create a new key if you are starting fresh.
            </p>

            {error && <p className="mt-4 text-sm text-[#da373c]">{error}</p>}

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  setMode("import");
                  setError(null);
                }}
                className="flex-1 rounded bg-[#5865f2] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#4752c4] disabled:opacity-50"
              >
                Restore from backup
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void createNewKey()}
                className="flex-1 rounded bg-[#404249] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#4e5058] disabled:opacity-50"
              >
                {busy === "create" ? "Creating…" : "Create new key"}
              </button>
            </div>

            <p className="mt-4 text-xs text-[#949ba4]">
              Creating a new key means older encrypted messages from a previous key cannot be read
              unless you restore the old backup.
            </p>
          </>
        ) : (
          <>
            <h2 id="e2e-setup-title" className="text-xl font-semibold text-white">
              Restore encryption backup
            </h2>
            <p className="mt-2 text-sm text-[#949ba4]">
              Upload the <code className="text-[#dbdee1]">.e2ee-backup</code> or legacy{" "}
              <code className="text-[#dbdee1]">.json</code> file from this account.
            </p>

            {error && <p className="mt-4 text-sm text-[#da373c]">{error}</p>}

            <div className="mt-4 space-y-3">
              <label className="block space-y-1 text-sm">
                <span className="text-[#dbdee1]">Backup file</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".e2ee-backup,.json,application/json,text/plain"
                  disabled={busy !== null}
                  onChange={(event) =>
                    void handleImportFileSelected(event.target.files?.[0] ?? null)
                  }
                  className="block w-full text-sm text-[#dbdee1] file:mr-3 file:rounded file:border-0 file:bg-[#5865f2] file:px-3 file:py-2 file:text-sm file:text-white"
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span className="text-[#dbdee1]">Backup passphrase</span>
                <input
                  type="password"
                  value={importPassphrase}
                  onChange={(event) => setImportPassphrase(event.target.value)}
                  autoComplete="current-password"
                  className="w-full rounded bg-[#1e1f22] px-3 py-2 outline-none focus:ring-2 focus:ring-[#5865f2]"
                />
              </label>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  setMode("choose");
                  setError(null);
                  setImportPassphrase("");
                  setPendingImportFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="rounded bg-[#404249] px-4 py-2.5 text-sm text-white hover:bg-[#4e5058] disabled:opacity-50"
              >
                Back
              </button>
              <button
                type="button"
                disabled={busy !== null || !pendingImportFile}
                onClick={() => void restoreBackup()}
                className="flex-1 rounded bg-[#23a559] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1a8f49] disabled:opacity-50"
              >
                {busy === "import" ? "Restoring…" : "Restore encryption key"}
              </button>
            </div>
          </>
        )}

        <p className="mt-4 text-xs text-[#949ba4]">
          You can also manage keys later in{" "}
          <Link href="/app/account/sessions" className="text-[#00a8fc] hover:underline">
            Active sessions
          </Link>
          .
        </p>
      </div>
    </div>,
    document.body,
  );
}
