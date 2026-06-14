import { createServer } from "node:http";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import {
  assertProductionSecrets,
  gatewayOpcodes,
  verifyGatewayToken,
  type GatewayDispatchPayload,
  type GatewayInboundFrame,
  type GatewayInvalidateBody,
  type GatewayPublishBody,
} from "@repo/shared";
import { WebSocketServer, type WebSocket } from "ws";

assertProductionSecrets("gateway");

const PORT = Number(process.env.GATEWAY_PORT ?? 4000);
const HOST = process.env.GATEWAY_HOST ?? "0.0.0.0";
const MAX_CONNECTIONS = Number(process.env.GATEWAY_MAX_CONNECTIONS ?? 1000);
const HEARTBEAT_TIMEOUT_MS = Number(
  process.env.GATEWAY_HEARTBEAT_TIMEOUT_MS ?? 45_000,
);
const JWT_SECRET =
  process.env.GATEWAY_JWT_SECRET ??
  process.env.AUTH_SECRET ??
  "dev-gateway-secret";
const INTERNAL_SECRET =
  process.env.GATEWAY_INTERNAL_SECRET ??
  process.env.GATEWAY_JWT_SECRET ??
  process.env.AUTH_SECRET ??
  "dev-gateway-secret";

type ClientSession = {
  ws: WebSocket;
  userId: string;
  guildIds: Set<string>;
  identified: boolean;
  heartbeatTimer: ReturnType<typeof setTimeout> | null;
  closed: boolean;
};

const wss = new WebSocketServer({ noServer: true });
const sessions = new Set<ClientSession>();
const sessionsByUser = new Map<string, Set<ClientSession>>();
let connectionCount = 0;

function isLocalInternalRequest(req: IncomingMessage): boolean {
  const addr = req.socket.remoteAddress;
  return addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
}

function readInternalBearer(req: IncomingMessage): string {
  const auth = req.headers.authorization ?? "";
  return auth.startsWith("Bearer ") ? auth.slice(7) : "";
}

function trackSession(session: ClientSession) {
  if (!session.userId) return;
  let userSessions = sessionsByUser.get(session.userId);
  if (!userSessions) {
    userSessions = new Set();
    sessionsByUser.set(session.userId, userSessions);
  }
  userSessions.add(session);
}

function untrackSession(session: ClientSession) {
  if (!session.userId) return;
  const userSessions = sessionsByUser.get(session.userId);
  userSessions?.delete(session);
  if (userSessions?.size === 0) {
    sessionsByUser.delete(session.userId);
  }
}

function invalidateUserSessions(userId: string) {
  const userSessions = sessionsByUser.get(userId);
  if (!userSessions) return;
  for (const session of [...userSessions]) {
    if (session.closed) continue;
    session.ws.close(4003, "Session invalidated");
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendDispatch(ws: WebSocket, event: GatewayDispatchPayload) {
  if (ws.readyState !== ws.OPEN) return;
  ws.send(JSON.stringify({ op: gatewayOpcodes.DISPATCH, ...event }));
}

function broadcastToGuild(guildId: string, event: GatewayDispatchPayload) {
  for (const session of sessions) {
    if (!session.identified || session.closed) continue;
    if (!session.guildIds.has(guildId)) continue;
    sendDispatch(session.ws, event);
  }
}

function cleanupSession(session: ClientSession) {
  if (session.closed) return;
  session.closed = true;
  if (session.heartbeatTimer) clearTimeout(session.heartbeatTimer);
  untrackSession(session);
  sessions.delete(session);
  connectionCount = Math.max(0, connectionCount - 1);
}

function resetHeartbeat(session: ClientSession) {
  if (session.heartbeatTimer) clearTimeout(session.heartbeatTimer);
  session.heartbeatTimer = setTimeout(() => {
    session.ws.terminate();
  }, HEARTBEAT_TIMEOUT_MS);
}

function attachConnection(ws: WebSocket) {
  connectionCount++;

  const session: ClientSession = {
    ws,
    userId: "",
    guildIds: new Set(),
    identified: false,
    heartbeatTimer: null,
    closed: false,
  };
  sessions.add(session);

  const onClose = () => cleanupSession(session);
  ws.on("close", onClose);
  ws.on("error", onClose);

  resetHeartbeat(session);

  ws.on("message", (data) => {
    resetHeartbeat(session);
    try {
      const msg = JSON.parse(String(data)) as GatewayInboundFrame;
      if (msg.op === gatewayOpcodes.HEARTBEAT) {
        ws.send(JSON.stringify({ op: gatewayOpcodes.HEARTBEAT, d: null }));
        return;
      }

      if (msg.op === gatewayOpcodes.IDENTIFY) {
        if (session.identified) return;
        const token = msg.d?.token;
        if (!token) {
          ws.close(4001, "Missing token");
          return;
        }

        void verifyGatewayToken(token, JWT_SECRET)
          .then(({ userId, guildIds }: { userId: string; guildIds: string[] }) => {
            if (session.closed) return;
            session.userId = userId;
            session.guildIds = new Set(guildIds);
            session.identified = true;
            trackSession(session);
            sendDispatch(ws, {
              t: "READY",
              d: { userId, guildIds },
            });
          })
          .catch(() => {
            ws.close(4001, "Invalid token");
          });
      }
    } catch {
      // ignore malformed frames
    }
  });
}

const server = createServer(async (req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        status: "ok",
        service: "gateway",
        connections: connectionCount,
        sessions: sessions.size,
      }),
    );
    return;
  }

  if (req.method === "POST" && req.url === "/internal/publish") {
    if (!isLocalInternalRequest(req)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Forbidden" }));
      return;
    }

    const token = readInternalBearer(req);
    if (token !== INTERNAL_SECRET) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }

    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw) as GatewayPublishBody;
      if (!body.guildId || !body.event?.t) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid payload" }));
        return;
      }

      broadcastToGuild(body.guildId, body.event);
      res.writeHead(202, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    } catch {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid JSON" }));
    }
    return;
  }

  if (req.method === "POST" && req.url === "/internal/invalidate-user") {
    if (!isLocalInternalRequest(req)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Forbidden" }));
      return;
    }

    const token = readInternalBearer(req);
    if (token !== INTERNAL_SECRET) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }

    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw) as GatewayInvalidateBody;
      if (!body.userId || typeof body.userId !== "string") {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid payload" }));
        return;
      }

      invalidateUserSessions(body.userId);
      res.writeHead(202, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    } catch {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid JSON" }));
    }
    return;
  }

  res.writeHead(404);
  res.end();
});

server.on(
  "upgrade",
  (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    socket.on("error", () => socket.destroy());

    if (!req.url?.startsWith("/gateway")) {
      socket.destroy();
      return;
    }

    if (connectionCount >= MAX_CONNECTIONS) {
      socket.write("HTTP/1.1 503 Service Unavailable\r\n\r\n");
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      attachConnection(ws);
    });
  },
);

function shutdown(signal: string) {
  console.log(`${signal} received — closing gateway`);
  for (const session of sessions) {
    session.ws.close(1001, "Server shutting down");
  }
  wss.close(() => {
    server.close(() => process.exit(0));
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

server.listen(PORT, HOST, () => {
  console.log(`Gateway listening on http://${HOST}:${PORT}`);
});
