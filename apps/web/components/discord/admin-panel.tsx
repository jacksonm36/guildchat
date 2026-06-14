"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { UserSummary } from "@/lib/discord-types";
import { formatFingerprint } from "@repo/crypto";
import { formatApiError } from "@/lib/api-error";
import {
  formatSessionBrowser,
  formatSessionCountry,
  formatSessionDuration,
} from "@/lib/session-display";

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
};

export function AdminPanel() {
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [form, setForm] = useState({
    username: "",
    email: "",
    password: "",
    isAdmin: false,
  });
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [userSessions, setUserSessions] = useState<Record<string, SessionRow[]>>({});
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  async function loadUsers() {
    const response = await fetch("/api/v1/admin/users", { credentials: "include" });
    const data = await response.json();
    if (response.ok) setUsers(data.users ?? []);
    else setError(formatApiError(data, response.status));
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function loadUserSessions(userId: string) {
    const response = await fetch(`/api/v1/admin/users/${userId}/sessions`);
    const data = await response.json();
    if (response.ok) {
      setUserSessions((prev) => ({ ...prev, [userId]: data.sessions ?? [] }));
    } else {
      setError(data.error ?? "Failed to load sessions");
    }
  }

  async function toggleSessions(userId: string) {
    if (expandedUserId === userId) {
      setExpandedUserId(null);
      return;
    }
    setExpandedUserId(userId);
    if (!userSessions[userId]) {
      await loadUserSessions(userId);
    }
  }

  async function revokeAllSessions(userId: string, username: string) {
    if (
      !window.confirm(
        `Revoke all sessions for ${username}? They will be signed out everywhere and disconnected from realtime.`,
      )
    ) {
      return;
    }

    setBusyUserId(userId);
    setMessage(null);
    setError(null);

    const response = await fetch(`/api/v1/admin/users/${userId}/sessions`, {
      method: "DELETE",
    });
    const data = await response.json();

    if (!response.ok) {
      setError(data.error ?? "Failed to revoke sessions");
      setBusyUserId(null);
      return;
    }

    setMessage(`Revoked ${data.revokedCount ?? 0} session(s) for ${username}`);
    setUserSessions((prev) => ({ ...prev, [userId]: [] }));
    setBusyUserId(null);
  }

  async function revokeSession(userId: string, sessionId: string) {
    setBusyUserId(`${userId}:${sessionId}`);
    setError(null);

    const response = await fetch(
      `/api/v1/admin/users/${userId}/sessions/${sessionId}`,
      { method: "DELETE" },
    );
    const data = await response.json();

    if (!response.ok) {
      setError(data.error ?? "Failed to revoke session");
      setBusyUserId(null);
      return;
    }

    setUserSessions((prev) => ({
      ...prev,
      [userId]: (prev[userId] ?? []).filter((session) => session.id !== sessionId),
    }));
    setMessage("Session revoked");
    setBusyUserId(null);
  }

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);

    const response = await fetch("/api/v1/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(form),
    });
    const data = await response.json();

    if (!response.ok) {
      setError(formatApiError(data, response.status));
      return;
    }

    setUsers((prev) => [data.user, ...prev]);
    setForm({ username: "", email: "", password: "", isAdmin: false });
    setMessage("User created");
  }

  return (
    <div className="min-h-screen bg-[#313338] text-[#dbdee1]">
      <header className="flex h-12 items-center gap-4 border-b border-[#1f2023] bg-[#2b2d31] px-6">
        <Link href="/app" className="text-sm text-[#949ba4] hover:text-white">
          ← Back to app
        </Link>
        <h1 className="font-semibold text-white">Platform admin — User management</h1>
      </header>

      <div className="mx-auto grid max-w-6xl gap-8 px-6 py-8 lg:grid-cols-2">
        <section className="rounded-lg bg-[#2b2d31] p-6">
          <h2 className="text-lg font-semibold text-white">Create user</h2>
          {message && <p className="mt-2 text-sm text-[#23a559]">{message}</p>}
          {error && <p className="mt-2 text-sm text-[#da373c]">{error}</p>}
          <form onSubmit={createUser} className="mt-4 space-y-3">
            <input
              required
              placeholder="Username"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              className="w-full rounded bg-[#1e1f22] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#5865f2]"
            />
            <input
              required
              type="email"
              placeholder="Email (e.g. user@local or user@example.com)"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full rounded bg-[#1e1f22] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#5865f2]"
            />
            <input
              required
              type="password"
              minLength={8}
              placeholder="Password (min 8 characters)"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="w-full rounded bg-[#1e1f22] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#5865f2]"
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.isAdmin}
                onChange={(e) => setForm({ ...form, isAdmin: e.target.checked })}
              />
              Platform admin
            </label>
            <button
              type="submit"
              className="rounded bg-[#5865f2] px-4 py-2 text-sm text-white hover:bg-[#4752c4]"
            >
              Create user
            </button>
          </form>
        </section>

        <section className="rounded-lg bg-[#2b2d31] p-6">
          <h2 className="text-lg font-semibold text-white">All users ({users.length})</h2>
          <p className="mt-1 text-xs text-[#949ba4]">
            Revoke sessions after a breach to sign users out and disconnect gateway/voice.
          </p>
          <div className="mt-4 max-h-[480px] space-y-2 overflow-y-auto">
            {users.map((user) => (
              <div key={user.id} className="rounded bg-[#1e1f22] px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-white">{user.username}</p>
                    <p className="text-xs text-[#949ba4]">{user.email}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {user.isAdmin && (
                      <span className="rounded bg-[#5865f2]/20 px-2 py-0.5 text-xs text-[#5865f2]">
                        Admin
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void toggleSessions(user.id)}
                      className="rounded bg-[#35373c] px-2 py-1 text-xs hover:bg-[#404249]"
                    >
                      {expandedUserId === user.id ? "Hide" : "Sessions"}
                    </button>
                    <button
                      type="button"
                      disabled={busyUserId === user.id}
                      onClick={() => void revokeAllSessions(user.id, user.username)}
                      className="rounded bg-[#ed4245]/90 px-2 py-1 text-xs text-white hover:bg-[#ed4245] disabled:opacity-50"
                    >
                      {busyUserId === user.id ? "…" : "Revoke all"}
                    </button>
                  </div>
                </div>

                {expandedUserId === user.id && (
                  <div className="mt-3 space-y-2 border-t border-[#2b2d31] pt-3">
                    {(userSessions[user.id] ?? []).length === 0 ? (
                      <p className="text-xs text-[#949ba4]">No active sessions</p>
                    ) : (
                      userSessions[user.id].map((session) => (
                        <div
                          key={session.id}
                          className="flex items-center justify-between gap-2 rounded bg-[#2b2d31] px-2 py-1.5"
                        >
                          <div className="min-w-0 text-xs text-[#949ba4]">
                            <p className="text-white/90">
                              {formatSessionBrowser(
                                session.browserName,
                                session.osName,
                                session.userAgent,
                              )}
                            </p>
                            <p>
                              {session.ip ?? "Unknown IP"}
                              {" · "}
                              {formatSessionCountry(session.country)}
                            </p>
                            <p>
                              Active {formatSessionDuration(session.durationMs)}
                              {" · "}
                              {new Date(session.lastActiveAt).toLocaleString()}
                            </p>
                            {session.e2eFingerprint && (
                              <p className="font-mono text-[#dbdee1]">
                                Key {formatFingerprint(session.e2eFingerprint)}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={busyUserId === `${user.id}:${session.id}`}
                            onClick={() => void revokeSession(user.id, session.id)}
                            className="shrink-0 rounded px-2 py-1 text-xs hover:bg-[#35373c] disabled:opacity-50"
                          >
                            Revoke
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
