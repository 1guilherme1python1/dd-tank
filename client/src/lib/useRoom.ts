import { useCallback, useEffect, useRef, useState } from "react";
import {
  SOCKET_EVENTS,
  type AckResponse,
  type CreateRoomAckResponse,
  type GameMode,
  type JoinAckResponse,
  type MatchConfig,
  type RoomState,
  type TeamColor,
} from "@ddtank/shared";
import { socket } from "./socket";
import { loadRoomId, setRoomId } from "./session";

/** Envia um evento com ack e espera a resposta. */
function request<T extends AckResponse>(send: (ack: (res: T) => void) => void): Promise<T> {
  return new Promise<T>((resolve) => send(resolve));
}

/**
 * Estado da sala no cliente: conexão, sessão, estado público e ações.
 * O servidor é a fonte de verdade; o cliente só reflete o que recebe.
 * Quem cria a sala vira o dono automaticamente; não existe mais login de admin.
 */
export function useRoom(authToken: string | null) {
  const [connected, setConnected] = useState(socket.connected);
  const [socketId, setSocketId] = useState<string | undefined>(socket.id);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [myId, setMyIdState] = useState<string | null>(null);
  const myIdRef = useRef<string | null>(null);
  const restoringRef = useRef(false);
  const [restoring, setRestoring] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimer = useRef<number | undefined>(undefined);

  const setMyId = useCallback((id: string | null) => {
    myIdRef.current = id;
    setMyIdState(id);
  }, []);

  const showFlash = useCallback((message: string) => {
    setFlash(message);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), 4000);
  }, []);

  /** Reentra na mesma sala após conectar ou reconectar (F5), se esta aba estava em uma. */
  const restore = useCallback(async () => {
    const roomId = loadRoomId();
    if (!authToken || !roomId || restoringRef.current) return;

    restoringRef.current = true;
    setRestoring(true);
    try {
      const res = await request<JoinAckResponse>((ack) =>
        socket.emit(SOCKET_EVENTS.LOBBY_JOIN, { authToken, roomId }, ack),
      );
      if (res.ok && res.playerId) {
        setMyId(res.playerId);
      } else {
        setRoomId(null);
        setMyId(null);
        setNotice(res.error ?? "Não foi possível restaurar a sessão.");
      }
    } finally {
      restoringRef.current = false;
      setRestoring(false);
    }
  }, [authToken, setMyId]);

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      setSocketId(socket.id);
      void restore();
    };
    const onDisconnect = () => {
      setConnected(false);
      setSocketId(undefined);
    };
    const onState = (state: RoomState) => {
      setRoom(state);
      // Se eu não estou mais na sala (ex.: expirou a reconexão), esta aba deixa de estar nela.
      const id = myIdRef.current;
      if (id && !state.players.some((p) => p.id === id)) {
        setRoomId(null);
        setMyId(null);
      }
    };
    const onKicked = ({ reason }: { reason: string }) => {
      setRoomId(null);
      setMyId(null);
      setNotice(reason);
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on(SOCKET_EVENTS.ROOM_STATE, onState);
    socket.on(SOCKET_EVENTS.ROOM_KICKED, onKicked);
    if (socket.connected) onConnect();

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off(SOCKET_EVENTS.ROOM_STATE, onState);
      socket.off(SOCKET_EVENTS.ROOM_KICKED, onKicked);
    };
  }, [restore, setMyId]);

  useEffect(() => () => window.clearTimeout(flashTimer.current), []);

  // -------------------------------------------------------------------------
  // Ações
  // -------------------------------------------------------------------------

  /** Entra em uma sala do Hub com a conta desta aba. Retorna a mensagem de erro, ou null em caso de sucesso. */
  const join = useCallback(
    async (roomId: string): Promise<string | null> => {
      if (!authToken) return "Entre na sua conta para jogar.";
      const res = await request<JoinAckResponse>((ack) =>
        socket.emit(SOCKET_EVENTS.LOBBY_JOIN, { authToken, roomId }, ack),
      );
      if (!res.ok || !res.playerId) return res.error ?? "Não foi possível entrar na sala.";
      setRoomId(roomId);
      setNotice(null);
      setMyId(res.playerId);
      return null;
    },
    [authToken, setMyId],
  );

  /** Cria uma sala e entra nela como dono. Retorna a mensagem de erro, ou null em caso de sucesso. */
  const createRoom = useCallback(
    async (name: string, mode: GameMode): Promise<string | null> => {
      if (!authToken) return "Entre na sua conta para criar uma sala.";
      const res = await request<CreateRoomAckResponse>((ack) =>
        socket.emit(SOCKET_EVENTS.HUB_CREATE_ROOM, { authToken, name, mode }, ack),
      );
      if (!res.ok || !res.roomId || !res.playerId) return res.error ?? "Não foi possível criar a sala.";
      setRoomId(res.roomId);
      setNotice(null);
      setMyId(res.playerId);
      return null;
    },
    [authToken, setMyId],
  );

  /** Ação genérica: mostra o erro do servidor como aviso temporário. */
  const act = useCallback(
    async (send: (ack: (res: AckResponse) => void) => void): Promise<string | null> => {
      const res = await request<AckResponse>(send);
      if (res.ok) return null;
      const message = res.error ?? "Ação não permitida.";
      showFlash(message);
      return message;
    },
    [showFlash],
  );

  /** Sai da sala atual (volta ao Hub, quem chama decide para onde ir). */
  const leave = useCallback(async () => {
    await request<AckResponse>((ack) => socket.emit(SOCKET_EVENTS.LOBBY_LEAVE, ack));
    setRoomId(null);
    setMyId(null);
  }, [setMyId]);

  const setReady = useCallback(
    (ready: boolean) => act((ack) => socket.emit(SOCKET_EVENTS.LOBBY_SET_READY, { ready }, ack)),
    [act],
  );

  const selectTeam = useCallback(
    (team: TeamColor) => act((ack) => socket.emit(SOCKET_EVENTS.LOBBY_SELECT_TEAM, { team }, ack)),
    [act],
  );

  const updateConfig = useCallback(
    (patch: Partial<MatchConfig>) => act((ack) => socket.emit(SOCKET_EVENTS.ADMIN_UPDATE_CONFIG, patch, ack)),
    [act],
  );

  const movePlayerTeam = useCallback(
    (targetPlayerId: string, team: TeamColor) =>
      act((ack) => socket.emit(SOCKET_EVENTS.ADMIN_MOVE_PLAYER_TEAM, { targetPlayerId, team }, ack)),
    [act],
  );

  const kickPlayer = useCallback(
    (targetPlayerId: string) =>
      act((ack) => socket.emit(SOCKET_EVENTS.ADMIN_KICK_PLAYER, { targetPlayerId }, ack)),
    [act],
  );

  const startMatch = useCallback(
    () => act((ack) => socket.emit(SOCKET_EVENTS.ADMIN_START_MATCH, ack)),
    [act],
  );

  const returnToLobby = useCallback(
    () => act((ack) => socket.emit(SOCKET_EVENTS.ADMIN_RETURN_TO_LOBBY, ack)),
    [act],
  );

  /** Revanche: nova partida com os mesmos jogadores, direto do placar final. */
  const rematch = useCallback(() => act((ack) => socket.emit(SOCKET_EVENTS.ADMIN_REMATCH, ack)), [act]);

  const me = room?.players.find((p) => p.id === myId) ?? null;

  return {
    connected,
    socketId,
    room,
    me,
    restoring,
    notice,
    dismissNotice: () => setNotice(null),
    flash,
    join,
    createRoom,
    leave,
    setReady,
    selectTeam,
    updateConfig,
    movePlayerTeam,
    kickPlayer,
    startMatch,
    returnToLobby,
    rematch,
  };
}
