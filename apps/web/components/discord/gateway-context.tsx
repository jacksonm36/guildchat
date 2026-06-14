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
  gatewayOpcodes,
  type GatewayDispatchPayload,
  type GatewayMemberPayload,
  type GatewayMessagePayload,
} from "@repo/shared";

type GatewayStatus = "idle" | "connecting" | "ready" | "error";

type GatewayHandlers = {
  onMessageCreate?: (message: GatewayMessagePayload, guildId: string) => void;
  onMemberAdd?: (member: GatewayMemberPayload, guildId: string) => void;
  onMemberUpdate?: (member: GatewayMemberPayload, guildId: string) => void;
  onMemberRemove?: (userId: string, guildId: string) => void;
  onE2eKeysRequested?: (userId: string, guildId: string) => void;
};

type GatewayContextValue = {
  status: GatewayStatus;
  subscribe: (handlers: GatewayHandlers) => () => void;
};

const GatewayContext = createContext<GatewayContextValue | null>(null);

export function GatewayProvider({ children }: { children: ReactNode }) {
  const handlersRef = useRef(new Set<GatewayHandlers>());
  const [status, setStatus] = useState<GatewayStatus>("idle");
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const connectAttemptRef = useRef(0);
  const mountedRef = useRef(true);

  const subscribe = useCallback((handlers: GatewayHandlers) => {
    handlersRef.current.add(handlers);
    return () => {
      handlersRef.current.delete(handlers);
    };
  }, []);

  const dispatchEvent = useCallback((event: GatewayDispatchPayload) => {
    for (const handlers of handlersRef.current) {
      switch (event.t) {
        case "MESSAGE_CREATE":
          handlers.onMessageCreate?.(event.d.message, event.d.guildId);
          break;
        case "GUILD_MEMBER_ADD":
          handlers.onMemberAdd?.(event.d.member, event.d.guildId);
          break;
        case "GUILD_MEMBER_UPDATE":
          handlers.onMemberUpdate?.(event.d.member, event.d.guildId);
          break;
        case "GUILD_MEMBER_REMOVE":
          handlers.onMemberRemove?.(event.d.userId, event.d.guildId);
          break;
        case "E2E_KEYS_REQUESTED":
          handlers.onE2eKeysRequested?.(event.d.userId, event.d.guildId);
          break;
        default:
          break;
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    const clearTimers = () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (heartbeatTimerRef.current) {
        clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = null;
      }
    };

    const scheduleReconnect = () => {
      if (!mountedRef.current) return;
      clearTimers();
      const attempt = connectAttemptRef.current++;
      const delay = Math.min(1000 * 2 ** attempt, 30_000);
      reconnectTimerRef.current = setTimeout(() => {
        void connect();
      }, delay);
    };

    const connect = async () => {
      if (!mountedRef.current) return;
      setStatus("connecting");

      try {
        const response = await fetch("/api/v1/gateway/token");
        if (!response.ok) throw new Error("Failed to fetch gateway token");
        const data = (await response.json()) as { token?: string; url?: string };
        if (!data.token || !data.url) throw new Error("Invalid gateway token response");

        if (wsRef.current) {
          wsRef.current.close();
          wsRef.current = null;
        }

        const ws = new WebSocket(data.url);
        wsRef.current = ws;

        ws.onopen = () => {
          connectAttemptRef.current = 0;
          ws.send(JSON.stringify({ op: gatewayOpcodes.IDENTIFY, d: { token: data.token } }));
          heartbeatTimerRef.current = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ op: gatewayOpcodes.HEARTBEAT, d: null }));
            }
          }, 30_000);
        };

        ws.onmessage = (event) => {
          try {
            const frame = JSON.parse(String(event.data)) as {
              op?: number;
              t?: GatewayDispatchPayload["t"];
              d?: GatewayDispatchPayload extends { t: infer T; d: infer D }
                ? D
                : never;
            };

            if (frame.op === gatewayOpcodes.DISPATCH && frame.t && frame.d) {
              if (frame.t === "READY") {
                setStatus("ready");
                return;
              }
              dispatchEvent({ t: frame.t, d: frame.d } as GatewayDispatchPayload);
            }
          } catch {
            // ignore malformed frames
          }
        };

        ws.onclose = (event) => {
          wsRef.current = null;
          clearTimers();
          if (mountedRef.current) {
            setStatus("error");
            if (event.code === 4003) {
              connectAttemptRef.current = 0;
            }
            scheduleReconnect();
          }
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        if (mountedRef.current) {
          setStatus("error");
          scheduleReconnect();
        }
      }
    };

    void connect();

    return () => {
      mountedRef.current = false;
      clearTimers();
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [dispatchEvent]);

  const value = useMemo(
    () => ({
      status,
      subscribe,
    }),
    [status, subscribe],
  );

  return <GatewayContext.Provider value={value}>{children}</GatewayContext.Provider>;
}

export function useGateway() {
  const context = useContext(GatewayContext);
  if (!context) {
    throw new Error("useGateway must be used within GatewayProvider");
  }
  return context;
}

export function useGatewaySubscription(handlers: GatewayHandlers) {
  const { subscribe } = useGateway();

  useEffect(() => {
    return subscribe(handlers);
  }, [handlers, subscribe]);
}
