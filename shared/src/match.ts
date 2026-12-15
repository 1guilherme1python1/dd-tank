import type { AvatarId } from "./avatars.js";
import type { CombatItemId, ItemId, ModifierItemId, TacticalItemId } from "./items.js";
import type { MapId, TeamColor } from "./room.js";
import type { Crater } from "./terrain.js";
import type { MatchProgressEntry } from "./progression.js";

export type Facing = "left" | "right";

export const DEFAULT_MAX_HP = 250;

/** Ângulo padrão do canhão, em graus, relativo à direção que o personagem olha (positivo = para cima). */
export const DEFAULT_AIM_ANGLE = 45;
export const MIN_AIM_ANGLE = 15;
export const MAX_AIM_ANGLE = 65;

/** Limites absolutos da mira: o cone do personagem nunca passa daqui, nem em ladeira. */
/** Clamp global da mira: abaixo de zero e acima de 90° (tiro de costas) até 130°. */
export const ABSOLUTE_MIN_AIM_ANGLE = -45;
export const ABSOLUTE_MAX_AIM_ANGLE = 130;
/** Inclinação do terreno (graus) que desloca a janela de mira. Acima disso, o deslocamento para. */
export const MAX_AIM_SLOPE_DEG = 65;

export interface AimBounds {
  min: number;
  max: number;
}

/** Largura do cone de mira em graus. Fixa: o cone só desliza com o terreno, nunca encolhe. */
export const AIM_CONE_SPAN = MAX_AIM_ANGLE - MIN_AIM_ANGLE;

/** Energia de movimento (0..MAX_MOVE_ENERGY) gasta por cada item ao ser armado ou usado. */
export const ITEM_ENERGY_COSTS: Record<ItemId, number> = {
  attack_plus_2: 45,
  trident_x3: 50,
  attack_plus_1: 40,
  power_50: 35,
  power_40: 30,
  power_30: 25,
  power_20: 15,
  power_10: 10,
  teleport: 60,
  heal: 50,
  ice: 50,
  invisible: 40,
};

/** Delay extra somado ao jogador por cada item usado no turno. Menor delay joga primeiro. */
export const ITEM_DELAY_COSTS: Record<ItemId, number> = {
  attack_plus_2: 120,
  trident_x3: 120,
  attack_plus_1: 100,
  power_50: 85,
  power_40: 70,
  power_30: 55,
  power_20: 40,
  power_10: 30,
  teleport: 140,
  heal: 120,
  ice: 120,
  invisible: 100,
};

/** Delay somado ao jogador que age. Menor delay joga primeiro. */
export const DELAY_COSTS = {
  pass: 100,
  baseShot: 200,
  timeout: 250,
  powerShot: 150,
  /** Por cada 10 de energia de movimento gasta no turno. */
  movePer10Energy: 2,
  /** Teto da parcela de movimento. */
  moveMax: 20,
} as const;

/** Vento máximo (com 1 casa decimal) por mapa. Sorteado a cada turno. */
export const MAP_WIND_LIMITS: Record<MapId, number> = {
  meadow: 3.5,
  canyon: 4.5,
  islands: 6.0,
  fortress: 4.0,
  skyruins: 5.5,
  volcano: 5.0,
};

/**
 * Janela de mira: AIM_CONE_SPAN (50°) graus que desliza pela inclinação do terreno
 * (positivo = morro acima na direção em que ele olha) e fica sempre dentro de [ABSOLUTE_MIN, ABSOLUTE_MAX].
 * Em terreno plano devolve exatamente [MIN_AIM_ANGLE, MAX_AIM_ANGLE] = [15°, 65°]. Subindo na direção: a janela sobe
 * (ex.: 40°..90°); descendo: desce (ex.: -10°..40°). min < max sempre, e a largura é 50°.
 */
export function getAimAngleBounds(facing: Facing, slopeDeg: number): AimBounds {
  const raw = facing === "right" ? -slopeDeg : slopeDeg;
  const tilt = Math.min(MAX_AIM_SLOPE_DEG, Math.max(-MAX_AIM_SLOPE_DEG, raw));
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
export const MAX_CLIMB_PX = 16;
export const MAX_MOVE_ENERGY = 100;
export const MOVE_ENERGY_COST = 2;
/** Intervalo mínimo entre dois passos do mesmo jogador (anti-spam). */
export const MOVE_MIN_INTERVAL_MS = 35;

/** Power (super ataque estilo POW): carga máxima, multiplicadores e tamanho da munição. */
export const POWER_MAX_CHARGES = 6;
export const POWER_CRATER_MULTIPLIER = 1.5;
export const POWER_SPLASH_MULTIPLIER = 1.35;
export const POWER_PROJECTILE_SCALE = 1.5;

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
  /** Sprite do personagem na arena. */
  avatarId: AvatarId;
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
  items: Record<TacticalItemId, number>;
  /** Avião ou Gelo armados para o próximo tiro (no máximo um). */
  armedItems: ModifierItemId[];
  /** Habilidades de combate ativadas neste turno (cada uma só uma vez). Zeram ao trocar de turno. */
  combatItems: CombatItemId[];
  /** Verdadeiro depois de usar o Kit Médico neste turno. */
  healedThisTurn: boolean;
  /** Delay acumulado: quem tem menos joga primeiro. Começa em 0. */
  delay: number;
  /** Faixa de mira válida agora, em graus (depende do terreno e da direção). */
  minAimAngle: number;
  maxAimAngle: number;
  /** Cargas de Power acumuladas (1 por turno de ataque normal). Máximo POWER_MAX_CHARGES. */
  powerCharges: number;
  /** Power ativado para o próximo tiro deste turno. Só vale com powerCharges cheio. */
  powerArmed: boolean;
  /** Turnos que ainda serão perdidos pelo Gelo (0, 1 ou 2). Cada vez que a vez chegaria, perde um. */
  frozenTurns: number;
  /** Turnos restantes de invisibilidade para inimigos. 0 = visível. */
  invisibleTurns: number;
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
  /** Próximos jogadores pela ordem de menor delay (até 4). */
  turnOrderPreview: string[];
  /** Verdadeiro se o jogador da vez também jogou no turno anterior. */
  isExtraTurn: boolean;
  /** Avisos do lance atual: congelamento, gelo quebrado e descongelamento. Zeram ao começar o próximo disparo ou turno. */
  notices: string[];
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
  /** Verdadeiro se o jogador da vez também jogou no turno anterior. */
  isExtraTurn: boolean;
  /** Próximos jogadores pela ordem de menor delay (até 4). */
  turnOrderPreview: string[];
  turnNumber: number;
  activePlayerId: string | null;
  turnPhase: TurnPhase;
  turnEndsAt: number;
  serverTime: number;
  wind: number;
  players: MatchPlayerState[];
}

/** Resultado da partida como a simulação o conhece: placar e MVP, antes de gravar. */
export interface MatchResultData {
  winner: MatchWinner;
  players: MatchPlayerState[];
  stats: MatchPlayerStats[];
  mvpPlayerId: string | null;
}

/** Fim da partida enviado aos clientes: o resultado mais o XP ganho e a mudança de nível de cada jogador. */
export interface MatchEndedPayload extends MatchResultData {
  /** Vazio quando a partida não foi gravada (sem banco ou conta). */
  progression: MatchProgressEntry[];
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
export type ProjectileKind = "standard" | "boosted" | "teleport" | "ice";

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
  /** Verdadeiro se o disparo consumiu o Power: munição maior, explosão reforçada. */
  isPowerShot?: boolean;
  /** Verdadeiro se o disparo foi o cristal de Gelo: sem dano, congela os inimigos perto do impacto. */
  isIceShot?: boolean;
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
