import type { Server, Socket } from "socket.io";
import {
  SOCKET_EVENTS,
  type AckResponse,
  type ClientToServerEvents,
  type JoinAckResponse,
  type MatchTurnChangedPayload,
  type ServerToClientEvents,
} from "@ddtank/shared";
import type { MatchManager } from "../match/MatchManager.js";
import type { Outcome, RoomManager } from "./RoomManager.js";

type AppServer = Server<ClientToServerEvents, ServerToClientEvents>;
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

const KICKED_REASON = "Você foi removido da sala pelo administrador.";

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
export function registerRoomHandlers(io: AppServer, room: RoomManager, match: MatchManager): void {
  const broadcastState = (): void => {
    const state = match.getState();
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
      case "ended":
        room.finishMatch();
        io.emit(SOCKET_EVENTS.MATCH_ENDED, { winner: event.winner, players: event.players });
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
      const result = room.join(socket.id, payload);
      if (result.ok) {
        // Quem entra (ou reconecta) durante a partida recebe o estado completo, com todas as craters.
        const state = match.getState();
        if (state) socket.emit(SOCKET_EVENTS.MATCH_STATE, state);
      }
      respond<JoinAckResponse>(
        ack,
        result.ok
          ? { ok: true, playerId: result.playerId, sessionToken: result.sessionToken }
          : { ok: false, error: result.error },
      );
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
      broadcastState();
      broadcastTurn();
      respond(ack, { ok: true });
    });

    // Limpar a partida acontece no room.onChange (a sala voltou ao LOBBY).
    socket.on(SOCKET_EVENTS.ADMIN_RETURN_TO_LOBBY, (ack) => respond(ack, toAck(room.returnToLobby(socket.id))));

    socket.on(SOCKET_EVENTS.MATCH_MOVE, (payload, ack) => {
      const who = room.requirePlayer(socket.id);
      if (!who.ok) return respond(ack, toAck(who));
      respond(ack, toAck(match.move(who.playerId, payload?.direction)));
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
