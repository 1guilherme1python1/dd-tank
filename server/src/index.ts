import { existsSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import pg from "pg";
import { Server } from "socket.io";
import {
  ADMIN_ATTEMPT_WINDOW_MS,
  ADMIN_MAX_FAILED_ATTEMPTS,
  HEALTH_PATH,
  LOGIN_ATTEMPT_WINDOW_MS,
  LOGIN_MAX_FAILED_ATTEMPTS,
  RECONNECT_GRACE_MS,
  type ClientToServerEvents,
  type HealthResponse,
  type ServerToClientEvents,
} from "@ddtank/shared";
import { AccountService } from "./auth/accounts.js";
import { AdminAuth, FailureRateLimiter } from "./auth/adminAuth.js";
import { ConfigError, describeDatabaseUrl, loadConfig } from "./config.js";
import { runMigrations } from "./db/migrations.js";
import { PostgresRepository } from "./db/postgresRepository.js";
import type { AppRepository } from "./db/types.js";
import { createApiRouter } from "./http/apiRoutes.js";
import { MatchManager } from "./match/MatchManager.js";
import { RoomManager } from "./room/RoomManager.js";
import { registerRoomHandlers } from "./room/registerRoomHandlers.js";

const DEFAULT_ADMIN_PASSWORD = "changeme";
const DB_CONNECT_ATTEMPTS = 10;
const DB_CONNECT_DELAY_MS = 2000;
const HEALTH_DB_TIMEOUT_MS = 2000;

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

/** Quando este processo subiu: aparece em /api/health para identificar instâncias antigas. */
const STARTED_AT = new Date().toISOString();

/** Sem cache: o navegador não pode reaproveitar uma página de um container já derrubado. */
const NO_STORE = "no-store, no-cache, must-revalidate";

/** Espera o PostgreSQL aceitar conexões (o compose já espera o healthcheck; isto cobre a janela curta). */
async function connectDatabase(pool: pg.Pool): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (err) {
      if (attempt >= DB_CONNECT_ATTEMPTS) throw err;
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`[db] tentativa ${attempt} falhou (${message}); nova tentativa em ${DB_CONNECT_DELAY_MS} ms`);
      await new Promise((resolve) => setTimeout(resolve, DB_CONNECT_DELAY_MS));
    }
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function main(): Promise<void> {
  // ---- Banco -------------------------------------------------------------
  const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10, connectionTimeoutMillis: 5000 });
  // Erro em cliente ocioso não pode derrubar o processo; a próxima query abre outro.
  pool.on("error", (err) => console.error(`[db] erro em conexão ociosa: ${err.message}`));
  try {
    await connectDatabase(pool);
    await runMigrations(pool);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[db] falha ao preparar ${describeDatabaseUrl(config.databaseUrl)}: ${message}`);
    await pool.end().catch(() => undefined);
    process.exit(1);
  }
  console.log(`[db] schema pronto em ${describeDatabaseUrl(config.databaseUrl)}`);
  const repo: AppRepository = new PostgresRepository(pool);

  // ---- Servidor ----------------------------------------------------------
  const app = express();
  app.disable("x-powered-by");

  // Respostas da API nunca são guardadas pelo navegador.
  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", NO_STORE);
    next();
  });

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
  const accounts = new AccountService({
    repo,
    loginLimiter: new FailureRateLimiter({ maxFailures: LOGIN_MAX_FAILED_ATTEMPTS, windowMs: LOGIN_ATTEMPT_WINDOW_MS }),
  });
  registerRoomHandlers(io, room, match, { accounts, repo });

  app.get(HEALTH_PATH, async (_req, res) => {
    let database: HealthResponse["database"] = "ok";
    try {
      await withTimeout(repo.ping(), HEALTH_DB_TIMEOUT_MS);
    } catch {
      database = "unavailable";
    }
    const healthy = database === "ok";
    const body: HealthResponse = {
      status: healthy ? "ok" : "degraded",
      maxPlayers: config.maxPlayers,
      connectedClients: io.sockets.sockets.size,
      startedAt: STARTED_AT,
      database,
    };
    res.setHeader("Cache-Control", NO_STORE);
    res.status(healthy ? 200 : 503).json(body);
  });

  app.use(
    "/api",
    createApiRouter({
      accounts,
      repo,
      onEquipmentChanged: (userId, equipped) => room.updatePlayerEquipment(userId, equipped),
    }),
  );

  if (isProduction) {
    if (!existsSync(path.join(clientDist, "index.html"))) {
      console.warn(`[static] client/dist não encontrado em ${clientDist}. Rode o build do cliente.`);
    }

    // Arquivos com hash em /assets são imutáveis (cache longo). Todo o resto, inclusive index.html, não é guardado.
    const assetsDir = path.join(clientDist, "assets");
    app.use(
      express.static(clientDist, {
        index: false,
        setHeaders(res, filePath) {
          const inAssets = path.resolve(filePath).startsWith(path.resolve(assetsDir) + path.sep);
          res.setHeader("Cache-Control", inAssets ? "public, max-age=31536000, immutable" : NO_STORE);
        },
      }),
    );

    // SPA fallback: qualquer GET fora de /api e /socket.io devolve o index.html, sem cache.
    app.use((req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") return next();
      if (req.path.startsWith("/api") || req.path.startsWith("/socket.io")) return next();
      res.setHeader("Cache-Control", NO_STORE);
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

  // Encerramento limpo (docker stop envia SIGTERM): partida, sockets e pool do banco.
  let stopping = false;
  const shutdown = (signal: string): void => {
    if (stopping) return;
    stopping = true;
    console.log(`[server] ${signal} recebido, encerrando...`);
    match.reset(); // cancela o timer do turno
    io.close();
    repo
      .close()
      .catch((err: unknown) => console.error(`[db] erro ao fechar o pool: ${err instanceof Error ? err.message : err}`))
      .finally(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`[server] falha ao iniciar: ${message}`);
  process.exit(1);
});
