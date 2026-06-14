"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PERMISSION_LABELS, Permission } from "@repo/permissions";
import type { MemberSummary, RoleSummary } from "@/lib/discord-types";
import { guildInitial, roleColorHex } from "@/lib/discord-types";
import { SafeText } from "@/components/safe-text";
import { HoverHint } from "./hover-hint";
import { GuildE2eSettings } from "./guild-e2e-settings";

const SETTINGS_TABS = {
  overview: {
    label: "Overview",
    hint: "Server name, encryption keys, and deletion",
  },
  roles: {
    label: "Roles",
    hint: "Create roles and set permissions",
  },
  channels: {
    label: "Channels",
    hint: "Create text and voice channels",
  },
  members: {
    label: "Members",
    hint: "Invite and view members",
  },
} as const;

const PERMISSION_OPTIONS = Object.entries(Permission).map(([key, value]) => ({
  key,
  value: value.toString(),
  label: PERMISSION_LABELS[key] ?? key,
}));

type Props = {
  guildId: string;
  guildName: string;
};

export function GuildSettingsPanel({ guildId, guildName }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<"overview" | "roles" | "channels" | "members">("overview");
  const [name, setName] = useState(guildName);
  const [roles, setRoles] = useState<RoleSummary[]>([]);
  const [members, setMembers] = useState<MemberSummary[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/v1/guilds/${guildId}/roles`)
      .then((r) => r.json())
      .then((d) => setRoles(d.roles ?? []))
      .catch(() => setRoles([]));

    fetch(`/api/v1/guilds/${guildId}/members`)
      .then((r) => r.json())
      .then((d) => setMembers(d.members ?? []))
      .catch(() => setMembers([]));
  }, [guildId]);

  async function saveOverview() {
    setMessage(null);
    setError(null);
    const response = await fetch(`/api/v1/guilds/${guildId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await response.json();
    if (!response.ok) {
      setError(data.error ?? "Failed to update server");
      return;
    }
    setMessage("Server updated");
    router.refresh();
  }

  async function deleteServer() {
    if (!confirm("Delete this server permanently?")) return;
    const response = await fetch(`/api/v1/guilds/${guildId}`, { method: "DELETE" });
    if (response.ok) {
      router.push("/app");
      router.refresh();
    }
  }

  async function createRole() {
    const roleName = prompt("Role name");
    if (!roleName) return;
    const response = await fetch(`/api/v1/guilds/${guildId}/roles`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: roleName, permissions: "0" }),
    });
    const data = await response.json();
    if (response.ok) setRoles((prev) => [...prev, data.role]);
    else setError(data.error ?? "Failed to create role");
  }

  async function updateRolePermissions(role: RoleSummary, permissions: string) {
    const response = await fetch(`/api/v1/guilds/${guildId}/roles/${role.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ permissions }),
    });
    const data = await response.json();
    if (response.ok) {
      setRoles((prev) => prev.map((r) => (r.id === role.id ? data.role : r)));
    } else {
      setError(data.error ?? "Failed to update role");
    }
  }

  async function createChannel(type: "text" | "voice") {
    const channelName = prompt(`${type} channel name (lowercase, no spaces)`);
    if (!channelName) return;
    const response = await fetch(`/api/v1/guilds/${guildId}/channels`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: channelName, type }),
    });
    if (response.ok) {
      setMessage("Channel created — refresh chat to see it");
      router.refresh();
    } else {
      const data = await response.json();
      setError(data.error ?? "Failed to create channel");
    }
  }

  async function addMemberByEmail() {
    const email = prompt("User email to add");
    if (!email) return;

    const response = await fetch(`/api/v1/guilds/${guildId}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await response.json();
    if (response.ok) {
      setMembers((prev) => [...prev, data.member]);
      setMessage("Member added");
    } else {
      setError(data.error ?? "Failed to add member");
    }
  }

  return (
    <div className="min-h-screen bg-[#313338] text-[#dbdee1]">
      <header className="flex h-12 items-center gap-4 border-b border-[#1f2023] bg-[#2b2d31] px-6">
        <HoverHint label="Back" description="Return to the server">
          <Link href={`/app/guilds/${guildId}`} className="text-sm text-[#949ba4] hover:text-white">
            ← Back
          </Link>
        </HoverHint>
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#5865f2] text-sm font-bold">
            {guildInitial(guildName)}
          </div>
          <h1 className="font-semibold text-white">Server settings — {guildName}</h1>
        </div>
      </header>

      <div className="mx-auto flex max-w-5xl gap-6 px-6 py-8">
        <nav className="w-48 space-y-1">
          {(
            Object.entries(SETTINGS_TABS) as [
              keyof typeof SETTINGS_TABS,
              (typeof SETTINGS_TABS)[keyof typeof SETTINGS_TABS],
            ][]
          ).map(([id, { label, hint }]) => (
            <HoverHint key={id} label={label} description={hint} block>
              <button
                type="button"
                onClick={() => setTab(id)}
                className={`block w-full rounded px-3 py-2 text-left text-sm ${
                  tab === id ? "bg-[#404249] text-white" : "text-[#949ba4] hover:bg-[#35373c]"
                }`}
              >
                {label}
              </button>
            </HoverHint>
          ))}
        </nav>

        <section className="flex-1 rounded-lg bg-[#2b2d31] p-6">
          {message && <p className="mb-4 text-sm text-[#23a559]">{message}</p>}
          {error && <p className="mb-4 text-sm text-[#da373c]">{error}</p>}

          {tab === "overview" && (
            <div className="space-y-4">
              <h2 className="text-xl font-semibold text-white">Overview</h2>
              <label className="block space-y-2 text-sm">
                Server name
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded bg-[#1e1f22] px-3 py-2 outline-none focus:ring-2 focus:ring-[#5865f2]"
                />
              </label>
              <div className="flex gap-3">
                <HoverHint label="Save changes" description="Update the server name" block>
                  <button
                    type="button"
                    onClick={saveOverview}
                    className="rounded bg-[#5865f2] px-4 py-2 text-sm text-white hover:bg-[#4752c4]"
                  >
                    Save changes
                  </button>
                </HoverHint>
                <HoverHint
                  label="Delete server"
                  description="Permanently remove this server and all channels"
                  block
                >
                  <button
                    type="button"
                    onClick={deleteServer}
                    className="rounded bg-[#da373c] px-4 py-2 text-sm text-white hover:bg-[#a12828]"
                  >
                    Delete server
                  </button>
                </HoverHint>
              </div>
              <GuildE2eSettings guildId={guildId} onMessage={setMessage} onError={setError} />
            </div>
          )}

          {tab === "roles" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold text-white">Roles</h2>
                <HoverHint label="Create role" description="Add a new role with custom permissions">
                  <button
                    type="button"
                    onClick={createRole}
                    className="rounded bg-[#5865f2] px-3 py-1.5 text-sm text-white"
                  >
                    Create role
                  </button>
                </HoverHint>
              </div>
              <div className="space-y-4">
                {roles.map((role) => (
                  <RoleEditor
                    key={role.id}
                    role={role}
                    onSave={(permissions) => updateRolePermissions(role, permissions)}
                  />
                ))}
              </div>
            </div>
          )}

          {tab === "channels" && (
            <div className="space-y-4">
              <h2 className="text-xl font-semibold text-white">Channels</h2>
              <div className="flex gap-3">
                <HoverHint label="Create text channel" description="Add a channel for messages">
                  <button
                    type="button"
                    onClick={() => createChannel("text")}
                    className="rounded bg-[#5865f2] px-4 py-2 text-sm text-white"
                  >
                    Create text channel
                  </button>
                </HoverHint>
                <HoverHint label="Create voice channel" description="Add a channel for voice chat">
                  <button
                    type="button"
                    onClick={() => createChannel("voice")}
                    className="rounded bg-[#5865f2] px-4 py-2 text-sm text-white"
                  >
                    Create voice channel
                  </button>
                </HoverHint>
              </div>
            </div>
          )}

          {tab === "members" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold text-white">Members</h2>
                <HoverHint label="Add member" description="Invite a user by email address">
                  <button
                    type="button"
                    onClick={addMemberByEmail}
                    className="rounded bg-[#5865f2] px-3 py-1.5 text-sm text-white"
                  >
                    Add member
                  </button>
                </HoverHint>
              </div>
              <div className="space-y-2">
                {members.map((member) => (
                  <div
                    key={member.id}
                    className="flex items-center justify-between rounded bg-[#1e1f22] px-3 py-2"
                  >
                    <div>
                      <SafeText
                        as="p"
                        value={member.nickname ?? member.user.username}
                        className="font-medium text-white"
                      />
                      <p className="text-xs text-[#949ba4]">{member.user.email}</p>
                    </div>
                    <p className="text-xs text-[#949ba4]">
                      {member.roles.map((r) => r.role.name).join(", ")}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function RoleEditor({
  role,
  onSave,
}: {
  role: RoleSummary;
  onSave: (permissions: string) => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(
    new Set(
      PERMISSION_OPTIONS.filter((opt) => (BigInt(role.permissions) & BigInt(opt.value)) !== 0n).map(
        (opt) => opt.value,
      ),
    ),
  );

  function toggle(value: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  }

  function save() {
    const combined = [...selected].reduce((acc, value) => acc | BigInt(value), 0n);
    onSave(combined.toString());
  }

  return (
    <div className="rounded-lg border border-[#1f2023] p-4">
      <div className="mb-3 flex items-center gap-2">
        <span
          className="h-3 w-3 rounded-full"
          style={{ backgroundColor: roleColorHex(role.color) }}
        />
        <h3 className="font-medium text-white">{role.name}</h3>
        {role.isDefault && (
          <span className="text-xs text-[#949ba4]">default role</span>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {PERMISSION_OPTIONS.map((option) => (
          <HoverHint
            key={option.key}
            label={option.label}
            description={`Grant ${option.label.toLowerCase()} to this role`}
            block
          >
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={selected.has(option.value)}
                onChange={() => toggle(option.value)}
                disabled={role.isDefault && option.key === "ADMINISTRATOR"}
              />
              {option.label}
            </label>
          </HoverHint>
        ))}
      </div>
      {!role.isDefault && (
        <HoverHint label="Save permissions" description="Apply permission changes to this role">
          <button
            type="button"
            onClick={save}
            className="mt-4 rounded bg-[#5865f2] px-3 py-1.5 text-sm text-white"
          >
            Save permissions
          </button>
        </HoverHint>
      )}
    </div>
  );
}
