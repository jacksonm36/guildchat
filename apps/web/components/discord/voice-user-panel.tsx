"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { useVoicePresence } from "./voice-presence-context";
import { useVoiceSession } from "./voice-session-context";
import { VoiceSettingsMenu } from "./voice-settings-menu";
import { HoverHint } from "./hover-hint";
import {
  CameraOffIcon,
  ChevronDownIcon,
  HeadphonesIcon,
  HeadphonesMutedIcon,
  MicIcon,
  MicMutedIcon,
  PhoneDisconnectIcon,
  ScreenShareIcon,
  SignalIcon,
} from "./voice-icons";

function PanelIconButton({
  label,
  hint,
  active,
  danger,
  disabled,
  onClick,
  children,
}: {
  label: string;
  hint?: string;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <HoverHint label={label} description={hint}>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={onClick}
        className={`flex h-8 w-8 items-center justify-center rounded transition disabled:cursor-not-allowed disabled:opacity-40 ${
          danger
            ? "text-[#dbdee1] hover:bg-[#3f4147] hover:text-white"
            : active
              ? "bg-[#3f4147] text-[#ed4245]"
              : "text-[#b5bac1] hover:bg-[#3f4147] hover:text-[#dbdee1]"
        }`}
      >
        {children}
      </button>
    </HoverHint>
  );
}

function QuickActionButton({
  label,
  hint,
  disabled,
  children,
}: {
  label: string;
  hint?: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <HoverHint label={label} description={hint} side="top">
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        className="flex h-9 flex-1 items-center justify-center rounded bg-[#383a40] text-[#b5bac1] transition hover:bg-[#404249] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        {children}
      </button>
    </HoverHint>
  );
}

type SessionUser = {
  id: string;
  name?: string | null;
  isAdmin?: boolean;
};

export function VoiceUserPanel({
  sessionUser,
  onUserContextMenu,
}: {
  sessionUser: SessionUser;
  onUserContextMenu: (event: MouseEvent) => void;
}) {
  const { presence, controls } = useVoicePresence();
  const displayName = sessionUser.name ?? "User";
  const inVoice = presence.connected && presence.channelName;

  const micMuted = !presence.isMicEnabled;
  const deafened = presence.isDeafened;
  const voiceChannelHref =
    presence.channelId && presence.guildId
      ? `/app/guilds/${presence.guildId}/channels/${presence.channelId}`
      : null;
  const { joinError } = useVoiceSession();

  return (
    <div className="bg-[#232428]" onContextMenu={onUserContextMenu}>
      {joinError && !inVoice && (
        <div className="border-b border-[#1f2023] px-2 py-1.5 text-[10px] leading-snug text-[#ed4245]">
          {joinError}
        </div>
      )}
      {inVoice && (
        <div className="border-b border-[#1f2023] bg-[#232428] px-2 py-2">
          <div className="mb-2 flex items-center gap-2">
            <SignalIcon className="h-4 w-4 shrink-0 text-[#23a559]" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold leading-tight text-[#23a559]">Voice Connected</p>
              {voiceChannelHref ? (
                <HoverHint
                  label={presence.channelName ?? "Voice channel"}
                  description="Open this voice channel"
                  block
                >
                  <Link
                    href={voiceChannelHref}
                    className="block truncate text-xs text-[#dbdee1] hover:underline"
                  >
                    {presence.channelName}
                  </Link>
                </HoverHint>
              ) : (
                <p className="truncate text-xs text-[#dbdee1]">{presence.channelName}</p>
              )}
              {joinError && (
                <p className="truncate text-[10px] text-[#ed4245]" title={joinError}>
                  {joinError}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <PanelIconButton
                label="Connection quality"
                hint="Your connection to the voice server"
                disabled
              >
                <SignalIcon className="h-4 w-4 text-[#23a559]" />
              </PanelIconButton>
              <PanelIconButton
                label="Disconnect"
                hint="Leave the voice channel"
                danger
                disabled={!controls}
                onClick={() => void controls?.disconnect()}
              >
                <PhoneDisconnectIcon className="h-[18px] w-[18px]" />
              </PanelIconButton>
            </div>
          </div>

          <div className="flex gap-1">
            <QuickActionButton
              label="Camera"
              hint="Video is not available yet"
              disabled
            >
              <CameraOffIcon className="h-5 w-5" />
            </QuickActionButton>
            <QuickActionButton
              label="Screen share"
              hint="Share your screen (coming soon)"
              disabled
            >
              <ScreenShareIcon className="h-5 w-5" />
            </QuickActionButton>
          </div>
        </div>
      )}

      <div className="flex h-[52px] items-center gap-2 px-2">
        <div className="relative shrink-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#5865f2] text-xs font-bold text-white">
            {displayName.charAt(0).toUpperCase()}
          </div>
          {inVoice && (
            <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#232428] bg-[#23a559]" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-[#f2f3f5]">{displayName}</p>
          <p className="truncate text-xs text-[#949ba4]">
            {inVoice
              ? deafened
                ? "Deafened"
                : micMuted
                  ? "Muted"
                  : "In voice"
              : sessionUser.isAdmin
                ? "Admin"
                : "Online"}
          </p>
        </div>

        <div className="flex shrink-0 items-center">
          {inVoice && (
            <>
              <div className="flex items-center">
                <PanelIconButton
                  label={micMuted ? "Unmute" : "Mute"}
                  hint={
                    deafened
                      ? "Undeafen to use your microphone"
                      : micMuted
                        ? "Others will hear you again"
                        : "Others won't hear you"
                  }
                  active={micMuted}
                  disabled={!controls || deafened}
                  onClick={() => void controls?.toggleMic()}
                >
                  {micMuted || deafened ? (
                    <MicMutedIcon className="h-5 w-5" />
                  ) : (
                    <MicIcon className="h-5 w-5" />
                  )}
                </PanelIconButton>
                <ChevronDownIcon className="-ml-1 h-3 w-3 text-[#949ba4]" />
              </div>
              <div className="flex items-center">
                <PanelIconButton
                  label={deafened ? "Undeafen" : "Deafen"}
                  hint={
                    deafened
                      ? "Restore incoming audio and your microphone"
                      : "Mute all incoming audio and your microphone"
                  }
                  active={deafened}
                  disabled={!controls}
                  onClick={() => void controls?.toggleDeafen()}
                >
                  {deafened ? (
                    <HeadphonesMutedIcon className="h-5 w-5" />
                  ) : (
                    <HeadphonesIcon className="h-5 w-5" />
                  )}
                </PanelIconButton>
                <ChevronDownIcon className="-ml-1 h-3 w-3 text-[#949ba4]" />
              </div>
            </>
          )}
          <VoiceSettingsMenu
            label="Voice & device settings"
            description="Microphone, speaker, and audio processing"
          />
          <HoverHint label="Active sessions" description="Revoke sign-in tokens after a breach">
            <Link
              href="/app/account/sessions"
              className="ml-1 text-[10px] text-[#949ba4] hover:text-white"
            >
              Sessions
            </Link>
          </HoverHint>
          {sessionUser.isAdmin && (
            <HoverHint label="Admin panel" description="Manage users and platform settings">
              <Link
                href="/app/admin"
                className="ml-1 text-[10px] text-[#949ba4] hover:text-white"
              >
                Admin
              </Link>
            </HoverHint>
          )}
        </div>
      </div>
    </div>
  );
}
