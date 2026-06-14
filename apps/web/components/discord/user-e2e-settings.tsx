"use client";

import { useSession } from "next-auth/react";
import { useRef, useState } from "react";
import { formatFingerprint, publicKeyFingerprint } from "@repo/crypto";
import {
  createIdentityKeyBackup,
  downloadIdentityKeyBackup,
} from "@/lib/e2e-key-backup";
import { useE2E } from "./e2e-context";

type Props = {
  onMessage: (message: string) => void;
  onError: (error: string) => void;
};

export function UserE2eSettings({ onMessage, onError }: Props) {
  const { data: session } = useSession();
  const { ready, identity, saveRecoveryKeysForAllGuilds, restoreIdentityFromBackup } =
    useE2E();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"backup" | "recovery" | "import" | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [importPassphrase, setImportPassphrase] = useState("");
  const [pendingImportFile, setPendingImportFile] = useState<string | null>(null);
  const [showBackupForm, setShowBackupForm] = useState(false);
  const [showImportForm, setShowImportForm] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);

  const userId = session?.user?.id;
  const username = session?.user?.name ?? undefined;

  async function downloadKeyBackup() {
    if (!userId || !identity) {
      onError("Encryption identity is not ready yet. Refresh and try again.");
      return;
    }

    if (passphrase.length < 8) {
      onError("Passphrase must be at least 8 characters.");
      return;
    }

    if (passphrase !== confirmPassphrase) {
      onError("Passphrases do not match.");
      return;
    }

    setBusy("backup");
    onMessage("");
    onError("");

    try {
      const backup = await createIdentityKeyBackup(userId, identity, passphrase, username);
      downloadIdentityKeyBackup(backup, username);
      setPassphrase("");
      setConfirmPassphrase("");
      setShowBackupForm(false);
      onMessage("Downloaded encrypted backup file. Open it only with your passphrase.");
    } catch (error) {
      onError(error instanceof Error ? error.message : "Failed to create key backup");
    } finally {
      setBusy(null);
    }
  }

  async function saveRecoveryToServers() {
    if (!ready || !identity) {
      onError("Encryption identity is not ready yet. Refresh and try again.");
      return;
    }

    setBusy("recovery");
    onMessage("");
    onError("");

    try {
      const result = await saveRecoveryKeysForAllGuilds();
      if (result.channels === 0) {
        onError(
          "No channel keys found on this device. Open encrypted channels once, then try again.",
        );
        return;
      }

      onMessage(
        `Saved recovery copies for ${result.channels} channel${result.channels === 1 ? "" : "s"} across ${result.guilds} server${result.guilds === 1 ? "" : "s"}.`,
      );
    } catch {
      onError("Failed to save recovery keys to servers");
    } finally {
      setBusy(null);
    }
  }

  async function handleImportFileSelected(file: File | null) {
    if (!file) return;

    onMessage("");
    onError("");

    try {
      const contents = await file.text();
      setPendingImportFile(contents);
    } catch {
      onError("Could not read the backup file.");
      setPendingImportFile(null);
    }
  }

  async function importKeyBackup() {
    if (!pendingImportFile) {
      onError("Choose a backup file first.");
      return;
    }

    if (!importPassphrase.trim()) {
      onError("Enter the backup passphrase.");
      return;
    }

    if (identity && !confirmReplace) {
      const currentFingerprint = await publicKeyFingerprint(identity.publicKey);
      onError(
        `This will replace your current encryption key (${formatFingerprint(currentFingerprint)}). Check the confirmation box to continue.`,
      );
      return;
    }

    setBusy("import");
    onMessage("");
    onError("");

    try {
      const { fingerprint } = await restoreIdentityFromBackup(
        pendingImportFile,
        importPassphrase,
      );
      setImportPassphrase("");
      setPendingImportFile(null);
      setConfirmReplace(false);
      setShowImportForm(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      onMessage(
        `Restored encryption identity ${formatFingerprint(fingerprint)}. Open encrypted channels again if messages do not decrypt.`,
      );
    } catch (error) {
      onError(error instanceof Error ? error.message : "Failed to restore backup");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-8 space-y-4 rounded-lg bg-[#2b2d31] p-4">
      <div>
        <h2 className="text-lg font-semibold text-white">Encryption keys</h2>
        <p className="mt-1 text-sm text-[#949ba4]">
          Your account has one encryption identity, stored on the server encrypted at rest. Export
          or restore a passphrase-protected backup here, or upload channel recovery copies for
          other members.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={!ready || busy !== null}
          onClick={() => {
            setShowBackupForm((open) => !open);
            setShowImportForm(false);
            setPassphrase("");
            setConfirmPassphrase("");
          }}
          className="rounded bg-[#5865f2] px-4 py-2 text-sm text-white hover:bg-[#4752c4] disabled:opacity-50"
        >
          {showBackupForm ? "Cancel export" : "Export backup to file"}
        </button>
        <button
          type="button"
          disabled={!ready || busy !== null}
          onClick={() => {
            setShowImportForm((open) => !open);
            setShowBackupForm(false);
            setImportPassphrase("");
            setPendingImportFile(null);
            setConfirmReplace(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
          }}
          className="rounded bg-[#404249] px-4 py-2 text-sm text-white hover:bg-[#4e5058] disabled:opacity-50"
        >
          {showImportForm ? "Cancel import" : "Import backup from file"}
        </button>
        <button
          type="button"
          disabled={!ready || busy !== null}
          onClick={() => void saveRecoveryToServers()}
          className="rounded bg-[#404249] px-4 py-2 text-sm text-white hover:bg-[#4e5058] disabled:opacity-50"
        >
          {busy === "recovery" ? "Saving…" : "Save recovery keys to servers"}
        </button>
      </div>

      {showBackupForm && (
        <div className="space-y-3 rounded bg-[#1e1f22] p-4">
          <label className="block space-y-1 text-sm">
            <span className="text-[#dbdee1]">Backup passphrase</span>
            <input
              type="password"
              value={passphrase}
              onChange={(event) => setPassphrase(event.target.value)}
              autoComplete="new-password"
              className="w-full rounded bg-[#2b2d31] px-3 py-2 outline-none focus:ring-2 focus:ring-[#5865f2]"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-[#dbdee1]">Confirm passphrase</span>
            <input
              type="password"
              value={confirmPassphrase}
              onChange={(event) => setConfirmPassphrase(event.target.value)}
              autoComplete="new-password"
              className="w-full rounded bg-[#2b2d31] px-3 py-2 outline-none focus:ring-2 focus:ring-[#5865f2]"
            />
          </label>
          <p className="text-xs text-[#949ba4]">
            The downloaded file is fully encrypted — opening it shows only opaque data, not your
            username or keys. Store it somewhere safe with a strong passphrase.
          </p>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void downloadKeyBackup()}
            className="rounded bg-[#23a559] px-4 py-2 text-sm text-white hover:bg-[#1a8f49] disabled:opacity-50"
          >
            {busy === "backup" ? "Creating backup…" : "Download encrypted backup"}
          </button>
        </div>
      )}

      {showImportForm && (
        <div className="space-y-3 rounded bg-[#1e1f22] p-4">
          <label className="block space-y-1 text-sm">
            <span className="text-[#dbdee1]">Backup file</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".e2ee-backup,.json,application/json,text/plain"
              disabled={busy !== null}
              onChange={(event) => void handleImportFileSelected(event.target.files?.[0] ?? null)}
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
              className="w-full rounded bg-[#2b2d31] px-3 py-2 outline-none focus:ring-2 focus:ring-[#5865f2]"
            />
          </label>
          {identity && (
            <label className="flex items-start gap-2 text-xs text-[#949ba4]">
              <input
                type="checkbox"
                checked={confirmReplace}
                onChange={(event) => setConfirmReplace(event.target.checked)}
                className="mt-0.5"
              />
              <span>
                Replace my current account encryption key with the one from this backup. Older
                messages may become unreadable if the backup key does not match.
              </span>
            </label>
          )}
          <p className="text-xs text-[#949ba4]">
            Use a backup exported from this account. Supports{" "}
            <code className="text-[#dbdee1]">.e2ee-backup</code> and legacy{" "}
            <code className="text-[#dbdee1]">.json</code> files.
          </p>
          <button
            type="button"
            disabled={busy !== null || !pendingImportFile}
            onClick={() => void importKeyBackup()}
            className="rounded bg-[#23a559] px-4 py-2 text-sm text-white hover:bg-[#1a8f49] disabled:opacity-50"
          >
            {busy === "import" ? "Restoring…" : "Restore encryption key"}
          </button>
        </div>
      )}
    </div>
  );
}
