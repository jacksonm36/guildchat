"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { ContextMenuProvider, useContextMenu, type ContextMenuItem } from "@/components/discord/context-menu";
import { useGatewaySubscription } from "@/components/discord/gateway-context";
import {
  useVoiceChannelParticipants,
  useVoicePresence,
} from "@/components/discord/voice-presence-context";
import { useVoiceSession } from "@/components/discord/voice-session-context";
import { useVoicePreferences } from "@/components/discord/voice-preferences-context";
import { VoiceUserPanel } from "@/components/discord/voice-user-panel";
import { EncryptedMessageBody } from "@/components/discord/encrypted-message";
import { HoverHint } from "@/components/discord/hover-hint";
import { useE2E } from "@/components/discord/e2e-context";
import type {
  ChannelSummary,
  GuildSummary,
  MemberSummary,
  MessageSummary,
} from "@/lib/discord-types";
import { guildInitial } from "@/lib/discord-types";
import { copyText } from "@/lib/clipboard";
import { SafeText } from "@/components/safe-text";

type Props = {
  guilds: GuildSummary[];
  activeGuildId: string;
  activeChannelId: string;
  initialMessages: MessageSummary[];
  sessionUser: { id: string; name?: string | null; isAdmin?: boolean };
};

export function DiscordShell(props: Props) {
  return (
    <ContextMenuProvider>
      <DiscordShellInner {...props} />
    </ContextMenuProvider>
  );
}

function DiscordShellInner({
  guilds,
  activeGuildId,
  activeChannelId,
  initialMessages,
  sessionUser,
}: Props) {
  const router = useRouter();
  const { openMenu } = useContextMenu();
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const activeGuild = guilds.find((g) => g.id === activeGuildId) ?? guilds[0];
  const activeChannel = activeGuild?.channels.find((c) => c.id === activeChannelId);
  const textChannels = activeGuild?.channels.filter((c) => c.type === "text") ?? [];
  const voiceChannels = activeGuild?.channels.filter((c) => c.type === "voice") ?? [];
  const defaultTextChannel =
    textChannels.find((c) => c.name.toLowerCase() === "general") ?? textChannels[0];
  const chatChannel =
    activeChannel?.type === "text" ? activeChannel : defaultTextChannel;

  const { session, joinVoice, joinLoading, joinError, prefetchVoiceToken, declinedVoiceJoin, clearDeclinedVoiceJoin } = useVoiceSession();
  const { presence } = useVoicePresence();
  const { ensureMicPermission } = useVoicePreferences();
  const {
    ensureChannelKeys,
    encryptOutgoingMessage,
    shareKeysWithGuild,
    keyError,
    clearKeyError,
  } = useE2E();

  const [chatMessages, setChatMessages] = useState(initialMessages);
  const [loadingChat, setLoadingChat] = useState(false);

  useEffect(() => {
    setMessages(initialMessages);
    if (activeChannel?.type === "text") {
      setChatMessages(initialMessages);
    }
  }, [initialMessages, activeChannel?.type]);

  useEffect(() => {
    if (!activeGuild || !chatChannel) return;
    if (activeChannel?.type === "text" && chatChannel.id === activeChannel.id) {
      setChatMessages(initialMessages);
      return;
    }

    let cancelled = false;
    setLoadingChat(true);
    void fetch(`/api/v1/guilds/${activeGuild.id}/channels/${chatChannel.id}/messages`)
      .then((response) => response.json())
      .then((data) => {
        if (!cancelled) setChatMessages(data.messages ?? []);
      })
      .catch(() => {
        if (!cancelled) setChatMessages([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingChat(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeGuild, activeChannel?.type, activeChannel?.id, chatChannel?.id, initialMessages]);

  useEffect(() => {
    if (!activeGuild || !chatChannel) return;
    clearKeyError();
    void ensureChannelKeys(activeGuild.id, chatChannel.id);
  }, [activeGuild?.id, chatChannel?.id, ensureChannelKeys, clearKeyError]);

  useEffect(() => {
    if (!activeGuild) return;
    void shareKeysWithGuild(activeGuild.id, sessionUser.id);
  }, [activeGuild?.id, sessionUser.id, shareKeysWithGuild]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  const appendMessage = useCallback((message: MessageSummary) => {
    setChatMessages((prev) => {
      if (prev.some((item) => item.id === message.id)) return prev;
      return [...prev, message];
    });
    if (activeChannel?.type === "text" && message.channelId === activeChannel.id) {
      setMessages((prev) => {
        if (prev.some((item) => item.id === message.id)) return prev;
        return [...prev, message];
      });
    }
  }, [activeChannel?.id, activeChannel?.type]);

  const gatewayHandlers = useMemo(
    () => ({
      onMessageCreate: (message: MessageSummary, guildId: string) => {
        if (guildId !== activeGuild?.id) return;
        if (message.channelId !== chatChannel?.id) return;
        appendMessage(message);
      },
    }),
    [activeGuild?.id, appendMessage, chatChannel?.id],
  );

  useGatewaySubscription(gatewayHandlers);

  const autoJoinTargetRef = useRef<string | null>(null);

  useEffect(() => {
    autoJoinTargetRef.current = null;
    if (activeChannel?.type !== "voice") {
      clearDeclinedVoiceJoin();
    }
  }, [activeChannel?.id, activeChannel?.type, clearDeclinedVoiceJoin]);

  useEffect(() => {
    if (joinError) autoJoinTargetRef.current = null;
  }, [joinError]);

  useEffect(() => {
    if (!activeGuild || activeChannel?.type !== "voice") return;
    if (declinedVoiceJoin) return;
    if (joinLoading) return;

    const target = `${activeGuild.id}:${activeChannel.id}`;
    const connectedHere =
      session?.channelId === activeChannel.id && presence.connected;
    if (connectedHere) {
      autoJoinTargetRef.current = target;
      return;
    }
    if (session?.channelId === activeChannel.id) return;
    if (autoJoinTargetRef.current === target) return;

    autoJoinTargetRef.current = target;
    void joinVoice({
      guildId: activeGuild.id,
      channelId: activeChannel.id,
      channelName: activeChannel.name,
    });
  }, [
    activeGuild,
    activeChannel?.id,
    activeChannel?.name,
    activeChannel?.type,
    joinLoading,
    joinVoice,
    declinedVoiceJoin,
    presence.connected,
    session?.channelId,
  ]);

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() || !activeGuild || !chatChannel) return;

    setSending(true);
    setSendError(null);
    try {
      const encrypted = await encryptOutgoingMessage(
        activeGuild.id,
        chatChannel.id,
        draft.trim(),
      );
      const response = await fetch(
        `/api/v1/guilds/${activeGuild.id}/channels/${chatChannel.id}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(encrypted),
        },
      );
      const data = await response.json();
      if (response.ok) {
        appendMessage(data.message);
        setDraft("");
      } else {
        setSendError(data.error ?? "Failed to send message");
      }
    } catch (error) {
      setSendError(
        error instanceof Error ? error.message : "Failed to send encrypted message",
      );
    } finally {
      setSending(false);
    }
  }

  async function createServer() {
    if (!sessionUser.isAdmin) return;
    const name = prompt("Server name");
    if (!name) return;
    const response = await fetch("/api/v1/guilds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ name }),
    });
    const data = await response.json();
    if (response.ok) {
      router.push(`/app/guilds/${data.guildId}/channels/${data.defaultChannelId}`);
      router.refresh();
    } else {
      alert(data.error ?? "Failed to create server");
    }
  }

  const createChannel = useCallback(
    async (guildId: string, type: "text" | "voice") => {
      const channelName = prompt(`${type === "text" ? "Text" : "Voice"} channel name`);
      if (!channelName) return;
      const response = await fetch(`/api/v1/guilds/${guildId}/channels`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: channelName, type }),
      });
      const data = await response.json();
      if (response.ok) {
        router.push(`/app/guilds/${guildId}/channels/${data.channel.id}`);
        router.refresh();
      } else {
        alert(data.error ?? "Failed to create channel");
      }
    },
    [router],
  );

  const openGuildMenu = useCallback(
    (event: MouseEvent, guild: GuildSummary) => {
      openMenu(event, [
        {
          label: "Open Server",
          onClick: () => {
            const channelId =
              guild.channels.find((c) => c.type === "text")?.id ?? guild.channels[0]?.id;
            if (channelId) router.push(`/app/guilds/${guild.id}/channels/${channelId}`);
          },
        },
        {
          label: "Server Settings",
          onClick: () => router.push(`/app/guilds/${guild.id}/settings`),
        },
        { separator: true, label: "" },
        {
          label: "Create Text Channel",
          onClick: () => void createChannel(guild.id, "text"),
        },
        {
          label: "Create Voice Channel",
          onClick: () => void createChannel(guild.id, "voice"),
        },
        { separator: true, label: "" },
        {
          label: "Copy Server ID",
          onClick: () => void copyText(guild.id),
        },
      ]);
    },
    [openMenu, router, createChannel],
  );

  const openChannelMenu = useCallback(
    (event: MouseEvent, channel: ChannelSummary, voice = false) => {
      if (!activeGuild) return;
      openMenu(event, [
        {
          label: voice ? "Open Voice Channel" : "Open Channel",
          onClick: () =>
            router.push(`/app/guilds/${activeGuild.id}/channels/${channel.id}`),
        },
        {
          label: "Mark as Read",
          onClick: () => undefined,
        },
        { separator: true, label: "" },
        {
          label: "Edit Channel",
          onClick: () => {
            const nextName = prompt("Channel name", channel.name);
            if (!nextName || nextName === channel.name) return;
            void fetch(`/api/v1/guilds/${activeGuild.id}/channels/${channel.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name: nextName }),
            }).then((response) => {
              if (response.ok) router.refresh();
              else response.json().then((data) => alert(data.error ?? "Failed to update channel"));
            });
          },
        },
        {
          label: "Delete Channel",
          danger: true,
          onClick: () => {
            if (!confirm(`Delete #${channel.name}?`)) return;
            void fetch(`/api/v1/guilds/${activeGuild.id}/channels/${channel.id}`, {
              method: "DELETE",
            }).then((response) => {
              if (!response.ok) {
                response.json().then((data) => alert(data.error ?? "Failed to delete channel"));
                return;
              }
              if (channel.id === activeChannelId) {
                const fallback =
                  activeGuild.channels.find((c) => c.id !== channel.id && c.type === "text") ??
                  activeGuild.channels.find((c) => c.id !== channel.id);
                if (fallback) {
                  router.push(`/app/guilds/${activeGuild.id}/channels/${fallback.id}`);
                } else {
                  router.push("/app");
                }
              }
              router.refresh();
            });
          },
        },
        { separator: true, label: "" },
        {
          label: "Copy Channel ID",
          onClick: () => void copyText(channel.id),
        },
        {
          label: "Copy Channel Link",
          onClick: () =>
            void copyText(
              `${window.location.origin}/app/guilds/${activeGuild.id}/channels/${channel.id}`,
            ),
        },
      ]);
    },
    [activeGuild, activeChannelId, openMenu, router],
  );

  const mentionUser = useCallback(
    (username: string) => {
      if (activeChannel?.type !== "text") return;
      setDraft((prev) => `${prev}${prev.endsWith(" ") || prev.length === 0 ? "" : " "}@${username} `);
    },
    [activeChannel?.type],
  );

  const openMemberMenu = useCallback(
    (event: MouseEvent, member: MemberSummary) => {
      if (!activeGuild) return;
      const displayName = member.nickname ?? member.user.username;
      const items: ContextMenuItem[] = [
        {
          label: `Mention @${member.user.username}`,
          onClick: () => mentionUser(member.user.username),
          disabled: activeChannel?.type !== "text",
        },
        {
          label: "Copy User ID",
          onClick: () => void copyText(member.user.id),
        },
        { separator: true, label: "" },
      ];

      if (member.user.id === sessionUser.id) {
        items.push({
          label: "Change Nickname",
          onClick: () => {
            const nickname = prompt("Nickname (leave empty to clear)", member.nickname ?? "");
            if (nickname === null) return;
            void fetch(`/api/v1/guilds/${activeGuild.id}/members/${member.user.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ nickname: nickname.trim() || null }),
            }).then((response) => {
              if (response.ok) router.refresh();
              else response.json().then((data) => alert(data.error ?? "Failed to update nickname"));
            });
          },
        });
      } else {
        items.push({
          label: `Kick ${displayName}`,
          danger: true,
          onClick: () => {
            if (!confirm(`Remove ${displayName} from the server?`)) return;
            void fetch(`/api/v1/guilds/${activeGuild.id}/members/${member.user.id}`, {
              method: "DELETE",
            }).then((response) => {
              if (response.ok) router.refresh();
              else response.json().then((data) => alert(data.error ?? "Failed to remove member"));
            });
          },
        });
      }

      openMenu(event, items);
    },
    [activeGuild, activeChannel?.type, mentionUser, openMenu, router, sessionUser.id],
  );

  const openMessageMenu = useCallback(
    (event: MouseEvent, message: MessageSummary) => {
      if (!activeGuild || !activeChannel) return;
      openMenu(event, [
        {
          label: "Copy Text",
          onClick: () => void copyText(message.content ?? ""),
          disabled: !message.content,
        },
        {
          label: `Mention @${message.author.username}`,
          onClick: () => mentionUser(message.author.username),
        },
        { separator: true, label: "" },
        {
          label: "Copy Message ID",
          onClick: () => void copyText(message.id),
        },
        {
          label: "Copy Message Link",
          onClick: () =>
            void copyText(
              `${window.location.origin}/app/guilds/${activeGuild.id}/channels/${activeChannel.id}#${message.id}`,
            ),
        },
        { separator: true, label: "" },
        {
          label: "Copy User ID",
          onClick: () => void copyText(message.author.id),
        },
      ]);
    },
    [activeChannel, activeGuild, mentionUser, openMenu],
  );

  const openUserPanelMenu = useCallback(
    (event: MouseEvent) => {
      openMenu(event, [
        {
          label: "Copy User ID",
          onClick: () => void copyText(sessionUser.id),
        },
        ...(sessionUser.isAdmin
          ? [
              { separator: true, label: "" } as ContextMenuItem,
              {
                label: "Admin Panel",
                onClick: () => router.push("/app/admin"),
              },
            ]
          : []),
      ]);
    },
    [openMenu, router, sessionUser.id, sessionUser.isAdmin],
  );

  if (!activeGuild || !activeChannel) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#313338] text-[#949ba4]">
        Server or channel not found.
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#313338] text-[#dbdee1]">
      {/* Guild rail */}
      <aside className="discord-scroll flex w-[72px] flex-col items-center gap-2 overflow-y-auto bg-[#1e1f22] py-3">
        <HoverHint label="Home" description="Direct messages and home" side="right">
          <Link
            href="/app"
            className="flex h-12 w-12 items-center justify-center rounded-[50%] bg-[#5865f2] text-lg font-bold text-white transition hover:rounded-2xl"
          >
            G
          </Link>
        </HoverHint>
        <div className="h-0.5 w-8 rounded bg-[#35373c]" />
        {guilds.map((guild) => (
          <HoverHint
            key={guild.id}
            label={guild.name}
            description="Open server"
            side="right"
          >
            <Link
              href={`/app/guilds/${guild.id}/channels/${guild.channels.find((c) => c.type === "text")?.id ?? guild.channels[0]?.id}`}
              onContextMenu={(event) => openGuildMenu(event, guild)}
              className={`flex h-12 w-12 items-center justify-center rounded-[50%] text-sm font-semibold text-white transition hover:rounded-2xl ${
                guild.id === activeGuildId
                  ? "rounded-2xl bg-[#5865f2]"
                  : "bg-[#313338] hover:bg-[#5865f2]"
              }`}
            >
              {guildInitial(guild.name)}
            </Link>
          </HoverHint>
        ))}
        <HoverHint label="Join a server" description="Join an existing server" side="right">
          <Link
            href="/app/join"
            className="flex h-12 w-12 items-center justify-center rounded-[50%] bg-[#313338] text-2xl text-[#23a559] transition hover:rounded-2xl hover:bg-[#23a559] hover:text-white"
          >
            +
          </Link>
        </HoverHint>
        {sessionUser.isAdmin && (
          <HoverHint label="Create a server" description="Create a new server (platform admin)" side="right">
            <button
              type="button"
              onClick={createServer}
              className="flex h-12 w-12 items-center justify-center rounded-[50%] bg-[#313338] text-xl text-[#5865f2] transition hover:rounded-2xl hover:bg-[#5865f2] hover:text-white"
            >
              ✦
            </button>
          </HoverHint>
        )}
      </aside>

      {/* Channel sidebar */}
      <aside className="flex w-60 min-h-0 shrink-0 flex-col bg-[#2b2d31]">
        <div
          className="flex h-12 cursor-default items-center border-b border-[#1f2023] px-4 shadow-sm"
          onContextMenu={(event) => openGuildMenu(event, activeGuild)}
        >
          <span className="truncate font-semibold text-white">{activeGuild.name}</span>
        </div>
        <div className="discord-scroll min-h-0 flex-1 overflow-y-auto px-2 py-3">
          <ChannelGroup
            label="Text Channels"
            channels={textChannels}
            activeGuildId={activeGuild.id}
            activeChannelId={activeChannelId}
            onChannelContextMenu={(event, channel) => openChannelMenu(event, channel, false)}
          />
          <ChannelGroup
            label="Voice Channels"
            channels={voiceChannels}
            activeGuildId={activeGuild.id}
            activeChannelId={activeChannelId}
            voice
            onChannelContextMenu={(event, channel) => openChannelMenu(event, channel, true)}
            onVoiceChannelNavigate={prefetchVoiceToken}
            onVoiceChannelClick={(guildId, channelId) => {
              clearDeclinedVoiceJoin();
              prefetchVoiceToken(guildId, channelId);
              void ensureMicPermission();
            }}
          />
        </div>
        <div className="shrink-0 border-t border-[#1f2023]">
          <VoiceUserPanel
            sessionUser={sessionUser}
            onUserContextMenu={openUserPanelMenu}
          />
        </div>
      </aside>

      {/* Main chat */}
      <main className="flex min-w-0 flex-1 flex-col bg-[#313338]">
        <header
          className="flex h-12 cursor-default items-center gap-2 border-b border-[#1f2023] px-4 shadow-sm"
          onContextMenu={(event) =>
            openChannelMenu(
              event,
              chatChannel ?? activeChannel,
              (chatChannel ?? activeChannel).type === "voice",
            )
          }
        >
          <span className="text-[#949ba4]">#</span>
          <h1 className="font-semibold text-white">
            {chatChannel?.name ?? activeChannel.name}
          </h1>
          {chatChannel?.topic && (
            <span className="truncate text-sm text-[#949ba4]">{chatChannel.topic}</span>
          )}
          <HoverHint
            label="End-to-end encrypted"
            description="Messages are encrypted on your device before sending"
          >
            <span className="ml-2 hidden items-center gap-1 text-xs text-[#23a559] sm:flex">
              <svg aria-hidden className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M18 8h-1V6a5 5 0 0 0-10 0v2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2zm-6 9a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm3.5-9H8.5V6a3.5 3.5 0 0 1 7 0v2z" />
              </svg>
              E2EE
            </span>
          </HoverHint>
          {presence.connected && presence.channelName && (
            <span className="ml-2 hidden items-center gap-1.5 text-xs text-[#23a559] sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#23a559]" />
              Voice: {presence.channelName}
            </span>
          )}
          <div className="ml-auto flex items-center gap-3 text-[#949ba4]">
            <HoverHint
              label="Server settings"
              description="Manage roles, channels, and members"
            >
              <Link
                href={`/app/guilds/${activeGuild.id}/settings`}
                className="text-sm hover:text-white"
              >
                Server settings
              </Link>
            </HoverHint>
          </div>
        </header>

        {chatChannel ? (
          <>
            <div className="discord-scroll flex-1 overflow-y-auto px-4 py-4">
              {loadingChat ? (
                <p className="mt-8 text-sm text-[#949ba4]">Loading messages…</p>
              ) : chatMessages.length === 0 ? (
                <div className="mt-8">
                  <h2 className="text-3xl font-bold text-white">
                    Welcome to #{chatChannel.name}
                  </h2>
                  <p className="mt-2 text-[#949ba4]">
                    This is the start of the #{chatChannel.name} channel.
                  </p>
                </div>
              ) : (
                chatMessages.map((message) => (
                  <div
                    key={message.id}
                    className="mb-4 flex gap-4 rounded px-2 py-1 hover:bg-[#2e3035]/40"
                    onContextMenu={(event) => openMessageMenu(event, message)}
                  >
                    <div
                      className="flex h-10 w-10 shrink-0 cursor-default items-center justify-center rounded-full bg-[#5865f2] text-sm font-bold"
                      onContextMenu={(event) => openMessageMenu(event, message)}
                    >
                      {message.author.username.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div
                        className="flex cursor-default items-baseline gap-2"
                        onContextMenu={(event) => openMessageMenu(event, message)}
                      >
                        <SafeText value={message.author.username} className="font-medium text-white" />
                        <span className="text-xs text-[#949ba4]">
                          {new Date(message.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <EncryptedMessageBody guildId={activeGuild.id} message={message} />
                    </div>
                  </div>
                ))
              )}
              <div ref={bottomRef} />
            </div>
            <form onSubmit={sendMessage} className="px-4 pb-6">
              {(keyError || sendError) && (
                <p className="mb-2 text-xs text-[#ed4245]">{sendError ?? keyError}</p>
              )}
              <HoverHint
                label={`Message #${chatChannel.name}`}
                description="Encrypted on your device before it is sent"
                block
              >
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Message #${chatChannel.name}`}
                  disabled={sending}
                  className="w-full rounded-lg bg-[#383a40] px-4 py-3 text-sm outline-none placeholder:text-[#949ba4] focus:ring-2 focus:ring-[#5865f2] disabled:opacity-50"
                />
              </HoverHint>
            </form>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-[#949ba4]">
            <p className="text-sm">No text channel available.</p>
          </div>
        )}
      </main>

      {/* Members sidebar */}
      <aside className="hidden w-60 flex-col border-l border-[#1f2023] bg-[#2b2d31] xl:flex">
        <div className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-[#949ba4]">
          Members
        </div>
        <MemberList guildId={activeGuild.id} onMemberContextMenu={openMemberMenu} />
      </aside>
    </div>
  );
}

function ChannelGroup({
  label,
  channels,
  activeGuildId,
  activeChannelId,
  voice = false,
  onChannelContextMenu,
  onVoiceChannelNavigate,
  onVoiceChannelClick,
}: {
  label: string;
  channels: ChannelSummary[];
  activeGuildId: string;
  activeChannelId: string;
  voice?: boolean;
  onChannelContextMenu: (event: MouseEvent, channel: ChannelSummary) => void;
  onVoiceChannelNavigate?: (guildId: string, channelId: string) => void;
  onVoiceChannelClick?: (guildId: string, channelId: string) => void;
}) {
  if (channels.length === 0) return null;

  return (
    <div className="mb-4">
      <p className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-[#949ba4]">
        {label}
      </p>
      {channels.map((channel) =>
        voice ? (
          <VoiceChannelItem
            key={channel.id}
            channel={channel}
            activeGuildId={activeGuildId}
            activeChannelId={activeChannelId}
            onChannelContextMenu={onChannelContextMenu}
            onNavigate={onVoiceChannelNavigate}
            onNavigateClick={onVoiceChannelClick}
          />
        ) : (
          <HoverHint
            key={channel.id}
            label={`#${channel.name}`}
            description="Open text channel"
            block
          >
            <Link
              href={`/app/guilds/${activeGuildId}/channels/${channel.id}`}
              onContextMenu={(event) => onChannelContextMenu(event, channel)}
              className={`mb-0.5 flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-sm ${
                channel.id === activeChannelId
                  ? "bg-[#404249] text-white"
                  : "text-[#949ba4] hover:bg-[#35373c] hover:text-[#dbdee1]"
              }`}
            >
              <span>#</span>
              <span className="truncate">{channel.name}</span>
            </Link>
          </HoverHint>
        ),
      )}
    </div>
  );
}

function VoiceChannelItem({
  channel,
  activeGuildId,
  activeChannelId,
  onChannelContextMenu,
  onNavigate,
  onNavigateClick,
}: {
  channel: ChannelSummary;
  activeGuildId: string;
  activeChannelId: string;
  onChannelContextMenu: (event: MouseEvent, channel: ChannelSummary) => void;
  onNavigate?: (guildId: string, channelId: string) => void;
  onNavigateClick?: (guildId: string, channelId: string) => void;
}) {
  const { presence } = useVoicePresence();
  const participants = useVoiceChannelParticipants(channel.id);
  const isActive = channel.id === activeChannelId;
  const isConnectedHere = presence.connected && presence.channelId === channel.id;
  const [elapsed, setElapsed] = useState("0:00");

  useEffect(() => {
    if (!isConnectedHere || !presence.connectedAt) return;
    const update = () => {
      const ms = Date.now() - presence.connectedAt!;
      const totalSeconds = Math.floor(ms / 1000);
      const minutes = Math.floor(totalSeconds / 60);
      const seconds = totalSeconds % 60;
      setElapsed(`${minutes}:${String(seconds).padStart(2, "0")}`);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [isConnectedHere, presence.connectedAt]);

  return (
    <div className="mb-1">
      <HoverHint
        label={channel.name}
        description={
          isConnectedHere
            ? "Connected — click to stay in this channel"
            : "Join this voice channel"
        }
        block
      >
        <Link
          href={`/app/guilds/${activeGuildId}/channels/${channel.id}`}
          onContextMenu={(event) => onChannelContextMenu(event, channel)}
          onMouseEnter={() => onNavigate?.(activeGuildId, channel.id)}
          onClick={() => onNavigateClick?.(activeGuildId, channel.id)}
          className={`flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-sm ${
            isActive || isConnectedHere
              ? "bg-[#404249] text-white"
              : "text-[#949ba4] hover:bg-[#35373c] hover:text-[#dbdee1]"
          }`}
        >
          <span className={isConnectedHere || participants.length > 0 ? "text-[#23a559]" : ""}>
            🔊
          </span>
          <span className="min-w-0 flex-1 truncate">{channel.name}</span>
          {isConnectedHere && (
            <span className="shrink-0 text-xs font-medium text-[#23a559]">{elapsed}</span>
          )}
        </Link>
      </HoverHint>
      {(participants.length > 0 || isConnectedHere) && (
        <div className="mt-0.5 space-y-0.5">
          {participants.length > 0 ? (
            participants.map((participant) => (
              <div
                key={participant.id}
                className="flex items-center gap-2 rounded px-2 py-1 pl-6 text-sm hover:bg-[#35373c]/60"
              >
                <div className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#5865f2] text-[10px] font-bold text-white">
                  {participant.name.charAt(0).toUpperCase()}
                  {participant.isSpeaking && (
                    <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#2b2d31] bg-[#23a559]" />
                  )}
                </div>
                <span
                  className={`truncate ${
                    participant.isSpeaking ? "text-[#23a559]" : "text-[#949ba4]"
                  }`}
                >
                  {participant.name}
                  {participant.isLocal ? " (You)" : ""}
                </span>
                {participant.isMuted && <span className="text-xs opacity-80">🔇</span>}
              </div>
            ))
          ) : (
            <div className="flex items-center gap-2 px-2 py-1 pl-6 text-sm text-[#949ba4]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#23a559]" />
              Connecting…
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function MemberList({
  guildId,
  onMemberContextMenu,
}: {
  guildId: string;
  onMemberContextMenu: (event: MouseEvent, member: MemberSummary) => void;
}) {
  const [members, setMembers] = useState<MemberSummary[]>([]);

  useEffect(() => {
    fetch(`/api/v1/guilds/${guildId}/members`)
      .then((r) => r.json())
      .then((data) => setMembers(data.members ?? []))
      .catch(() => setMembers([]));
  }, [guildId]);

  const gatewayHandlers = useMemo(
    () => ({
      onMemberAdd: (member: MemberSummary, eventGuildId: string) => {
        if (eventGuildId !== guildId) return;
        setMembers((prev) => {
          if (prev.some((item) => item.userId === member.userId)) return prev;
          return [...prev, member];
        });
      },
      onMemberUpdate: (member: MemberSummary, eventGuildId: string) => {
        if (eventGuildId !== guildId) return;
        setMembers((prev) =>
          prev.map((item) => (item.userId === member.userId ? member : item)),
        );
      },
      onMemberRemove: (userId: string, eventGuildId: string) => {
        if (eventGuildId !== guildId) return;
        setMembers((prev) => prev.filter((item) => item.userId !== userId));
      },
    }),
    [guildId],
  );

  useGatewaySubscription(gatewayHandlers);

  return (
    <div className="discord-scroll flex-1 overflow-y-auto px-2">
      {members.map((member) => (
        <div
          key={member.user.id}
          className="flex cursor-default items-center gap-2 rounded px-2 py-1.5 hover:bg-[#35373c]"
          onContextMenu={(event) => onMemberContextMenu(event, member)}
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#5865f2] text-xs font-bold">
            {member.user.username.charAt(0).toUpperCase()}
          </div>
          <SafeText
            value={member.nickname ?? member.user.username}
            className="truncate text-sm"
          />
        </div>
      ))}
    </div>
  );
}
