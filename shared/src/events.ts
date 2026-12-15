import type { GameMode, MatchConfig, RoomState, RoomSummary, TeamColor } from "./room.js";
import type {
  DebugCraterPayload,
  MatchAimPayload,
  MatchCraterPayload,
  FireShotPayload,
  MatchEndedPayload,
  MatchMovePayload,
  MatchShotFiredPayload,
  MatchPlayerUpdatedPayload,
  MatchState,
  MatchTurnChangedPayload,
  PlayerHealedPayload,
  ToggleItemPayload,
} from "./match.js";

/**
 * Fonte única de verdade dos nomes de eventos Socket.IO.
 * Use estas constantes (nunca strings soltas) no servidor e no cliente.
 */
export const SOCKET_EVENTS = {
  // Handshake / utilidades
  SERVER_HELLO: "server:hello",
  CLIENT_PING: "client:ping",

  // Hub de salas (client -> server, com ack; hub:rooms é server -> client)
  HUB_SUBSCRIBE: "hub:subscribe",
  HUB_UNSUBSCRIBE: "hub:unsubscribe",
  HUB_CREATE_ROOM: "hub:createRoom",
  HUB_ROOMS: "hub:rooms",

  // Lobby (client -> server)
  LOBBY_JOIN: "lobby:join",
  LOBBY_LEAVE: "lobby:leave",
  LOBBY_SET_READY: "lobby:setReady",
  LOBBY_SELECT_TEAM: "lobby:selectTeam",
  LOBBY_QUICK_CHAT: "lobby:quickChat",

  // Dono da sala (client -> server). Quem cria a sala é o dono; não há senha.
  ADMIN_UPDATE_CONFIG: "admin:updateConfig",
  ADMIN_MOVE_PLAYER_TEAM: "admin:movePlayerTeam",
  ADMIN_KICK_PLAYER: "admin:kickPlayer",
  ADMIN_START_MATCH: "admin:startMatch",
  ADMIN_RETURN_TO_LOBBY: "admin:returnToLobby",
  ADMIN_REMATCH: "admin:rematch",

  // Estado (server -> client)
  ROOM_STATE: "room:state",
  ROOM_KICKED: "room:kicked",
  LOBBY_QUICK_CHAT_BUBBLE: "lobby:quickChatBubble",

  // Partida (server -> client)
  MATCH_STATE: "match:state",
  MATCH_CRATER: "match:crater",
  MATCH_PLAYER_UPDATED: "match:playerUpdated",
  MATCH_TURN_CHANGED: "match:turnChanged",
  MATCH_ENDED: "match:ended",
  MATCH_SHOT_FIRED: "match:shotFired",
  MATCH_PLAYER_HEALED: "match:playerHealed",

  // Partida (client -> server)
  MATCH_DEBUG_CRATER: "match:debugCrater",
  MATCH_MOVE: "match:move",
  MATCH_AIM: "match:aim",
  MATCH_PASS_TURN: "match:passTurn",
  MATCH_FIRE: "match:fire",
  MATCH_TOGGLE_ITEM: "match:toggleItem",
  MATCH_ACTIVATE_POWER: "match:activatePower",
} as const;

// ---------------------------------------------------------------------------
// Payloads e acks
// ---------------------------------------------------------------------------

/** Resposta padrão (ack) de qualquer evento. */
export interface AckResponse {
  ok: boolean;
  error?: string;
}

/** Entrada em uma sala: só com uma conta válida (token de /api/auth/login ou /register). */
export interface JoinPayload {
  authToken: string;
  roomId: string;
}

export interface JoinAckResponse extends AckResponse {
  /** Igual ao id da conta: a mesma conta sempre ocupa a mesma vaga. */
  playerId?: string;
  roomId?: string;
}

/** Criação de sala: quem cria entra como dono. Nome opcional (até 24 caracteres). */
export interface CreateRoomPayload {
  authToken: string;
  name?: string;
  mode?: GameMode;
}

export interface CreateRoomAckResponse extends AckResponse {
  roomId?: string;
  playerId?: string;
}

export interface HubSubscribeAckResponse extends AckResponse {
  rooms?: RoomSummary[];
}

/** Fala rápida escolhida na sala (id do catálogo QUICK_CHAT_PHRASES). */
export interface QuickChatPayload {
  phraseId: string;
}

/** Balão de fala retransmitido para a sala: quem falou e o texto já validado. */
export interface QuickChatBubblePayload {
  playerId: string;
  text: string;
}

export interface SetReadyPayload {
  ready: boolean;
}

export interface SelectTeamPayload {
  team: TeamColor;
}

export type UpdateConfigPayload = Partial<MatchConfig>;

export interface MovePlayerTeamPayload {
  targetPlayerId: string;
  team: TeamColor;
}

export interface KickPlayerPayload {
  targetPlayerId: string;
}

/** Payload do evento room:kicked. */
export interface KickedPayload {
  reason: string;
}

/** Payload enviado pelo servidor logo após a conexão do cliente. */
export interface ServerHelloPayload {
  maxPlayers: number;
  serverTime: string; // ISO 8601
}

/** Resposta (ack) do evento client:ping. */
export interface PingResponse {
  ok: true;
  serverTime: string; // ISO 8601
}

// ---------------------------------------------------------------------------
// Contrato tipado
// ---------------------------------------------------------------------------

/** Eventos emitidos pelo servidor para o cliente. */
export interface ServerToClientEvents {
  [SOCKET_EVENTS.SERVER_HELLO]: (payload: ServerHelloPayload) => void;
  [SOCKET_EVENTS.HUB_ROOMS]: (rooms: RoomSummary[]) => void;
  [SOCKET_EVENTS.ROOM_STATE]: (state: RoomState) => void;
  [SOCKET_EVENTS.ROOM_KICKED]: (payload: KickedPayload) => void;
  [SOCKET_EVENTS.LOBBY_QUICK_CHAT_BUBBLE]: (payload: QuickChatBubblePayload) => void;
  [SOCKET_EVENTS.MATCH_STATE]: (state: MatchState) => void;
  [SOCKET_EVENTS.MATCH_CRATER]: (payload: MatchCraterPayload) => void;
  [SOCKET_EVENTS.MATCH_PLAYER_UPDATED]: (payload: MatchPlayerUpdatedPayload) => void;
  [SOCKET_EVENTS.MATCH_TURN_CHANGED]: (payload: MatchTurnChangedPayload) => void;
  [SOCKET_EVENTS.MATCH_ENDED]: (payload: MatchEndedPayload) => void;
  [SOCKET_EVENTS.MATCH_SHOT_FIRED]: (payload: MatchShotFiredPayload) => void;
  [SOCKET_EVENTS.MATCH_PLAYER_HEALED]: (payload: PlayerHealedPayload) => void;
}

/** Eventos emitidos pelo cliente para o servidor (todos com ack). */
export interface ClientToServerEvents {
  [SOCKET_EVENTS.CLIENT_PING]: (ack: (response: PingResponse) => void) => void;

  [SOCKET_EVENTS.HUB_SUBSCRIBE]: (ack: (res: HubSubscribeAckResponse) => void) => void;
  [SOCKET_EVENTS.HUB_UNSUBSCRIBE]: (ack: (res: AckResponse) => void) => void;
  [SOCKET_EVENTS.HUB_CREATE_ROOM]: (payload: CreateRoomPayload, ack: (res: CreateRoomAckResponse) => void) => void;

  [SOCKET_EVENTS.LOBBY_JOIN]: (payload: JoinPayload, ack: (res: JoinAckResponse) => void) => void;
  [SOCKET_EVENTS.LOBBY_LEAVE]: (ack: (res: AckResponse) => void) => void;
  [SOCKET_EVENTS.LOBBY_SET_READY]: (payload: SetReadyPayload, ack: (res: AckResponse) => void) => void;
  [SOCKET_EVENTS.LOBBY_SELECT_TEAM]: (payload: SelectTeamPayload, ack: (res: AckResponse) => void) => void;
  [SOCKET_EVENTS.LOBBY_QUICK_CHAT]: (payload: QuickChatPayload, ack: (res: AckResponse) => void) => void;

  [SOCKET_EVENTS.ADMIN_UPDATE_CONFIG]: (payload: UpdateConfigPayload, ack: (res: AckResponse) => void) => void;
  [SOCKET_EVENTS.ADMIN_MOVE_PLAYER_TEAM]: (payload: MovePlayerTeamPayload, ack: (res: AckResponse) => void) => void;
  [SOCKET_EVENTS.ADMIN_KICK_PLAYER]: (payload: KickPlayerPayload, ack: (res: AckResponse) => void) => void;
  [SOCKET_EVENTS.ADMIN_START_MATCH]: (ack: (res: AckResponse) => void) => void;
  [SOCKET_EVENTS.ADMIN_RETURN_TO_LOBBY]: (ack: (res: AckResponse) => void) => void;
  [SOCKET_EVENTS.ADMIN_REMATCH]: (ack: (res: AckResponse) => void) => void;

  [SOCKET_EVENTS.MATCH_DEBUG_CRATER]: (payload: DebugCraterPayload, ack: (res: AckResponse) => void) => void;
  [SOCKET_EVENTS.MATCH_MOVE]: (payload: MatchMovePayload, ack: (res: AckResponse) => void) => void;
  [SOCKET_EVENTS.MATCH_AIM]: (payload: MatchAimPayload, ack: (res: AckResponse) => void) => void;
  [SOCKET_EVENTS.MATCH_PASS_TURN]: (ack: (res: AckResponse) => void) => void;
  [SOCKET_EVENTS.MATCH_FIRE]: (payload: FireShotPayload, ack: (res: AckResponse) => void) => void;
  [SOCKET_EVENTS.MATCH_TOGGLE_ITEM]: (payload: ToggleItemPayload, ack: (res: AckResponse) => void) => void;
  [SOCKET_EVENTS.MATCH_ACTIVATE_POWER]: (ack: (res: AckResponse) => void) => void;
}
