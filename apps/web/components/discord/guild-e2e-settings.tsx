"use client";

import { useCallback, useEffect, useState } from "react";
import { useE2E } from "./e2e-context";
import { HoverHint } from "./hover-hint";

type ChannelStatus = {
  id: string;
  name: string;
  hasRecoveryCopy: boolean;
  hasKeys: boolean;
};

type E2eStatus = {
  custodianEnabled: boolean;
  custodianReady: boolean;
  memberCount: number;
  membersWithIdentityKeys: number;
  channels: ChannelStatus[];
};

type Props = {
  guildId: string;
  onMessage: (message: string) => void;
  onError: (error: string) => void;
};

export function GuildE2eSettings({ guildId, onMessage, onError }: Props) {
  const { ready, identity, saveRecoveryKeysForGuild } = useE2E();
  const [status, setStatus] = useState<E2eStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"recovery" | "provision" | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/v1/guilds/${guildId}/e2e/status`);
      const data = await response.json();
      if (!response.ok) {
        onError(data.error ?? "Failed to load encryption status");
        setStatus(null);
        return;
      }
      setStatus(data as E2eStatus);
    } catch {
      onError("Failed to load encryption status");
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, [guildId, onError]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function saveRecoveryFromDevice() {
    if (!ready || !identity) {
      onError("Sign in on this device first so encryption keys can be unlocked.");
      return;
    }

    setBusy("recovery");
    onMessage("");
    onError("");

    try {
      const synced = await saveRecoveryKeysForGuild(guildId);
      await loadStatus();

      if (synced === 0) {
        onError(
          "No channel keys found on this device. Open each encrypted channel once, then try again.",
        );
        return;
      }

      onMessage(
        `Saved recovery copies for ${synced} channel${synced === 1 ? "" : "s"} from this device.`,
      );
    } catch {
      onError("Failed to save recovery keys from this device");
    } finally {
      setBusy(null);
    }
  }

  async function provisionAllMembers() {
    setBusy("provision");
    onMessage("");
    onError("");

    try {
      const response = await fetch(`/api/v1/guilds/${guildId}/e2e/provision-all`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) {
        onError(data.error ?? "Failed to issue keys");
        return;
      }

      await loadStatus();

      const missing = (data.channelsWithoutRecovery ?? []) as { name: string }[];
      const provisioned = Number(data.provisioned ?? 0);
      const pending = Number(data.membersPendingIdentity ?? 0);

      let message = `Issued ${provisioned} key bundle${provisioned === 1 ? "" : "s"} to members.`;
      if (pending > 0) {
        message += ` ${pending} member${pending === 1 ? "" : "s"} still need to sign in once.`;
      }
      if (missing.length > 0) {
        message += ` Missing recovery for: ${missing.map((c) => c.name).join(", ")}.`;
      }
      onMessage(message);
    } catch {
      onError("Failed to issue keys to members");
    } finally {
      setBusy(null);
    }
  }

  const channelsMissingRecovery =
    status?.channels.filter((channel) => channel.hasKeys && !channel.hasRecoveryCopy) ?? [];

  return (
    <div className="space-y-4 border-t border-[#1e1f22] pt-6">
      <div>
        <h3 className="text-lg font-semibold text-white">Encryption &amp; keys</h3>
        <p className="mt-1 text-sm text-[#949ba4]">
          Let the server issue channel keys to members automatically. Save a recovery copy from
          your device first so the server can wrap keys for everyone.
        </p>
      </div>

      {loading && <p className="text-sm text-[#949ba4]">Loading encryption status…</p>}

      {!loading && status && (
        <>
          {!status.custodianEnabled && (
            <p className="rounded bg-[#1e1f22] px-3 py-2 text-sm text-[#faa61a]">
              Server key custodian is disabled. Set{" "}
              <code className="text-[#dbdee1]">E2EE_SERVER_CUSTODIAN=true</code> to enable
              automatic key distribution.
            </p>
          )}

          {status.custodianEnabled && (
            <dl className="grid gap-2 text-sm text-[#dbdee1] sm:grid-cols-2">
              <div>
                <dt className="text-[#949ba4]">Recovery custodian</dt>
                <dd>{status.custodianReady ? "Ready" : "Not initialized"}</dd>
              </div>
              <div>
                <dt className="text-[#949ba4]">Members with device keys</dt>
                <dd>
                  {status.membersWithIdentityKeys} / {status.memberCount}
                </dd>
              </div>
            </dl>
          )}

          {status.channels.length > 0 && (
            <ul className="space-y-2 text-sm">
              {status.channels.map((channel) => (
                <li
                  key={channel.id}
                  className="flex items-center justify-between rounded bg-[#1e1f22] px-3 py-2 text-[#dbdee1]"
                >
                  <span>#{channel.name}</span>
                  <span className="text-[#949ba4]">
                    {channel.hasRecoveryCopy
                      ? "Recovery saved"
                      : channel.hasKeys
                        ? "Needs recovery copy"
                        : "No keys yet"}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {status.channels.length === 0 && (
            <p className="text-sm text-[#949ba4]">No encrypted channels in this server yet.</p>
          )}

          <div className="flex flex-wrap gap-3">
            <HoverHint
              label="Save recovery keys"
              description="Upload channel key recovery copies from this signed-in device"
              block
            >
              <button
                type="button"
                onClick={() => void saveRecoveryFromDevice()}
                disabled={!status.custodianEnabled || busy !== null}
                className="rounded bg-[#404249] px-4 py-2 text-sm text-white hover:bg-[#4e5058] disabled:opacity-50"
              >
                {busy === "recovery" ? "Saving…" : "Save recovery keys from this device"}
              </button>
            </HoverHint>
            <HoverHint
              label="Issue keys to all members"
              description="Wrap and deliver channel keys to every member who has signed in"
              block
            >
              <button
                type="button"
                onClick={() => void provisionAllMembers()}
                disabled={
                  !status.custodianEnabled ||
                  busy !== null ||
                  channelsMissingRecovery.length > 0
                }
                className="rounded bg-[#5865f2] px-4 py-2 text-sm text-white hover:bg-[#4752c4] disabled:opacity-50"
              >
                {busy === "provision" ? "Issuing…" : "Issue keys to all members"}
              </button>
            </HoverHint>
          </div>

          {channelsMissingRecovery.length > 0 && status.custodianEnabled && (
            <p className="text-sm text-[#faa61a]">
              Save recovery keys from a device that can read{" "}
              {channelsMissingRecovery.map((c) => `#${c.name}`).join(", ")} before issuing keys
              to all members.
            </p>
          )}
        </>
      )}
    </div>
  );
}
