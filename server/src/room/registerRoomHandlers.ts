import { registerExpeditions } from "../match/pve.js";
import { randomUUID } from "node:crypto";
import type { Server, Socket } from "socket.io";
import {
  SOCKET_EVENTS,
  type AckResponse,
  type ClientToServerEvents,
  type JoinAckResponse,
  type MatchEndedPayload,
  type MatchTurnChangedPayload,
  type ServerToClientEvents,
} from "@ddtank/shared";
import type { AccountService } from "../auth/accounts.js";
import type { AppRepository } from "../db/types.js";
import type { MatchManager } from "../match/MatchManager.js";
import { saveFinishedMatch } from "../stats/recordMatch.js";
import type { Outcome, RoomManager } from "./RoomManager.js";

type AppServer = Server<ClientToServerEvents, ServerToClientEvents>;
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

const KICKED_REASON = "Você foi removido da sala pelo administrador.";
const JOIN_REQUIRES_ACCOUNT = "Entre com sua conta para jogar. Sua sessão pode ter expirado.";

export interface SocketDeps {
  accounts: AccountService;
  repo: AppRepository;
}

/** Remove campos internos (ex.: targetSocketId) antes de responder ao cliente. */
function toAck(result: Outcome<object>): AckResponse {
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

function respond<T>(ack: ((res: T) => void) | undefined, res: T): void {
  if (typeof ack === "function") ack(res);
}

/**
 * Liga os eventos Socket.IO às operações da sala e da partida.
 * Única camada que conhece sockets: RoomManager e MatchManager não emitem nada.
 */
export function registerRoomHandlers(io: AppServer, room: RoomManager, match: MatchManager, deps: SocketDeps): void {
  registerExpeditions(io, deps);
  /** Id da partida em andamento. Gravada uma única vez, quando ela termina. */
  let currentMatchId: string | null = null;
  let finishedMatchId: string | undefined;
  const snapshot = () => {
    const state = match.getState();
    return state?.turnPhase === "ENDED" ? { ...state, chestId: finishedMatchId } : state;
  };

  const beginMatchRecord = (): void => {
    finishedMatchId = undefined;
    currentMatchId = randomUUID();
  };

  /** Grava a partida sem travar o fim de jogo: erro de banco só entra no log. */
  const persistEndedMatch = (ended: MatchEndedPayload): void => {
    const matchId = currentMatchId;
    currentMatchId = null;
    if (!matchId) return;
    const state = room.getState();
    saveFinishedMatch(deps.repo, {
      matchId,
      mode: state.config.mode,
      mapId: state.config.mapId,
      turnsCount: match.getState()?.turnNumber ?? 0,
      finishedAt: new Date(),
      ended,
    }).then(async (saved) => {
      if (!saved) return;
      const totals = new Map<string, number>();
      await Promise.all(ended.stats.map(async ({ playerId }) => {
        const profile = await deps.repo.profileStats(playerId);
        if (profile) totals.set(playerId, profile.experience);
      }));
      room.updateExperience(matchId, totals);
    }).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[stats] falha ao processar a partida ${matchId}: ${message}`);
    });
  };

  const broadcastState = (): void => {
    const state = snapshot();
    if (state) io.emit(SOCKET_EVENTS.MATCH_STATE, state);
  };

  const broadcastTurn = (): void => {
    const state = match.getState();
    if (!state) return;
    const payload: MatchTurnChangedPayload = {
      turnNumber: state.turnNumber,
      activePlayerId: state.activePlayerId,
      turnPhase: state.turnPhase,
      turnEndsAt: state.turnEndsAt,
      serverTime: state.serverTime,
      wind: state.wind,
      players: state.players,
      isExtraTurn: state.isExtraTurn,
      turnOrderPreview: state.turnOrderPreview,
    };
    io.emit(SOCKET_EVENTS.MATCH_TURN_CHANGED, payload);
  };

  // Eventos da partida -> rede. A ordem de publicação da partida é a ordem de envio.
  match.onEvent((event) => {
    switch (event.type) {
      case "state":
        broadcastState();
        break;
      case "turnChanged":
        broadcastTurn();
        break;
      case "playerUpdated":
        io.emit(SOCKET_EVENTS.MATCH_PLAYER_UPDATED, { player: event.player });
        break;
      case "crater":
        io.emit(SOCKET_EVENTS.MATCH_CRATER, { crater: event.crater, players: event.players });
        break;
      case "shotFired":
        io.emit(SOCKET_EVENTS.MATCH_SHOT_FIRED, event.payload);
        break;
      case "playerHealed":
        io.emit(SOCKET_EVENTS.MATCH_PLAYER_HEALED, event.payload);
        break;
      case "ended":
        finishedMatchId = currentMatchId ?? undefined;
        room.finishMatch();
        io.emit(SOCKET_EVENTS.MATCH_ENDED, {
          winner: event.winner,
          players: event.players,
          stats: event.stats,
          mvpPlayerId: event.mvpPlayerId,
          chestId: finishedMatchId,
        });
        persistEndedMatch(event);
        break;
    }
  });

  room.onChange(() => {
    // A partida vem antes: se ela terminou ou perdeu gente, a sala já reflete isso.
    match.sync(room.getState());
    io.emit(SOCKET_EVENTS.ROOM_STATE, room.getState());
  });

  io.on("connection", (socket: AppSocket) => {
    // Em produção atrás de proxy, handshake.address é o IP do proxy; ajuste se houver X-Forwarded-For confiável.
    const clientKey = socket.handshake.address;
    console.log(`[socket] conectado: ${socket.id} (total: ${io.sockets.sockets.size})`);

    socket.emit(SOCKET_EVENTS.SERVER_HELLO, {
      maxPlayers: room.getState().maxPlayers,
      serverTime: new Date().toISOString(),
    });
    socket.emit(SOCKET_EVENTS.ROOM_STATE, room.getState());

    socket.on(SOCKET_EVENTS.CLIENT_PING, (ack) => {
      respond(ack, { ok: true, serverTime: new Date().toISOString() });
    });

    socket.on(SOCKET_EVENTS.LOBBY_JOIN, (payload, ack) => {
      // Sem conta válida não há entrada: o token é conferido no banco antes de tocar na sala.
      deps.accounts
        .authenticate(payload?.authToken)
        .then(async (user) => {
          if (!user) return respond<JoinAckResponse>(ack, { ok: false, error: JOIN_REQUIRES_ACCOUNT });
          const [equipped, profile] = await Promise.all([
            deps.repo.getUserEquipment(user.id).catch(() => ({})),
            deps.repo.profileStats(user.id),
          ]);
          const result = room.join(socket.id, {
            playerId: user.id,
            nickname: user.displayName,
            experience: profile?.experience ?? 0,
            avatarId: user.avatarId,
            equipped,
          });
          if (result.ok) {
            // Quem entra (ou reconecta) durante a partida recebe o estado completo, com todas as craters.
            const state = snapshot();
            if (state) socket.emit(SOCKET_EVENTS.MATCH_STATE, state);
          }
          respond<JoinAckResponse>(
            ack,
            result.ok ? { ok: true, playerId: result.playerId } : { ok: false, error: result.error },
          );
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          console.error(`[lobby] falha ao validar a entrada: ${message}`);
          respond<JoinAckResponse>(ack, { ok: false, error: "Não foi possível entrar agora. Tente de novo." });
        });
    });

    socket.on(SOCKET_EVENTS.LOBBY_LEAVE, (ack) => respond(ack, toAck(room.leave(socket.id))));

    socket.on(SOCKET_EVENTS.LOBBY_SET_READY, (payload, ack) =>
      respond(ack, toAck(room.setReady(socket.id, payload?.ready))),
    );

    socket.on(SOCKET_EVENTS.LOBBY_SELECT_TEAM, (payload, ack) =>
      respond(ack, toAck(room.selectTeam(socket.id, payload?.team))),
    );

    socket.on(SOCKET_EVENTS.ADMIN_AUTH, (payload, ack) =>
      respond(ack, toAck(room.authenticateAdmin(socket.id, payload?.password, clientKey))),
    );

    socket.on(SOCKET_EVENTS.ADMIN_UPDATE_CONFIG, (payload, ack) =>
      respond(ack, toAck(room.updateConfig(socket.id, payload))),
    );

    socket.on(SOCKET_EVENTS.ADMIN_MOVE_PLAYER_TEAM, (payload, ack) =>
      respond(ack, toAck(room.movePlayerTeam(socket.id, payload?.targetPlayerId, payload?.team))),
    );

    socket.on(SOCKET_EVENTS.ADMIN_KICK_PLAYER, (payload, ack) => {
      const result = room.kickPlayer(socket.id, payload?.targetPlayerId);
      if (result.ok && result.targetSocketId) {
        io.to(result.targetSocketId).emit(SOCKET_EVENTS.ROOM_KICKED, { reason: KICKED_REASON });
      }
      respond(ack, toAck(result));
    });

    socket.on(SOCKET_EVENTS.ADMIN_START_MATCH, (ack) => {
      const started = room.startMatch(socket.id);
      if (!started.ok) return respond(ack, toAck(started));

      const ready = match.start(room.getState());
      if (!ready.ok) {
        // Sem espaço para montar a partida: volta para o lobby em vez de deixar a sala presa em PLAYING.
        room.returnToLobby(socket.id);
        return respond(ack, toAck(ready));
      }
      beginMatchRecord();
      broadcastState();
      broadcastTurn();
      respond(ack, { ok: true });
    });

    // Limpar a partida acontece no room.onChange (a sala voltou ao LOBBY).
    socket.on(SOCKET_EVENTS.ADMIN_RETURN_TO_LOBBY, (ack) => respond(ack, toAck(room.returnToLobby(socket.id))));

    socket.on(SOCKET_EVENTS.ADMIN_REMATCH, (ack) => {
      const started = room.rematch(socket.id);
      if (!started.ok) return respond(ack, toAck(started));

      // Descarta a partida anterior (com seus timers) antes de montar a nova.
      match.reset();
      const ready = match.start(room.getState());
      if (!ready.ok) {
        room.returnToLobby(socket.id);
        return respond(ack, toAck(ready));
      }
      beginMatchRecord();
      broadcastState();
      broadcastTurn();
      respond(ack, { ok: true });
    });

    socket.on(SOCKET_EVENTS.MATCH_MOVE, (payload, ack) => {
      const who = room.requirePlayer(socket.id);
      if (!who.ok) return respond(ack, toAck(who));
      respond(ack, toAck(match.move(who.playerId, payload?.direction)));
    });

    socket.on(SOCKET_EVENTS.MATCH_CHARGING, (charging) => {
      const who = room.requirePlayer(socket.id);
      if (who.ok) match.setCharging(who.playerId, charging);
    });

    socket.on(SOCKET_EVENTS.MATCH_AIM, (payload, ack) => {
      const who = room.requirePlayer(socket.id);
      if (!who.ok) return respond(ack, toAck(who));
      respond(ack, toAck(match.aim(who.playerId, payload?.angle)));
    });

    socket.on(SOCKET_EVENTS.MATCH_PASS_TURN, (ack) => {
      const who = room.requirePlayer(socket.id);
      if (!who.ok) return respond(ack, toAck(who));
      respond(ack, toAck(match.passTurn(who.playerId)));
    });

    socket.on(SOCKET_EVENTS.MATCH_FIRE, (payload, ack) => {
      const who = room.requirePlayer(socket.id);
      if (!who.ok) return respond(ack, toAck(who));
      respond(ack, toAck(match.fire(who.playerId, payload)));
    });

    socket.on(SOCKET_EVENTS.MATCH_TOGGLE_ITEM, (payload, ack) => {
      const who = room.requirePlayer(socket.id);
      if (!who.ok) return respond(ack, toAck(who));
      respond(ack, toAck(match.toggleOrUseItem(who.playerId, payload?.itemId)));
    });

    socket.on(SOCKET_EVENTS.MATCH_ACTIVATE_POWER, (ack) => {
      const who = room.requirePlayer(socket.id);
      if (!who.ok) return respond(ack, toAck(who));
      respond(ack, toAck(match.activatePower(who.playerId)));
    });

    socket.on(SOCKET_EVENTS.MATCH_DEBUG_CRATER, (payload, ack) => {
      const guard = room.requireAdminPlaying(socket.id);
      if (!guard.ok) return respond(ack, toAck(guard));
      respond(ack, toAck(match.carve(payload)));
    });

    socket.on("disconnect", (reason) => {
      room.handleDisconnect(socket.id);
      console.log(`[socket] desconectado: ${socket.id} (motivo: ${reason}, total: ${io.sockets.sockets.size})`);
    });
  });
}
