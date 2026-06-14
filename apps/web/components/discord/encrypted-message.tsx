"use client";

import { useEffect, useState } from "react";
import type { MessageSummary } from "@/lib/discord-types";
import { SafeText } from "@/components/safe-text";
import { useE2E } from "./e2e-context";

export function EncryptedMessageBody({
  guildId,
  message,
  fallback = "[Encrypted message]",
}: {
  guildId: string;
  message: MessageSummary;
  fallback?: string;
}) {
  const { decryptIncomingMessage } = useE2E();
  const [text, setText] = useState<string | null>(message.content);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (message.content) {
      setText(message.content);
      setFailed(false);
      return;
    }

    if (!message.ciphertext) {
      setText(fallback);
      return;
    }

    let cancelled = false;
    void decryptIncomingMessage(guildId, message.channelId, message).then((decrypted) => {
      if (cancelled) return;
      if (decrypted) {
        setText(decrypted);
        setFailed(false);
      } else {
        setText(fallback);
        setFailed(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [decryptIncomingMessage, fallback, guildId, message]);

  return (
    <SafeText
      as="p"
      value={text ?? "Decrypting…"}
      className={`whitespace-pre-wrap text-[#dbdee1] ${failed ? "italic opacity-70" : ""}`}
    />
  );
}
