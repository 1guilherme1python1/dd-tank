import type { MapId, TeamColor } from "./room.js";
import type { Crater } from "./terrain.js";

export type Facing = "left" | "right";

export const DEFAULT_MAX_HP = 100;

/** Ângulo padrão do canhão, em graus, relativo à direção que o personagem olha (positivo = para cima). */
export const DEFAULT_AIM_ANGLE = 45;
export const MIN_AIM_ANGLE = -20;
export const MAX_AIM_ANGLE = 85;

/** Limites da cratera de teste do admin (match:debugCrater). */
export const CRATER_DEFAULT_RADIUS = 55;
export const CRATER_MIN_RADIUS = 20;
export const CRATER_MAX_RADIUS = 100;

/** Movimento: deslocamento por passo, altura máxima de degrau e energia. */
export const MOVE_STEP_PX = 4;
export const MAX_CLIMB_PX = 10;
export const MAX_MOVE_ENERGY = 100;
export const MOVE_ENERGY_COST = 2;
/** Intervalo mínimo entre dois passos do mesmo jogador (anti-spam). */
export const MOVE_MIN_INTERVAL_MS = 35;

/** Turno: vento e tempo para um jogador desconectado perder a vez. */
export const WIND_MAX = 5;
export const TURN_DISCONNECT_TIMEOUT_MS = 5000;

export type TurnPhase = "AIMING" | "RESOLVING" | "ENDED";

export type MatchWinner =
  | { type: "TEAM"; team: TeamColor }
  | { type: "PLAYER"; playerId: string; nickname: string }
  | { type: "DRAW" };

/** Estado público de um personagem na partida. */
export interface MatchPlayerState {
  playerId: string;
  nickname: string;
  team: TeamColor | null;
  connected: boolean;
  /** Centro do personagem, em pixels do mundo. */
  x: number;
  y: number;
  facing: Facing;
  aimAngle: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  color: string;
  moveEnergy: number;
  maxMoveEnergy: number;
}

/** Estado completo da partida, enviado via `match:state`. O terreno vai como craters, nunca como imagem. */
export interface MatchState {
  mapId: MapId;
  worldWidth: number;
  worldHeight: number;
  craters: Crater[];
  players: MatchPlayerState[];
  turnNumber: number;
  turnOrder: string[];
  activePlayerId: string | null;
  turnPhase: TurnPhase;
  /** Timestamp UTC (ms) em que o turno atual acaba. */
  turnEndsAt: number;
  /** Timestamp UTC (ms) do servidor no momento do envio: o cliente calcula o próprio offset com ele. */
  serverTime: number;
  /** Vento de -5 a +5 (negativo = esquerda). 0 se o vento está desligado. */
  wind: number;
  winner: MatchWinner | null;
}

/** Payload de `match:crater`: uma cratera nova e a lista atualizada de personagens. */
export interface MatchCraterPayload {
  crater: Crater;
  players: MatchPlayerState[];
}

/** Payload de `match:debugCrater` (somente admin, somente em PLAYING). */
export interface DebugCraterPayload {
  x: number;
  y: number;
  radius?: number;
}

/** Payload de `match:move`. */
export interface MatchMovePayload {
  direction: Facing;
}

/** Payload de `match:aim`. O servidor faz o clamp entre MIN_AIM_ANGLE e MAX_AIM_ANGLE. */
export interface MatchAimPayload {
  angle: number;
}

/** Broadcast leve: um personagem mudou (movimento, mira ou conexão). */
export interface MatchPlayerUpdatedPayload {
  player: MatchPlayerState;
}

/** Início de turno. Inclui os personagens para o cliente atualizar sem pedir o estado inteiro. */
export interface MatchTurnChangedPayload {
  turnNumber: number;
  activePlayerId: string | null;
  turnPhase: TurnPhase;
  turnEndsAt: number;
  serverTime: number;
  wind: number;
  players: MatchPlayerState[];
}

/** Fim da partida. */
export interface MatchEndedPayload {
  winner: MatchWinner;
  players: MatchPlayerState[];
}

/** Ponto da trajetória do projétil. t em segundos desde o disparo. */
export interface TrajectoryPoint {
  x: number;
  y: number;
  t: number;
}

/** Onde o projétil terminou. OUT_OF_BOUNDS = saiu da arena pela lateral, pelo fundo ou pelo tempo. */
export type ShotImpact =
  | { type: "OUT_OF_BOUNDS"; x: number; y: number }
  | { type: "PLAYER"; x: number; y: number }
  | { type: "TERRAIN"; x: number; y: number };

/** Payload de `match:fire`. Power 1..100. Angle opcional: reenvia a mira mais recente. */
export interface FireShotPayload {
  power: number;
  angle?: number;
}

/** Dano recebido por um jogador em um tiro. */
export interface ShotDamageEntry {
  playerId: string;
  amount: number;
  newHp: number;
  killed: boolean;
  fellOut: boolean;
}

/** Resultado completo de um tiro, enviado a todos para animar voo, explosão e dano. */
export interface MatchShotFiredPayload {
  shooterId: string;
  facing: Facing;
  angle: number;
  power: number;
  wind: number;
  trajectory: TrajectoryPoint[];
  flightDurationMs: number;
  impact: ShotImpact;
  crater: Crater | null;
  damages: ShotDamageEntry[];
  playersAfter: MatchPlayerState[];
}
