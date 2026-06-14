"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { guildInitial } from "@/lib/discord-types";
import { formatApiError } from "@/lib/api-error";

type JoinableGuild = {
  id: string;
  name: string;
  createdAt: string;
  _count: { members: number };
};

export function JoinServerPanel({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [guilds, setGuilds] = useState<JoinableGuild[]>([]);
  const [loading, setLoading] = useState(true);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadGuilds = useCallback(async () => {
    setLoading(true);
    setError(null);
    const response = await fetch("/api/v1/guilds/joinable", { credentials: "include" });
    const data = await response.json();
    if (!response.ok) {
      setError(formatApiError(data, response.status));
      setGuilds([]);
    } else {
      setGuilds(data.guilds ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadGuilds();
  }, [loadGuilds]);

  async function joinServer(guildId: string) {
    setJoiningId(guildId);
    setError(null);

    const response = await fetch(`/api/v1/guilds/${guildId}/join`, {
      method: "POST",
      credentials: "include",
    });
    const data = await response.json();

    if (!response.ok) {
      setError(formatApiError(data, response.status));
      setJoiningId(null);
      return;
    }

    if (data.defaultChannelId) {
      router.push(`/app/guilds/${data.guildId}/channels/${data.defaultChannelId}`);
    } else {
      router.push(`/app/guilds/${data.guildId}`);
    }
    router.refresh();
  }

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      {!compact && (
        <>
          <h2 className="text-lg font-semibold text-white">Join a server</h2>
          <p className="text-sm text-[#949ba4]">
            Pick an existing server on this instance. You will get the default member role.
          </p>
        </>
      )}

      {error && <p className="text-sm text-[#da373c]">{error}</p>}

      {loading ? (
        <p className="text-sm text-[#949ba4]">Loading servers…</p>
      ) : guilds.length === 0 ? (
        <p className="text-sm text-[#949ba4]">
          No servers available to join. Ask a platform admin to create one.
        </p>
      ) : (
        <ul className={`space-y-2 ${compact ? "max-h-48 overflow-y-auto" : ""}`}>
          {guilds.map((guild) => (
            <li
              key={guild.id}
              className="flex items-center justify-between gap-3 rounded-md bg-[#1e1f22] px-3 py-2"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#5865f2] text-sm font-bold text-white">
                  {guildInitial(guild.name)}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-medium text-white">{guild.name}</p>
                  <p className="text-xs text-[#949ba4]">
                    {guild._count.members} member{guild._count.members === 1 ? "" : "s"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={joiningId !== null}
                onClick={() => void joinServer(guild.id)}
                className="shrink-0 rounded bg-[#5865f2] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#4752c4] disabled:opacity-50"
              >
                {joiningId === guild.id ? "Joining…" : "Join"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
