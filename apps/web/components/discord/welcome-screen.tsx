"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { JoinServerPanel } from "@/components/discord/join-server-panel";
import { formatApiError } from "@/lib/api-error";

export function WelcomeScreen({ isAdmin }: { isAdmin: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function createServer(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const response = await fetch("/api/v1/guilds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ name }),
    });

    const data = await response.json();
    setLoading(false);

    if (!response.ok) {
      setError(formatApiError(data, response.status));
      return;
    }

    router.push(`/app/guilds/${data.guildId}/channels/${data.defaultChannelId}`);
    router.refresh();
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#313338] px-6 py-10">
      <div className="w-full max-w-lg space-y-6">
        <div className="rounded-lg bg-[#2b2d31] p-8 shadow-xl">
          <JoinServerPanel />
        </div>

        {isAdmin ? (
          <div className="rounded-lg bg-[#2b2d31] p-8 shadow-xl">
            <h1 className="text-xl font-bold text-white">Create a server</h1>
            <p className="mt-2 text-sm text-[#949ba4]">
              Platform admins can create new servers for everyone to join.
            </p>

            <form onSubmit={createServer} className="mt-6 space-y-4">
              <label className="block space-y-2 text-xs font-semibold uppercase tracking-wide text-[#949ba4]">
                Server name
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  minLength={2}
                  maxLength={100}
                  placeholder="My awesome server"
                  className="w-full rounded-md border-none bg-[#1e1f22] px-3 py-2.5 text-sm font-normal normal-case tracking-normal text-[#dbdee1] outline-none focus:ring-2 focus:ring-[#5865f2]"
                />
              </label>
              {error && <p className="text-sm text-[#da373c]">{error}</p>}
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-md bg-[#5865f2] py-2.5 text-sm font-medium text-white hover:bg-[#4752c4] disabled:opacity-50"
              >
                {loading ? "Creating…" : "Create server"}
              </button>
            </form>
          </div>
        ) : (
          <p className="text-center text-sm text-[#949ba4]">
            Need a new server? Contact a platform admin to create one.
          </p>
        )}
      </div>
    </div>
  );
}
