"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  decryptChannelMessage,
  encryptChannelMessage,
  formatFingerprint,
  generateChannelKey,
  generateIdentityKeyPair,
  parseEncryptedPayload,
  publicKeyFingerprint,
  serializeEncryptedPayload,
  voicePassphraseFromChannelKey,
  wrapChannelKeyForUser,
  unwrapChannelKeyForUser,
} from "@repo/crypto";
import { E2E_MESSAGE_VERSION } from "@repo/shared";
import type { MessageSummary } from "@/lib/discord-types";
import { useSession } from "next-auth/react";
import {
  accountIdentityDeviceId,
  clearLegacyStoredIdentity,
  loadStoredIdentity,
  pinPublicKey,
  registerChannelKeyMemoryGuard,
  saveStoredIdentity,
  verifyPinnedPublicKey,
  type StoredIdentity,
} from "@/lib/e2e-storage";
import { parseIdentityKeyBackupFile } from "@/lib/e2e-key-backup";
import { requestE2eKeyProvision, resetE2eProvisionThrottle } from "@/lib/e2e-provision";

type MemberPublicKey = {
  userId: string;
  deviceId: string;
  publicKey: string;
  fingerprint?: string;
};

type ChannelKeyResponse = {
  e2eEnabled?: boolean;
  wrappedKey?: string | null;
  bootstrapAllowed?: boolean;
  hasChannelKeys?: boolean;
  custodianPublicKey?: string | null;
  needsCustodianBundle?: boolean;
};

type E2EContextValue = {
  ready: boolean;
  identity: StoredIdentity | null;
  needsIdentitySetup: boolean;
  keyError: string | null;
  ensureChannelKeys: (guildId: string, channelId: string) => Promise<boolean>;
  encryptOutgoingMessage: (
    guildId: string,
    channelId: string,
    plaintext: string,
  ) => Promise<{ ciphertext: string; encryptionVersion: string }>;
  decryptIncomingMessage: (
    guildId: string,
    channelId: string,
    message: MessageSummary,
  ) => Promise<string | null>;
  getVoicePassphrase: (guildId: string, channelId: string) => Promise<string | null>;
  distributeKeysToMember: (guildId: string, userId: string) => Promise<void>;
  shareKeysWithGuild: (guildId: string, exceptUserId?: string) => Promise<void>;
  saveRecoveryKeysForGuild: (guildId: string) => Promise<number>;
  saveRecoveryKeysForAllGuilds: () => Promise<{ guilds: number; channels: number }>;
  restoreIdentityFromBackup: (
    fileContents: string,
    passphrase: string,
  ) => Promise<{ fingerprint: string }>;
  createNewAccountIdentity: () => Promise<{ fingerprint: string }>;
  clearKeyError: () => void;
};

const E2EContext = createContext<E2EContextValue | null>(null);

function channelCacheKey(guildId: string, channelId: string) {
  return `${guildId}:${channelId}`;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function E2EProvider({ children }: { children: ReactNode }) {
  const { data: session } = useSession();
  const userId = session?.user?.id;
  const authSessionId = session?.user?.authSessionId;

  const [ready, setReady] = useState(false);
  const [identity, setIdentity] = useState<StoredIdentity | null>(null);
  const [needsIdentitySetup, setNeedsIdentitySetup] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const channelKeysRef = useRef(new Map<string, string>());
  const bootstrappingRef = useRef(new Set<string>());
  const keyShareRequestedRef = useRef(new Set<string>());
  const loadChannelKeyInFlightRef = useRef(new Map<string, Promise<string | null>>());
  const identityInitRef = useRef<{
    userKey: string;
    promise: Promise<StoredIdentity | null>;
  } | null>(null);

  useEffect(() => {
    registerChannelKeyMemoryGuard(() => {
      channelKeysRef.current.clear();
    });
    void clearLegacyStoredIdentity();
  }, []);

  useEffect(() => {
    if (!userId || !authSessionId) {
      setIdentity(null);
      setNeedsIdentitySetup(false);
      setReady(false);
      return;
    }

    let cancelled = false;

    const persistAccountIdentity = async (stored: StoredIdentity) => {
      const response = await fetch("/api/v1/me/e2e/account-identity", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicKey: stored.publicKey,
          privateKey: stored.privateKey,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to store account encryption identity");
      }

      const regData = (await response.json()) as {
        identity?: { fingerprint?: string };
      };
      if (
        regData.identity?.fingerprint &&
        regData.identity.fingerprint !== (await publicKeyFingerprint(stored.publicKey))
      ) {
        throw new Error(
          "Server returned a different encryption key fingerprint — possible interception.",
        );
      }

      await saveStoredIdentity(userId, stored);
      return stored;
    };

    const initIdentity = async (): Promise<StoredIdentity | null> => {
      const deviceId = accountIdentityDeviceId();

      const serverResponse = await fetch("/api/v1/me/e2e/account-identity");
      if (serverResponse.ok) {
        const serverData = (await serverResponse.json()) as {
          identity?: {
            deviceId: string;
            publicKey: string;
            privateKey: string;
            fingerprint?: string;
          } | null;
        };

        if (serverData.identity?.publicKey && serverData.identity.privateKey) {
          const fromServer: StoredIdentity = {
            deviceId: serverData.identity.deviceId || deviceId,
            publicKey: serverData.identity.publicKey,
            privateKey: serverData.identity.privateKey,
          };
          await saveStoredIdentity(userId, fromServer);
          await fetch("/api/v1/me/identity-key", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              deviceId: fromServer.deviceId,
              publicKey: fromServer.publicKey,
            }),
          }).catch(() => undefined);
          return fromServer;
        }
      }

      const local = await loadStoredIdentity(userId, authSessionId);
      if (local) {
        return persistAccountIdentity(local);
      }

      return null;
    };

    if (identityInitRef.current?.userKey !== userId) {
      identityInitRef.current = { userKey: userId, promise: initIdentity() };
    }

    void identityInitRef.current.promise
      .then(async (stored) => {
        if (!cancelled) {
          if (stored) {
            setIdentity(stored);
            setNeedsIdentitySetup(false);
            await requestE2eKeyProvision(true);
          } else {
            setIdentity(null);
            setNeedsIdentitySetup(true);
          }
          setReady(true);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setKeyError(
            error instanceof Error
              ? error.message
              : "Encryption identity could not be initialized",
          );
          setReady(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [userId, authSessionId]);

  const fetchMemberKeys = useCallback(async (guildId: string) => {
    const response = await fetch(`/api/v1/guilds/${guildId}/e2e/keys`);
    if (!response.ok) return [] as MemberPublicKey[];
    const data = (await response.json()) as { keys?: MemberPublicKey[] };
    const keys = data.keys ?? [];

    const trusted: MemberPublicKey[] = [];

    for (const member of keys) {
      const fingerprint =
        member.fingerprint ?? (await publicKeyFingerprint(member.publicKey));
      const status = await verifyPinnedPublicKey(
        member.userId,
        fingerprint,
        member.deviceId,
      );
      if (status === "new") {
        await pinPublicKey(member.userId, fingerprint, member.deviceId);
      } else if (status === "changed") {
        setKeyError(
          `Security warning: a member's encryption key changed for this login session (${formatFingerprint(fingerprint)}). Keys were updated from the server.`,
        );
        await pinPublicKey(member.userId, fingerprint, member.deviceId);
      }
      trusted.push({ ...member, fingerprint });
    }

    return trusted;
  }, []);

  const fetchChannelKeyBundle = useCallback(
    async (
      guildId: string,
      channelId: string,
      deviceId: string,
    ): Promise<ChannelKeyResponse | null> => {
      const response = await fetch(
        `/api/v1/guilds/${guildId}/channels/${channelId}/e2e/key?deviceId=${encodeURIComponent(deviceId)}`,
      );
      if (!response.ok) return null;
      return (await response.json()) as ChannelKeyResponse;
    },
    [],
  );

  const unwrapAndCache = useCallback(
    async (
      cacheKey: string,
      wrappedKey: string,
      currentIdentity: StoredIdentity,
    ) => {
      const channelKey = await unwrapChannelKeyForUser(
        wrappedKey,
        currentIdentity.publicKey,
        currentIdentity.privateKey,
      );
      channelKeysRef.current.set(cacheKey, channelKey);
      return channelKey;
    },
    [],
  );

  const uploadCustodianBundle = useCallback(
    async (
      guildId: string,
      channelId: string,
      channelKey: string,
      custodianPublicKey: string | null | undefined,
    ) => {
      if (!custodianPublicKey) return;

      const wrappedKey = await wrapChannelKeyForUser(channelKey, custodianPublicKey);
      await fetch(
        `/api/v1/guilds/${guildId}/channels/${channelId}/e2e/custodian-key`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ wrappedKey }),
        },
      ).catch(() => undefined);
    },
    [],
  );

  const loadChannelKey = useCallback(
    async (
      guildId: string,
      channelId: string,
      currentIdentity: StoredIdentity,
      options?: { silent?: boolean },
    ): Promise<string | null> => {
      const cacheKey = channelCacheKey(guildId, channelId);
      const cached = channelKeysRef.current.get(cacheKey);
      if (cached) return cached;

      const inFlight = loadChannelKeyInFlightRef.current.get(cacheKey);
      if (inFlight) return inFlight;

      const loadPromise = (async (): Promise<string | null> => {
        const reportError = (message: string) => {
          if (!options?.silent) {
            setKeyError(message);
          }
        };

        let data = await fetchChannelKeyBundle(
          guildId,
          channelId,
          currentIdentity.deviceId,
        );
        if (!data?.e2eEnabled) return null;

        if (data.wrappedKey) {
          try {
            const channelKey = await unwrapAndCache(cacheKey, data.wrappedKey, currentIdentity);
            if (data.needsCustodianBundle && data.custodianPublicKey) {
              void uploadCustodianBundle(
                guildId,
                channelId,
                channelKey,
                data.custodianPublicKey,
              );
            }
            setKeyError(null);
            return channelKey;
          } catch {
            reportError("Could not unlock channel encryption keys for this device.");
            return null;
          }
        }

        if (data.hasChannelKeys && !data.bootstrapAllowed) {
          await requestE2eKeyProvision();

          const requestKey = `${guildId}:${channelId}`;
          if (!keyShareRequestedRef.current.has(requestKey)) {
            keyShareRequestedRef.current.add(requestKey);
            await fetch(`/api/v1/guilds/${guildId}/e2e/request-keys`, {
              method: "POST",
            }).catch(() => undefined);
          }

          for (let attempt = 0; attempt < 4; attempt += 1) {
            await sleep(attempt === 0 ? 0 : 1_200);
            data = await fetchChannelKeyBundle(
              guildId,
              channelId,
              currentIdentity.deviceId,
            );
            if (data?.wrappedKey) {
              try {
                const channelKey = await unwrapAndCache(
                  cacheKey,
                  data.wrappedKey,
                  currentIdentity,
                );
                if (data.needsCustodianBundle && data.custodianPublicKey) {
                  void uploadCustodianBundle(
                    guildId,
                    channelId,
                    channelKey,
                    data.custodianPublicKey,
                  );
                }
                setKeyError(null);
                return channelKey;
              } catch {
                reportError("Could not unlock channel encryption keys for this device.");
                return null;
              }
            }

            if (attempt === 2) {
              await requestE2eKeyProvision(true);
            }
          }

          reportError("Server is issuing encryption keys — refresh in a moment.");
          return null;
        }

        if (!data.bootstrapAllowed) return null;

        if (bootstrappingRef.current.has(cacheKey)) return null;
        bootstrappingRef.current.add(cacheKey);

        try {
          const channelKey = await generateChannelKey();
          const ownWrapped = await wrapChannelKeyForUser(
            channelKey,
            currentIdentity.publicKey,
          );

          const putResponse = await fetch(
            `/api/v1/guilds/${guildId}/channels/${channelId}/e2e/key`,
            {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                wrappedKey: ownWrapped,
                deviceId: currentIdentity.deviceId,
              }),
            },
          );

          if (putResponse.status === 409) {
            const retry = await fetchChannelKeyBundle(
              guildId,
              channelId,
              currentIdentity.deviceId,
            );
            if (retry?.wrappedKey) {
              const key = await unwrapAndCache(cacheKey, retry.wrappedKey, currentIdentity);
              setKeyError(null);
              return key;
            }
            reportError("Another member set up encryption first — retry in a moment.");
            return null;
          }

          if (!putResponse.ok) {
            reportError("Could not initialize channel encryption.");
            return null;
          }

          const memberKeys = await fetchMemberKeys(guildId);
          const bundles = await Promise.all(
            memberKeys
              .filter((member) => member.publicKey !== currentIdentity.publicKey)
              .map(async (member) => ({
                userId: member.userId,
                deviceId: member.deviceId,
                wrappedKey: await wrapChannelKeyForUser(channelKey, member.publicKey),
              })),
          );

          if (bundles.length > 0) {
            await fetch(`/api/v1/guilds/${guildId}/channels/${channelId}/e2e/keys`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ bundles }),
            });
          }

          channelKeysRef.current.set(cacheKey, channelKey);
          setKeyError(null);

          if (data?.custodianPublicKey) {
            void uploadCustodianBundle(
              guildId,
              channelId,
              channelKey,
              data.custodianPublicKey,
            );
          }

          return channelKey;
        } finally {
          bootstrappingRef.current.delete(cacheKey);
        }
      })();

      loadChannelKeyInFlightRef.current.set(cacheKey, loadPromise);
      try {
        return await loadPromise;
      } finally {
        loadChannelKeyInFlightRef.current.delete(cacheKey);
      }
    },
    [fetchChannelKeyBundle, fetchMemberKeys, unwrapAndCache, uploadCustodianBundle],
  );

  const ensureChannelKeys = useCallback(
    async (guildId: string, channelId: string) => {
      if (!identity) return false;
      const key = await loadChannelKey(guildId, channelId, identity);
      return Boolean(key);
    },
    [identity, loadChannelKey],
  );

  const encryptOutgoingMessage = useCallback(
    async (guildId: string, channelId: string, plaintext: string) => {
      if (!identity) throw new Error("E2EE identity not ready");
      const channelKey = await loadChannelKey(guildId, channelId, identity);
      if (!channelKey) {
        throw new Error(
          keyError ?? "Channel encryption key unavailable — open the channel and wait for keys.",
        );
      }

      const encrypted = await encryptChannelMessage(channelKey, plaintext);
      return {
        ciphertext: serializeEncryptedPayload(encrypted),
        encryptionVersion: E2E_MESSAGE_VERSION,
      };
    },
    [identity, keyError, loadChannelKey],
  );

  const decryptIncomingMessage = useCallback(
    async (guildId: string, channelId: string, message: MessageSummary) => {
      if (!message.ciphertext) {
        return message.content;
      }
      if (!identity) {
        return null;
      }

      const cacheKey = channelCacheKey(guildId, channelId);
      let channelKey = channelKeysRef.current.get(cacheKey) ?? null;
      if (!channelKey) {
        channelKey = await loadChannelKey(guildId, channelId, identity, { silent: true });
      }
      if (!channelKey) {
        return null;
      }

      try {
        const payload = parseEncryptedPayload(message.ciphertext);
        return await decryptChannelMessage(
          channelKey,
          payload.nonce,
          payload.ciphertext,
        );
      } catch {
        return null;
      }
    },
    [identity, loadChannelKey],
  );

  const getVoicePassphrase = useCallback(
    async (guildId: string, channelId: string) => {
      if (!identity) return null;
      const channelKey = await loadChannelKey(guildId, channelId, identity);
      if (!channelKey) return null;
      return voicePassphraseFromChannelKey(channelKey);
    },
    [identity, loadChannelKey],
  );

  const distributeKeysToMember = useCallback(
    async (guildId: string, targetUserId: string) => {
      if (!identity) return;

      const memberKeys = await fetchMemberKeys(guildId);
      const targetDevices = memberKeys.filter((member) => member.userId === targetUserId);
      if (targetDevices.length === 0) return;

      const channelsResponse = await fetch(`/api/v1/guilds/${guildId}/e2e/channels`);
      if (!channelsResponse.ok) return;
      const channelsData = (await channelsResponse.json()) as {
        channels?: { id: string }[];
      };
      const channels = channelsData.channels ?? [];

      for (const channel of channels) {
        const channelKey = await loadChannelKey(guildId, channel.id, identity);
        if (!channelKey) continue;

        const bundleResponse = await fetchChannelKeyBundle(
          guildId,
          channel.id,
          identity.deviceId,
        );
        if (bundleResponse?.needsCustodianBundle && bundleResponse.custodianPublicKey) {
          void uploadCustodianBundle(
            guildId,
            channel.id,
            channelKey,
            bundleResponse.custodianPublicKey,
          );
        }

        const bundles = await Promise.all(
          targetDevices.map(async (target) => ({
            userId: target.userId,
            deviceId: target.deviceId,
            wrappedKey: await wrapChannelKeyForUser(channelKey, target.publicKey),
          })),
        );

        await fetch(`/api/v1/guilds/${guildId}/channels/${channel.id}/e2e/keys`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bundles }),
        }).catch(() => undefined);
      }
    },
    [fetchChannelKeyBundle, fetchMemberKeys, identity, loadChannelKey, uploadCustodianBundle],
  );

  const shareKeysWithGuild = useCallback(
    async (guildId: string, exceptUserId?: string) => {
      if (!identity) return;

      const response = await fetch(`/api/v1/guilds/${guildId}/members`);
      if (!response.ok) return;

      const data = (await response.json()) as {
        members?: { userId: string }[];
      };

      for (const member of data.members ?? []) {
        if (exceptUserId && member.userId === exceptUserId) continue;
        await distributeKeysToMember(guildId, member.userId);
      }
    },
    [distributeKeysToMember, identity],
  );

  const saveRecoveryKeysForGuild = useCallback(
    async (guildId: string) => {
      if (!identity) return 0;

      const response = await fetch(`/api/v1/guilds/${guildId}/e2e/channels`);
      if (!response.ok) return 0;

      const data = (await response.json()) as { channels?: { id: string }[] };
      let synced = 0;

      for (const channel of data.channels ?? []) {
        const hasKey = await ensureChannelKeys(guildId, channel.id);
        if (hasKey) synced += 1;
      }

      return synced;
    },
    [ensureChannelKeys, identity],
  );

  const saveRecoveryKeysForAllGuilds = useCallback(async () => {
    if (!identity) return { guilds: 0, channels: 0 };

    const response = await fetch("/api/v1/guilds");
    if (!response.ok) return { guilds: 0, channels: 0 };

    const data = (await response.json()) as { guilds?: { id: string }[] };
    let guilds = 0;
    let channels = 0;

    for (const guild of data.guilds ?? []) {
      const synced = await saveRecoveryKeysForGuild(guild.id);
      if (synced > 0) {
        guilds += 1;
        channels += synced;
      }
    }

    return { guilds, channels };
  }, [identity, saveRecoveryKeysForGuild]);

  const restoreIdentityFromBackup = useCallback(
    async (fileContents: string, passphrase: string) => {
      if (!userId || !authSessionId) {
        throw new Error("Sign in before restoring an encryption backup");
      }

      const payload = await parseIdentityKeyBackupFile(fileContents, passphrase);
      if (payload.userId !== userId) {
        throw new Error("This backup belongs to a different account.");
      }

      const stored: StoredIdentity = {
        deviceId: payload.deviceId || accountIdentityDeviceId(),
        publicKey: payload.publicKey,
        privateKey: payload.privateKey,
      };

      const response = await fetch("/api/v1/me/e2e/account-identity", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicKey: stored.publicKey,
          privateKey: stored.privateKey,
        }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Failed to restore encryption identity on the server");
      }

      const regData = (await response.json()) as {
        identity?: { fingerprint?: string };
      };
      const fingerprint =
        regData.identity?.fingerprint ??
        payload.fingerprint ??
        (await publicKeyFingerprint(stored.publicKey));

      await saveStoredIdentity(userId, stored);
      channelKeysRef.current.clear();
      keyShareRequestedRef.current.clear();
      loadChannelKeyInFlightRef.current.clear();
      resetE2eProvisionThrottle();
      identityInitRef.current = { userKey: userId, promise: Promise.resolve(stored) };
      setIdentity(stored);
      setNeedsIdentitySetup(false);
      setKeyError(null);
      await requestE2eKeyProvision(true);

      return { fingerprint };
    },
    [authSessionId, userId],
  );

  const createNewAccountIdentity = useCallback(async () => {
    if (!userId || !authSessionId) {
      throw new Error("Sign in before creating an encryption identity");
    }

    const deviceId = accountIdentityDeviceId();
    const keypair = await generateIdentityKeyPair();
    const stored: StoredIdentity = {
      deviceId,
      publicKey: keypair.publicKey,
      privateKey: keypair.privateKey,
    };

    const response = await fetch("/api/v1/me/e2e/account-identity", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        publicKey: stored.publicKey,
        privateKey: stored.privateKey,
      }),
    });

    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      throw new Error(data?.error ?? "Failed to create encryption identity on the server");
    }

    const regData = (await response.json()) as {
      identity?: { fingerprint?: string };
    };
    const fingerprint =
      regData.identity?.fingerprint ?? (await publicKeyFingerprint(stored.publicKey));

    await saveStoredIdentity(userId, stored);
    channelKeysRef.current.clear();
    keyShareRequestedRef.current.clear();
    loadChannelKeyInFlightRef.current.clear();
    resetE2eProvisionThrottle();
    identityInitRef.current = { userKey: userId, promise: Promise.resolve(stored) };
    setIdentity(stored);
    setNeedsIdentitySetup(false);
    setKeyError(null);
    await requestE2eKeyProvision(true);

    return { fingerprint };
  }, [authSessionId, userId]);

  const clearKeyError = useCallback(() => setKeyError(null), []);

  const value = useMemo(
    () => ({
      ready,
      identity,
      needsIdentitySetup,
      keyError,
      ensureChannelKeys,
      encryptOutgoingMessage,
      decryptIncomingMessage,
      getVoicePassphrase,
      distributeKeysToMember,
      shareKeysWithGuild,
      saveRecoveryKeysForGuild,
      saveRecoveryKeysForAllGuilds,
      restoreIdentityFromBackup,
      createNewAccountIdentity,
      clearKeyError,
    }),
    [
      ready,
      identity,
      needsIdentitySetup,
      keyError,
      ensureChannelKeys,
      encryptOutgoingMessage,
      decryptIncomingMessage,
      getVoicePassphrase,
      distributeKeysToMember,
      shareKeysWithGuild,
      saveRecoveryKeysForGuild,
      saveRecoveryKeysForAllGuilds,
      restoreIdentityFromBackup,
      createNewAccountIdentity,
      clearKeyError,
    ],
  );

  return <E2EContext.Provider value={value}>{children}</E2EContext.Provider>;
}

export function useE2E() {
  const context = useContext(E2EContext);
  if (!context) {
    throw new Error("useE2E must be used within E2EProvider");
  }
  return context;
}
