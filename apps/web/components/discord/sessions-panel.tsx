"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useState } from "react";
import { formatFingerprint } from "@repo/crypto";
import {
  formatSessionBrowser,
  formatSessionCountry,
  formatSessionDuration,
} from "@/lib/session-display";
import { signOutAndClearSession } from "@/lib/sign-out";
import { E2EProvider } from "./e2e-context";
import { E2eIdentitySetupPrompt } from "./e2e-identity-setup-prompt";
import { UserE2eSettings } from "./user-e2e-settings";

type SessionRow = {
  id: string;
  createdAt: string;
  expiresAt: string;
  lastActiveAt: string;
  durationMs: number;
  ip: string | null;
  userAgent: string | null;
  browserName: string | null;
  osName: string | null;
  country: string | null;
  e2eFingerprint: string | null;
  current?: boolean;
};

function formatWhen(value: string) {
  return new Date(value).toLocaleString();
}

export function SessionsPanel({ backHref = "/app" }: { backHref?: string }) {
  const { data: authSession } = useSession();
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError(null);
    const response = await fetch("/api/v1/me/sessions");
    const data = await response.json();
    if (!response.ok) {
      setError(data.error ?? "Failed to load sessions");
      setSessions([]);
    } else {
      setSessions(data.sessions ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  async function revokeSession(sessionId: string) {
    setBusy(sessionId);
    setMessage(null);
    setError(null);

    const response = await fetch(`/api/v1/me/sessions/${sessionId}`, {
      method: "DELETE",
    });
    const data = await response.json();

    if (!response.ok) {
      setError(data.error ?? "Failed to revoke session");
      setBusy(null);
      return;
    }

    if (data.currentRevoked) {
      await signOutAndClearSession({
        callbackUrl: "/login?revoked=1",
        userId: authSession?.user?.id,
        authSessionId: authSession?.user?.authSessionId,
      });
      return;
    }

    setSessions((prev) => prev.filter((session) => session.id !== sessionId));
    setMessage("Session revoked");
    setBusy(null);
  }

  async function revokeAllOther() {
    setBusy("all");
    setMessage(null);
    setError(null);

    const response = await fetch("/api/v1/me/sessions", { method: "DELETE" });
    const data = await response.json();

    if (!response.ok) {
      setError(data.error ?? "Failed to revoke sessions");
      setBusy(null);
      return;
    }

    setMessage(`Revoked ${data.revokedCount ?? 0} other session(s)`);
    await loadSessions();
    setBusy(null);
  }

  return (
    <div className="min-h-screen bg-[#313338] text-[#dbdee1]">
      <header className="flex h-12 items-center gap-4 border-b border-[#1f2023] bg-[#2b2d31] px-6">
        <Link href={backHref} className="text-sm text-[#949ba4] hover:text-white">
          ← Back
        </Link>
        <h1 className="font-semibold text-white">Active sessions</h1>
      </header>

      <div className="mx-auto max-w-3xl px-6 py-8">
        <p className="text-sm text-[#949ba4]">
          Each account has one encryption identity (shown as a key fingerprint below). Keys are
          stored on the server encrypted at rest and can be exported or restored under{" "}
          <span className="text-[#dbdee1]">Encryption keys</span> below.
        </p>

        {message && <p className="mt-4 text-sm text-[#23a559]">{message}</p>}
        {error && <p className="mt-4 text-sm text-[#da373c]">{error}</p>}

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy !== null || sessions.length <= 1}
            onClick={() => void revokeAllOther()}
            className="rounded bg-[#ed4245] px-4 py-2 text-sm font-medium text-white hover:bg-[#c03537] disabled:opacity-50"
          >
            {busy === "all" ? "Revoking…" : "Sign out all other sessions"}
          </button>
        </div>

        <E2EProvider>
          <E2eIdentitySetupPrompt />
          <UserE2eSettings onMessage={setMessage} onError={setError} />
        </E2EProvider>

        <div className="mt-6 space-y-2">
          {loading ? (
            <p className="text-sm text-[#949ba4]">Loading sessions…</p>
          ) : sessions.length === 0 ? (
            <p className="text-sm text-[#949ba4]">No active sessions.</p>
          ) : (
            sessions.map((session) => (
              <div
                key={session.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-lg bg-[#2b2d31] px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="font-medium text-white">
                    {session.current ? "This device" : "Other session"}
                    {session.current && (
                      <span className="ml-2 rounded bg-[#23a559]/20 px-2 py-0.5 text-xs text-[#23a559]">
                        Current
                      </span>
                    )}
                  </p>
                  <p className="mt-1 text-xs text-[#949ba4]">
                    {formatSessionBrowser(
                      session.browserName,
                      session.osName,
                      session.userAgent,
                    )}
                  </p>
                  <p className="mt-1 text-xs text-[#949ba4]">
                    {session.ip ?? "Unknown IP"}
                    {" · "}
                    {formatSessionCountry(session.country)}
                  </p>
                  <p className="text-xs text-[#949ba4]">
                    Active {formatSessionDuration(session.durationMs)}
                    {" · "}
                    Last seen {formatWhen(session.lastActiveAt)}
                  </p>
                  {session.e2eFingerprint ? (
                    <p className="text-xs text-[#949ba4]">
                      Encryption key{" "}
                      <span className="font-mono text-[#dbdee1]">
                        {formatFingerprint(session.e2eFingerprint)}
                      </span>
                    </p>
                  ) : (
                    <p className="text-xs text-[#949ba4]">Encryption key not registered yet</p>
                  )}
                  <p className="text-xs text-[#949ba4]">
                    Started {formatWhen(session.createdAt)}
                    {" · "}
                    Expires {formatWhen(session.expiresAt)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void revokeSession(session.id)}
                  className="rounded bg-[#1e1f22] px-3 py-1.5 text-xs text-[#dbdee1] hover:bg-[#35373c] disabled:opacity-50"
                >
                  {busy === session.id ? "Revoking…" : session.current ? "Sign out" : "Revoke"}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
