import { randomUUID } from "node:crypto";
import type { Server, Socket } from "socket.io";
import {
  GAME_MODES,
  SOCKET_EVENTS,
  type AckResponse,
  type AuthUser,
  type ClientToServerEvents,
  type CreateRoomAckResponse,
  type GameMode,
  type HubSubscribeAckResponse,
  type JoinAckResponse,
  type MatchEndedPayload,
  type MatchProgressEntry,
  type MatchResultData,
  type MatchTurnChangedPayload,
  type ServerToClientEvents,
} from "@ddtank/shared";
import type { AccountService } from "../auth/accounts.js";
import type { AppRepository } from "../db/types.js";
import type { MatchManager } from "../match/MatchManager.js";
import { saveFinishedMatch } from "../stats/recordMatch.js";
import type { Outcome } from "./RoomManager.js";
import type { RoomInstance, RoomRegistry } from "./RoomRegistry.js";
import { buildQuickChatBubble } from "./quickChat.js";

type AppServer = Server<ClientToServerEvents, ServerToClientEvents>;
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

/** Canal Socket.IO de uma sala: só quem está nela recebe os broadcasts dela. */
export const roomChannel = (roomId: string): string => `room:${roomId}`;
/** Canal do Hub: quem está olhando a lista de salas. */
export const HUB_CHANNEL = "hub";

const KICKED_REASON = "Você foi removido da sala pelo dono.";
const JOIN_REQUIRES_ACCOUNT = "Entre com sua conta para jogar. Sua sessão pode ter expirado.";
const NOT_IN_ROOM = "Você não está em uma sala.";

export interface SocketDeps {
  accounts: AccountService;
  repo: AppRepository;
  /** Limite de jogadores por sala (vai no SERVER_HELLO). */
  maxPlayers: number;
}

/** Remove campos internos antes de responder ao cliente. */
function toAck(result: Outcome<object>): AckResponse {
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

function respond<T>(ack: ((res: T) => void) | undefined, res: T): void {
  if (typeof ack === "function") ack(res);
}

/**
 * Envia o estado atual da partida (estado + turno) para o canal de uma sala.
 * Usado no início e na revanche, quando a partida já existe e os clientes precisam do estado completo.
 */
function broadcastMatch(io: AppServer, channel: string, match: MatchManager): void {
  const state = match.getState();
  if (!state) return;
  io.to(channel).emit(SOCKET_EVENTS.MATCH_STATE, state);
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
  io.to(channel).emit(SOCKET_EVENTS.MATCH_TURN_CHANGED, payload);
}

/**
 * Liga os eventos Socket.IO às salas do registro. Cada sala tem seu canal, e os broadcasts de sala e de
 * partida só saem nele. O Hub recebe a lista pelo canal `hub`.
 */
export function registerRoomHandlers(io: AppServer, registry: RoomRegistry, deps: SocketDeps): void {
  /** Início de gravação da partida atual, por sala. Chamado quando uma partida começa. */
  const beginRecordByRoom = new Map<string, () => void>();

  registry.onRoomsChanged(() => {
    // Descarta o registro de gravação de salas que já foram destruídas.
    for (const roomId of beginRecordByRoom.keys()) {
      if (!registry.get(roomId)) beginRecordByRoom.delete(roomId);
    }
    io.to(HUB_CHANNEL).emit(SOCKET_EVENTS.HUB_ROOMS, registry.summaries());
  });

  // -------------------------------------------------------------------------
  // Ligação de uma sala: partida, broadcasts e gravação
  // -------------------------------------------------------------------------

  /** Liga os eventos de uma sala recém-criada. Chamado uma única vez por sala. */
  const wireRoom = (instance: RoomInstance): void => {
    const channel = roomChannel(instance.id);
    /** Id da partida em andamento nesta sala. Gravada uma única vez, quando ela termina. */
    let currentMatchId: string | null = null;

    beginRecordByRoom.set(instance.id, () => {
      currentMatchId = randomUUID();
    });

    /** Grava a partida e o XP. Erro de banco só entra no log: o fim de jogo acontece mesmo assim. */
    const persistEndedMatch = async (ended: MatchResultData): Promise<MatchProgressEntry[]> => {
      const matchId = currentMatchId;
      currentMatchId = null;
      if (!matchId) return [];
      const state = instance.room.getState();
      try {
        const result = await saveFinishedMatch(deps.repo, {
          matchId,
          mode: state.config.mode,
          mapId: state.config.mapId,
          turnsCount: instance.match.getState()?.turnNumber ?? 0,
          finishedAt: new Date(),
          ended,
        });
        return result.saved ? result.progression : [];
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[stats] falha ao gravar a partida ${matchId}: ${message}`);
        return [];
      }
    };

    // Eventos da partida -> rede desta sala.
    instance.match.onEvent((event) => {
      switch (event.type) {
        case "state": {
          const state = instance.match.getState();
          if (state) io.to(channel).emit(SOCKET_EVENTS.MATCH_STATE, state);
          break;
        }
        case "turnChanged":
          broadcastMatch(io, channel, instance.match);
          break;
        case "playerUpdated":
          io.to(channel).emit(SOCKET_EVENTS.MATCH_PLAYER_UPDATED, { player: event.player });
          break;
        case "crater":
          io.to(channel).emit(SOCKET_EVENTS.MATCH_CRATER, { crater: event.crater, players: event.players });
          break;
        case "shotFired":
          io.to(channel).emit(SOCKET_EVENTS.MATCH_SHOT_FIRED, event.payload);
          break;
        case "playerHealed":
          io.to(channel).emit(SOCKET_EVENTS.MATCH_PLAYER_HEALED, event.payload);
          break;
        case "ended": {
          instance.room.finishMatch();
          const result: MatchResultData = {
            winner: event.winner,
            players: event.players,
            stats: event.stats,
            mvpPlayerId: event.mvpPlayerId,
          };
          // O fim de partida só sai depois da gravação, para levar o XP ganho e a mudança de nível.
          void persistEndedMatch(result).then((progression) => {
            for (const entry of progression) instance.room.setPlayerLevel(entry.playerId, entry.newLevel);
            if (progression.length > 0) io.to(channel).emit(SOCKET_EVENTS.ROOM_STATE, instance.room.getState());
            const payload: MatchEndedPayload = { ...result, progression };
            io.to(channel).emit(SOCKET_EVENTS.MATCH_ENDED, payload);
          });
          break;
        }
      }
    });

    // Mudança da sala -> partida em sincronia -> estado da sala para quem está nela.
    instance.room.onChange(() => {
      // A partida vem antes: se ela terminou ou perdeu gente, a sala já reflete isso.
      instance.match.sync(instance.room.getState());
      io.to(channel).emit(SOCKET_EVENTS.ROOM_STATE, instance.room.getState());
    });
  };

  // -------------------------------------------------------------------------
  // Helpers de socket
  // -------------------------------------------------------------------------

  /** Coloca o socket no canal da sala nova e tira dos canais de salas antigas. */
  const moveSocketToRoom = (socket: AppSocket, roomId: string): void => {
    for (const channel of socket.rooms) {
      if (channel.startsWith("room:") && channel !== roomChannel(roomId)) socket.leave(channel);
    }
    void socket.join(roomChannel(roomId));
  };

  /**
   * Entra (ou troca de sala). Quem entra no meio de uma partida recebe o estado completo, com as craters.
   */
  const joinRoom = (socket: AppSocket, user: AuthUser, roomId: string): Outcome<{ playerId: string; roomId: string }> => {
    const result = registry.join(
      socket.id,
      { playerId: user.id, nickname: user.displayName, avatarId: user.avatarId, level: user.level },
      roomId,
    );
    if (!result.ok) return result;
    moveSocketToRoom(socket, roomId);
    const state = registry.get(roomId)?.match.getState();
    if (state) socket.emit(SOCKET_EVENTS.MATCH_STATE, state);
    return result;
  };

  /** Sala do socket, ou erro se ele não está em nenhuma. */
  const roomFor = (socket: AppSocket): Outcome<{ instance: RoomInstance }> => {
    const instance = registry.roomOfSocket(socket.id);
    return instance ? { ok: true, instance } : { ok: false, error: NOT_IN_ROOM };
  };

  /** Sala + jogador em partida, ou o erro que deve voltar ao cliente. */
  const playerInMatch = (socket: AppSocket): Outcome<{ instance: RoomInstance; playerId: string }> => {
    const found = roomFor(socket);
    if (!found.ok) return found;
    const who = found.instance.room.requirePlayer(socket.id);
    if (!who.ok) return who;
    return { ok: true, instance: found.instance, playerId: who.playerId };
  };

  /** Começa a partida de uma sala: estado, turno e gravação. */
  const startMatchIn = (instance: RoomInstance): void => {
    beginRecordByRoom.get(instance.id)?.();
    broadcastMatch(io, roomChannel(instance.id), instance.match);
  };

  // -------------------------------------------------------------------------
  // Conexões
  // -------------------------------------------------------------------------

  io.on("connection", (socket: AppSocket) => {
    console.log(`[socket] conectado: ${socket.id} (total: ${io.sockets.sockets.size})`);

    socket.emit(SOCKET_EVENTS.SERVER_HELLO, {
      maxPlayers: deps.maxPlayers,
      serverTime: new Date().toISOString(),
    });

    socket.on(SOCKET_EVENTS.CLIENT_PING, (ack) => {
      respond(ack, { ok: true, serverTime: new Date().toISOString() });
    });

    // ---- Hub ----------------------------------------------------------------

    socket.on(SOCKET_EVENTS.HUB_SUBSCRIBE, (ack) => {
      void socket.join(HUB_CHANNEL);
      respond<HubSubscribeAckResponse>(ack, { ok: true, rooms: registry.summaries() });
    });

    socket.on(SOCKET_EVENTS.HUB_UNSUBSCRIBE, (ack) => {
      void socket.leave(HUB_CHANNEL);
      respond(ack, { ok: true });
    });

    socket.on(SOCKET_EVENTS.HUB_CREATE_ROOM, (payload, ack) => {
      deps.accounts
        .authenticate(payload?.authToken)
        .then((user) => {
          if (!user) return respond<CreateRoomAckResponse>(ack, { ok: false, error: JOIN_REQUIRES_ACCOUNT });
          const mode = GAME_MODES.includes(payload?.mode as GameMode) ? (payload?.mode as GameMode) : undefined;
          const created = registry.create({ name: payload?.name, mode });
          if (!created.ok) return respond<CreateRoomAckResponse>(ack, { ok: false, error: created.error });
          wireRoom(created.instance);

          // Quem cria entra primeiro, então vira o dono da sala.
          const joined = joinRoom(socket, user, created.instance.id);
          respond<CreateRoomAckResponse>(
            ack,
            joined.ok
              ? { ok: true, roomId: joined.roomId, playerId: joined.playerId }
              : { ok: false, error: joined.error },
          );
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          console.error(`[hub] falha ao criar a sala: ${message}`);
          respond<CreateRoomAckResponse>(ack, { ok: false, error: "Não foi possível criar a sala agora." });
        });
    });

    // ---- Entrada e saída ----------------------------------------------------

    socket.on(SOCKET_EVENTS.LOBBY_JOIN, (payload, ack) => {
      // Sem conta válida não há entrada: o token é conferido no banco antes de tocar na sala.
      deps.accounts
        .authenticate(payload?.authToken)
        .then((user) => {
          if (!user) return respond<JoinAckResponse>(ack, { ok: false, error: JOIN_REQUIRES_ACCOUNT });
          if (typeof payload?.roomId !== "string") {
            return respond<JoinAckResponse>(ack, { ok: false, error: "Sala inválida." });
          }
          const result = joinRoom(socket, user, payload.roomId);
          respond<JoinAckResponse>(
            ack,
            result.ok
              ? { ok: true, playerId: result.playerId, roomId: result.roomId }
              : { ok: false, error: result.error },
          );
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          console.error(`[lobby] falha ao validar a entrada: ${message}`);
          respond<JoinAckResponse>(ack, { ok: false, error: "Não foi possível entrar agora. Tente de novo." });
        });
    });

    socket.on(SOCKET_EVENTS.LOBBY_LEAVE, (ack) => {
      const instance = registry.roomOfSocket(socket.id);
      const result = registry.leave(socket.id);
      if (result.ok && instance) void socket.leave(roomChannel(instance.id));
      respond(ack, toAck(result));
    });

    // ---- Lobby --------------------------------------------------------------

    socket.on(SOCKET_EVENTS.LOBBY_QUICK_CHAT, (payload, ack) => {
      const found = roomFor(socket);
      if (!found.ok) return respond(ack, toAck(found));
      // Só frases do catálogo entram; o balão sai para quem está na sala com o texto já validado.
      const bubble = buildQuickChatBubble(found.instance.room, socket.id, payload?.phraseId);
      if (!bubble.ok) return respond(ack, toAck(bubble));
      io.to(roomChannel(found.instance.id)).emit(SOCKET_EVENTS.LOBBY_QUICK_CHAT_BUBBLE, {
        playerId: bubble.playerId,
        text: bubble.text,
      });
      respond(ack, { ok: true });
    });

    socket.on(SOCKET_EVENTS.LOBBY_SET_READY, (payload, ack) => {
      const found = roomFor(socket);
      respond(ack, toAck(found.ok ? found.instance.room.setReady(socket.id, payload?.ready) : found));
    });

    socket.on(SOCKET_EVENTS.LOBBY_SELECT_TEAM, (payload, ack) => {
      const found = roomFor(socket);
      respond(ack, toAck(found.ok ? found.instance.room.selectTeam(socket.id, payload?.team) : found));
    });

    // ---- Dono da sala -------------------------------------------------------

    socket.on(SOCKET_EVENTS.ADMIN_UPDATE_CONFIG, (payload, ack) => {
      const found = roomFor(socket);
      respond(ack, toAck(found.ok ? found.instance.room.updateConfig(socket.id, payload) : found));
    });

    socket.on(SOCKET_EVENTS.ADMIN_MOVE_PLAYER_TEAM, (payload, ack) => {
      const found = roomFor(socket);
      respond(
        ack,
        toAck(found.ok ? found.instance.room.movePlayerTeam(socket.id, payload?.targetPlayerId, payload?.team) : found),
      );
    });

    socket.on(SOCKET_EVENTS.ADMIN_KICK_PLAYER, (payload, ack) => {
      const found = roomFor(socket);
      if (!found.ok) return respond(ack, toAck(found));
      const result = found.instance.room.kickPlayer(socket.id, payload?.targetPlayerId);
      if (result.ok && result.targetSocketId) {
        const target = result.targetSocketId;
        io.to(target).emit(SOCKET_EVENTS.ROOM_KICKED, { reason: KICKED_REASON });
        io.sockets.sockets.get(target)?.leave(roomChannel(found.instance.id));
        registry.forgetSocket(target);
      }
      respond(ack, toAck(result));
    });

    socket.on(SOCKET_EVENTS.ADMIN_START_MATCH, (ack) => {
      const found = roomFor(socket);
      if (!found.ok) return respond(ack, toAck(found));
      const { instance } = found;
      const started = instance.room.startMatch(socket.id);
      if (!started.ok) return respond(ack, toAck(started));

      const ready = instance.match.start(instance.room.getState());
      if (!ready.ok) {
        // Sem espaço para montar a partida: volta para o lobby em vez de deixar a sala presa em PLAYING.
        instance.room.returnToLobby(socket.id);
        return respond(ack, toAck(ready));
      }
      startMatchIn(instance);
      respond(ack, { ok: true });
    });

    // Limpar a partida acontece no room.onChange (a sala voltou ao LOBBY).
    socket.on(SOCKET_EVENTS.ADMIN_RETURN_TO_LOBBY, (ack) => {
      const found = roomFor(socket);
      respond(ack, toAck(found.ok ? found.instance.room.returnToLobby(socket.id) : found));
    });

    socket.on(SOCKET_EVENTS.ADMIN_REMATCH, (ack) => {
      const found = roomFor(socket);
      if (!found.ok) return respond(ack, toAck(found));
      const { instance } = found;
      const started = instance.room.rematch(socket.id);
      if (!started.ok) return respond(ack, toAck(started));

      // Descarta a partida anterior (com seus timers) antes de montar a nova.
      instance.match.reset();
      const ready = instance.match.start(instance.room.getState());
      if (!ready.ok) {
        instance.room.returnToLobby(socket.id);
        return respond(ack, toAck(ready));
      }
      startMatchIn(instance);
      respond(ack, { ok: true });
    });

    // ---- Partida ------------------------------------------------------------

    socket.on(SOCKET_EVENTS.MATCH_MOVE, (payload, ack) => {
      const who = playerInMatch(socket);
      if (!who.ok) return respond(ack, toAck(who));
      respond(ack, toAck(who.instance.match.move(who.playerId, payload?.direction)));
    });

    socket.on(SOCKET_EVENTS.MATCH_AIM, (payload, ack) => {
      const who = playerInMatch(socket);
      if (!who.ok) return respond(ack, toAck(who));
      respond(ack, toAck(who.instance.match.aim(who.playerId, payload?.angle)));
    });

    socket.on(SOCKET_EVENTS.MATCH_PASS_TURN, (ack) => {
      const who = playerInMatch(socket);
      if (!who.ok) return respond(ack, toAck(who));
      respond(ack, toAck(who.instance.match.passTurn(who.playerId)));
    });

    socket.on(SOCKET_EVENTS.MATCH_FIRE, (payload, ack) => {
      const who = playerInMatch(socket);
      if (!who.ok) return respond(ack, toAck(who));
      respond(ack, toAck(who.instance.match.fire(who.playerId, payload)));
    });

    socket.on(SOCKET_EVENTS.MATCH_TOGGLE_ITEM, (payload, ack) => {
      const who = playerInMatch(socket);
      if (!who.ok) return respond(ack, toAck(who));
      respond(ack, toAck(who.instance.match.toggleOrUseItem(who.playerId, payload?.itemId)));
    });

    socket.on(SOCKET_EVENTS.MATCH_ACTIVATE_POWER, (ack) => {
      const who = playerInMatch(socket);
      if (!who.ok) return respond(ack, toAck(who));
      respond(ack, toAck(who.instance.match.activatePower(who.playerId)));
    });

    socket.on(SOCKET_EVENTS.MATCH_DEBUG_CRATER, (payload, ack) => {
      const found = roomFor(socket);
      if (!found.ok) return respond(ack, toAck(found));
      const guard = found.instance.room.requireAdminPlaying(socket.id);
      if (!guard.ok) return respond(ack, toAck(guard));
      respond(ack, toAck(found.instance.match.carve(payload)));
    });

    socket.on("disconnect", (reason) => {
      registry.disconnect(socket.id);
      console.log(`[socket] desconectado: ${socket.id} (motivo: ${reason}, total: ${io.sockets.sockets.size})`);
    });
  });
}
