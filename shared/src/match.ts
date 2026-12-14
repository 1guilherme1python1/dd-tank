import type { ItemId } from "./items.js";
import type { MapId, TeamColor } from "./room.js";
import type { Crater } from "./terrain.js";

export type Facing = "left" | "right";

export const DEFAULT_MAX_HP = 100;

/** Ângulo padrão do canhão, em graus, relativo à direção que o personagem olha (positivo = para cima). */
export const DEFAULT_AIM_ANGLE = 45;
export const MIN_AIM_ANGLE = -20;
export const MAX_AIM_ANGLE = 85;

/** Limites absolutos da mira: o cone do personagem nunca passa daqui, nem em ladeira. */
export const ABSOLUTE_MIN_AIM_ANGLE = -65;
export const ABSOLUTE_MAX_AIM_ANGLE = 90;

export interface AimBounds {
  min: number;
  max: number;
}

/** Largura do cone de mira em graus. Fixa: o cone só desliza com o terreno, nunca encolhe. */
export const AIM_CONE_SPAN = MAX_AIM_ANGLE - MIN_AIM_ANGLE;

/**
 * Cone de mira permitido: uma janela de AIM_CONE_SPAN graus que desliza pela inclinação do terreno
 * (positivo = morro acima na direção em que ele olha) e fica sempre dentro de [ABSOLUTE_MIN, ABSOLUTE_MAX].
 * Em terreno plano devolve exatamente [MIN_AIM_ANGLE, MAX_AIM_ANGLE]. min < max sempre, e a largura é 105°.
 */
export function getAimAngleBounds(facing: Facing, slopeDeg: number): AimBounds {
  const tilt = facing === "right" ? -slopeDeg : slopeDeg;
  const lowest = Math.min(
    ABSOLUTE_MAX_AIM_ANGLE - AIM_CONE_SPAN,
    Math.max(ABSOLUTE_MIN_AIM_ANGLE, MIN_AIM_ANGLE + tilt),
  );
  return { min: lowest, max: lowest + AIM_CONE_SPAN };
}

/** Prende um ângulo ao cone. Servidor e cliente usam esta mesma função. */
export function clampAimToBounds(angle: number, bounds: AimBounds): number {
  return Math.min(bounds.max, Math.max(bounds.min, angle));
}

/** Limites da cratera de teste do admin (match:debugCrater). */
export const CRATER_DEFAULT_RADIUS = 55;
export const CRATER_MIN_RADIUS = 20;
export const CRATER_MAX_RADIUS = 100;

/** Movimento: deslocamento por passo, altura máxima de degrau (por passo de 4 px) e energia. */
export const MOVE_STEP_PX = 4;
export const MAX_CLIMB_PX = 12;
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
  /** Inclinação do terreno sob o personagem, em graus (positivo = o chão desce para a direita). */
  slopeAngle: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  color: string;
  moveEnergy: number;
  maxMoveEnergy: number;
  /** Cargas restantes de cada item. */
  items: Record<ItemId, number>;
  /** Modificadores armados para o próximo tiro. Subconjunto válido de double_shot, damage_boost e teleport. */
  armedItems: ItemId[];
  /** Verdadeiro depois de usar o Kit Médico neste turno. */
  healedThisTurn: boolean;
}

/** Estatísticas de um jogador na partida (placar final e MVP). */
export interface MatchPlayerStats {
  playerId: string;
  nickname: string;
  team: TeamColor | null;
  /** Dano causado em inimigos. Não conta auto-dano nem dano em aliado. */
  damageDealt: number;
  /** Abates de inimigos, incluindo queda no abismo causada por um tiro do atirador. */
  kills: number;
  /** Turnos em que atirou (teleporte não conta). */
  shotsFired: number;
  /** Turnos de tiro que causaram dano em inimigo ou derrubaram pelo menos um. */
  shotsHit: number;
  itemsUsed: number;
  survived: boolean;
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
  /** Placar da partida, na ordem de entrada dos jogadores. */
  stats: MatchPlayerStats[];
  /** Melhor jogador: maior dano, depois mais abates, depois quem sobreviveu. null sem jogadores. */
  mvpPlayerId: string | null;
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

/** Payload de `match:aim`. O servidor faz o clamp ao cone do terreno (getAimAngleBounds). */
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

/** Fim da partida, com placar e MVP. */
export interface MatchEndedPayload {
  winner: MatchWinner;
  players: MatchPlayerState[];
  stats: MatchPlayerStats[];
  mvpPlayerId: string | null;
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

/** Tipo de projétil: normal, com +50% de dano, ou avião de teleporte (sem dano nem cratera). */
export type ProjectileKind = "standard" | "boosted" | "teleport";

/** Um projétil já resolvido pelo servidor. */
export interface ResolvedProjectile {
  /** 0 para o primeiro projétil, 1 para o segundo (+1 Tiro). */
  index: number;
  /** Atraso em relação ao disparo: 0 para o primeiro, MULTI_SHOT_DELAY_MS para o segundo. */
  launchDelayMs: number;
  kind: ProjectileKind;
  trajectory: TrajectoryPoint[];
  flightDurationMs: number;
  impact: ShotImpact;
  crater: Crater | null;
  damages: ShotDamageEntry[];
  /** Para o teleporte: onde o atirador pousou. null se não teleportou (ou não é teleporte). */
  teleportedTo: { x: number; y: number } | null;
  /** Estado dos personagens logo após este projétil. */
  playersAfter: MatchPlayerState[];
}

/** Resultado completo de um disparo (1 ou 2 projéteis), enviado a todos para animar voo, explosão e dano. */
export interface MatchShotFiredPayload {
  shooterId: string;
  facing: Facing;
  angle: number;
  power: number;
  wind: number;
  /** Modificadores que foram consumidos neste disparo. */
  usedItems: ItemId[];
  projectiles: ResolvedProjectile[];
  /** Quando a fase RESOLVING termina de animar: máx. (atraso + voo) entre os projéteis. */
  totalDurationMs: number;
  playersFinal: MatchPlayerState[];
}

/** Payload de `match:toggleItem`. Para heal aplica na hora; para os outros arma ou desarma. */
export interface ToggleItemPayload {
  itemId: ItemId;
}

/** Payload de `match:playerHealed`: broadcast leve para o efeito visual de cura. */
export interface PlayerHealedPayload {
  playerId: string;
  /** HP realmente recuperado (pode ser menos que HEAL_AMOUNT perto do máximo). */
  amount: number;
  newHp: number;
  player: MatchPlayerState;
}
