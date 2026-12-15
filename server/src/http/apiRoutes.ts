import express, { Router, type NextFunction, type Request, type Response } from "express";
import {
  EQUIPMENT_CATALOG,
  HISTORY_PAGE_SIZE,
  LEADERBOARD_SIZE,
  EQUIPMENT_IDS,
  type ChestResponse,
  computeCharacterStats,
  isEquipmentId,
  isEquipmentSlot,
  type ApiErrorResponse,
  type AuthUser,
  type BackpackResponse,
  type EquippedLoadout,
  type LeaderboardResponse,
  type MatchHistoryResponse,
  type MeResponse,
  type UpdateAvatarResponse,
} from "@ddtank/shared";
import type { AccountService } from "../auth/accounts.js";
import type { AppRepository } from "../db/types.js";

export interface ApiDeps {
  accounts: AccountService;
  repo: AppRepository;
  /** Chamado quando um jogador troca equipamentos na mochila (para refletir ao vivo no Lobby). */
  onEquipmentChanged?: (userId: string, equipped: EquippedLoadout) => void;
}

const BEARER = /^Bearer\s+(\S+)$/i;

/** Token do cabeçalho Authorization: Bearer <token>. */
function bearerToken(req: Request): string | null {
  const header = req.get("authorization") ?? "";
  const match = BEARER.exec(header);
  return match ? match[1]! : null;
}

const sendError = (res: Response, status: number, error: string): void => {
  const body: ApiErrorResponse = { error };
  res.status(status).json(body);
};

/** Repassa erros assíncronos ao middleware de erro. */
type Handler = (req: Request, res: Response) => Promise<void>;
const route =
  (handler: Handler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res).catch(next);
  };

/** Usuário autenticado ou resposta 401 já enviada (null). */
async function requireUser(req: Request, res: Response, deps: ApiDeps): Promise<AuthUser | null> {
  const user = await deps.accounts.authenticate(bearerToken(req));
  if (!user) sendError(res, 401, "Sessão inválida ou expirada. Entre novamente.");
  return user;
}

/**
 * Rotas /api/auth/*, /api/leaderboard e /api/matches/history.
 * Nenhuma resposta devolve password_hash nem token além do retorno de register/login.
 */
export function createApiRouter(deps: ApiDeps): Router {
  const router = Router();
  router.use(express.json({ limit: "16kb" }));

  router.post(
    "/auth/register",
    route(async (req, res) => {
      const result = await deps.accounts.register(bodyOf(req));
      if (!result.ok) return sendError(res, result.status, result.error);
      res.status(201).json(result.value);
    }),
  );

  router.post(
    "/auth/login",
    route(async (req, res) => {
      const result = await deps.accounts.login(bodyOf(req), req.ip ?? "desconhecido");
      if (!result.ok) return sendError(res, result.status, result.error);
      res.json(result.value);
    }),
  );

  router.post(
    "/auth/logout",
    route(async (req, res) => {
      const token = bearerToken(req);
      if (!token) return sendError(res, 401, "Sessão inválida ou expirada. Entre novamente.");
      await deps.accounts.logout(token);
      res.status(204).end();
    }),
  );

  router.patch(
    "/auth/avatar",
    route(async (req, res) => {
      const result = await deps.accounts.setAvatar(bearerToken(req), bodyOf(req));
      if (!result.ok) return sendError(res, result.status, result.error);
      const body: UpdateAvatarResponse = { user: result.value };
      res.json(body);
    }),
  );

  router.get(
    "/auth/me",
    route(async (req, res) => {
      const user = await requireUser(req, res, deps);
      if (!user) return;
      const stats = await deps.repo.profileStats(user.id);
      if (!stats) return sendError(res, 401, "Sessão inválida ou expirada. Entre novamente.");
      const body: MeResponse = { user, stats };
      res.json(body);
    }),
  );

  async function backpack(userId: string): Promise<BackpackResponse> {
    const [equipped, loot, profile] = await Promise.all([
      deps.repo.getUserEquipment(userId),
      deps.repo.getLoot(userId),
      deps.repo.profileStats(userId),
    ]);
    return {
      ...loot,
      experience: profile?.experience ?? 0,
      equipped,
      inventory: EQUIPMENT_IDS.filter((id) => loot.quantities[id]),
      stats: computeCharacterStats(equipped),
    };
  }

  router.post(
    "/backpack/chests/open",
    route(async (req, res) => {
      const user = await requireUser(req, res, deps);
      if (!user) return;
      const { matchId } = bodyOf(req);
      if (typeof matchId !== "string" || !matchId || matchId.length > 128) return sendError(res, 400, "Baú inválido.");
      const itemId = await deps.repo.openChest(user.id, matchId);
      if (!itemId) return sendError(res, 404, "Baú não encontrado.");
      const body: ChestResponse = { itemId, backpack: await backpack(user.id) };
      res.json(body);
    }),
  );

  router.get(
    "/backpack",
    route(async (req, res) => {
      const user = await requireUser(req, res, deps);
      if (!user) return;
      res.json(await backpack(user.id));
    }),
  );

  router.patch(
    "/backpack/equip",
    route(async (req, res) => {
      const user = await requireUser(req, res, deps);
      if (!user) return;
      const input = bodyOf(req);
      if (!isEquipmentSlot(input.slot)) {
        return sendError(res, 400, "Slot de equipamento inválido.");
      }
      const rawItemId = input.itemId;
      if (rawItemId !== null && rawItemId !== undefined) {
        if (!isEquipmentId(rawItemId)) {
          return sendError(res, 400, "Item de equipamento inválido.");
        }
        if (EQUIPMENT_CATALOG[rawItemId].slot !== input.slot) {
          return sendError(res, 400, "Este item não pertence a este slot.");
        }
      }
      const equipped = await deps.repo.getUserEquipment(user.id);
      if (rawItemId === null || rawItemId === undefined) {
        delete equipped[input.slot];
      } else {
        const { quantities } = await deps.repo.getLoot(user.id);
        if (!quantities[rawItemId]) return sendError(res, 403, "Este item ainda não está na sua mochila.");
        equipped[input.slot] = rawItemId;
      }
      await deps.repo.updateUserEquipment(user.id, equipped);
      deps.onEquipmentChanged?.(user.id, equipped);
      res.json(await backpack(user.id));
    }),
  );

  router.get(
    "/leaderboard",
    route(async (_req, res) => {
      const body: LeaderboardResponse = { players: await deps.repo.leaderboard(LEADERBOARD_SIZE) };
      res.json(body);
    }),
  );

  router.get(
    "/matches/history",
    route(async (req, res) => {
      const mine = req.query.mine === "true";
      let userId: string | undefined;
      if (mine) {
        const user = await requireUser(req, res, deps);
        if (!user) return;
        userId = user.id;
      }
      const body: MatchHistoryResponse = { matches: await deps.repo.matchHistory(HISTORY_PAGE_SIZE, userId) };
      res.json(body);
    }),
  );

  // Erros do JSON e erros inesperados. A mensagem interna vai para o log, nunca para o cliente.
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (typeof err === "object" && err !== null && (err as { type?: string }).type === "entity.parse.failed") {
      return sendError(res, 400, "Corpo da requisição inválido.");
    }
    if (typeof err === "object" && err !== null && (err as { type?: string }).type === "entity.too.large") {
      return sendError(res, 413, "Corpo da requisição grande demais.");
    }
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[api] erro interno: ${message}`);
    sendError(res, 500, "Erro interno. Tente novamente.");
  });

  return router;
}

/** Corpo como objeto (ausente ou não-objeto vira objeto vazio; a validação acusa os campos faltantes). */
function bodyOf(req: Request): Record<string, unknown> {
  const body: unknown = req.body;
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
}
