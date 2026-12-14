import { existsSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { Server } from "socket.io";
import {
  ADMIN_ATTEMPT_WINDOW_MS,
  ADMIN_MAX_FAILED_ATTEMPTS,
  HEALTH_PATH,
  RECONNECT_GRACE_MS,
  type ClientToServerEvents,
  type HealthResponse,
  type ServerToClientEvents,
} from "@ddtank/shared";
import { AdminAuth, FailureRateLimiter } from "./auth/adminAuth.js";
import { ConfigError, loadConfig } from "./config.js";
import { MatchManager } from "./match/MatchManager.js";
import { RoomManager } from "./room/RoomManager.js";
import { registerRoomHandlers } from "./room/registerRoomHandlers.js";

const DEFAULT_ADMIN_PASSWORD = "changeme";

let config: ReturnType<typeof loadConfig>;
try {
  config = loadConfig();
} catch (err) {
  const message = err instanceof ConfigError ? err.message : String(err);
  console.error(`[config] Falha ao iniciar: ${message}`);
  process.exit(1);
}

if (config.adminPassword === DEFAULT_ADMIN_PASSWORD) {
  console.warn("[config] ADMIN_PASSWORD está com o valor padrão. Troque-o antes de expor o servidor.");
}

// src/index.ts ou dist/index.js -> ../../client/dist
const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(here, "../../client/dist");
const isProduction = config.nodeEnv === "production";

const app = express();
app.disable("x-powered-by");

const httpServer = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer);

const room = new RoomManager({
  maxPlayers: config.maxPlayers,
  adminAuth: new AdminAuth(
    config.adminPassword,
    new FailureRateLimiter({ maxFailures: ADMIN_MAX_FAILED_ATTEMPTS, windowMs: ADMIN_ATTEMPT_WINDOW_MS }),
  ),
  reconnectGraceMs: RECONNECT_GRACE_MS,
});
const match = new MatchManager();
registerRoomHandlers(io, room, match);

app.get(HEALTH_PATH, (_req, res) => {
  const body: HealthResponse = {
    status: "ok",
    maxPlayers: config.maxPlayers,
    connectedClients: io.sockets.sockets.size,
  };
  res.json(body);
});

if (isProduction) {
  if (!existsSync(path.join(clientDist, "index.html"))) {
    console.warn(`[static] client/dist não encontrado em ${clientDist}. Rode o build do cliente.`);
  }

  app.use(express.static(clientDist));

  // SPA fallback: qualquer GET fora de /api e /socket.io devolve o index.html.
  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    if (req.path.startsWith("/api") || req.path.startsWith("/socket.io")) return next();
    res.sendFile(path.join(clientDist, "index.html"), (err) => {
      if (err) next(err);
    });
  });
}

httpServer.listen(config.port, () => {
  console.log(
    `[server] ouvindo na porta ${config.port} | NODE_ENV=${config.nodeEnv} | maxPlayers=${config.maxPlayers}`,
  );
});

// Encerramento limpo (docker stop envia SIGTERM).
function shutdown(signal: string): void {
  console.log(`[server] ${signal} recebido, encerrando...`);
  match.reset(); // cancela o timer do turno
  io.close();
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
