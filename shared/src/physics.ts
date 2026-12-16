import { ABSOLUTE_MAX_AIM_ANGLE, ABSOLUTE_MIN_AIM_ANGLE, type Facing, type ShotImpact, type TrajectoryPoint } from "./match.js";
import type { GameMode } from "./room.js";
import { PLAYER_RADIUS, WORLD_HEIGHT, WORLD_WIDTH, isBodyClear, isSolidPixel } from "./terrain.js";

// ---------------------------------------------------------------------------
// Constantes calibradas para a arena 1600x900. Servidor e cliente usam as mesmas.
// ---------------------------------------------------------------------------

export const GRAVITY = 520; // px/s²
export const WIND_ACCEL_PER_UNIT = 32; // px/s² por unidade de vento (-5..+5)
export const MIN_POWER = 1;
export const MAX_POWER = 100;
export const MIN_LAUNCH_SPEED = 220; // px/s
export const MAX_LAUNCH_SPEED = 980; // px/s
export const PROJECTILE_RADIUS = 5;
export const SIMULATION_DT = 1 / 120;
export const MAX_FLIGHT_SECONDS = 8;
export const SELF_COLLISION_GRACE_SECONDS = 0.08;
export const BLAST_RADIUS = 56;
export const DAMAGE_RADIUS = 78;
export const MAX_DIRECT_DAMAGE = 38;
export const MIN_SPLASH_DAMAGE = 8;
/** Tempo extra depois do impacto para a animação de explosão e queda antes do próximo turno. */
export const EXPLOSION_SETTLE_MS = 900;

/** Amostra a trajetória a cada 2 passos de simulação (60 pontos por segundo). */
const SAMPLE_EVERY_STEPS = 2;
/** Ponta do canhão: a bala nasce um pouco além do corpo. */
const MUZZLE_OFFSET = PLAYER_RADIUS + 4;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** Velocidade de saída linear entre MIN_LAUNCH_SPEED e MAX_LAUNCH_SPEED. */
export function powerToSpeed(power: number): number {
  const p = clamp(power, MIN_POWER, MAX_POWER);
  return MIN_LAUNCH_SPEED + ((MAX_LAUNCH_SPEED - MIN_LAUNCH_SPEED) * (p - MIN_POWER)) / (MAX_POWER - MIN_POWER);
}

/** Clamp só nos limites absolutos da mira. O cone de cada personagem (ladeiras) é aplicado pelo servidor. */
export function clampAimAngle(angle: number): number {
  return clamp(angle, ABSOLUTE_MIN_AIM_ANGLE, ABSOLUTE_MAX_AIM_ANGLE);
}

export interface ShotBody {
  monster?: import("./pve.js").MonsterId;
  playerId: string;
  x: number;
  y: number;
  alive: boolean;
}

// Centro do corpo acima dos pés. Asas e enfeites ficam fora da área de acerto.
const monsterBodies = {
  bud: { height: 24, radius: 24 },
  ember: { height: 32, radius: 21 },
  frost: { height: 32, radius: 21 },
  kraken: { height: 42, radius: 38 },
};

function bodyDistance(p: ShotBody, x: number, y: number, shooterId: string) {
  const body = p.monster && p.playerId !== shooterId ? monsterBodies[p.monster] : undefined;
  if (!body) return Math.hypot(x - p.x, y - p.y) - PLAYER_RADIUS;
  return Math.hypot(x - p.x, y - (p.y + PLAYER_RADIUS - body.height)) - body.radius;
}

export interface ShotInput {
  mask: Uint8Array;
  shooter: { playerId: string; x: number; y: number; facing: Facing };
  /** Personagens que podem ser atingidos (o atirador também, depois da carência inicial). */
  players: readonly ShotBody[];
  angle: number;
  power: number;
  wind: number;
}

export interface ShotResult {
  trajectory: TrajectoryPoint[];
  impact: ShotImpact;
  flightSeconds: number;
}

/**
 * Simula um tiro passo a passo (determinístico). Topo aberto: o projétil pode subir acima do mapa
 * e voltar pela gravidade. Termina em OUT_OF_BOUNDS, PLAYER ou TERRAIN.
 */
export function simulateShot(input: ShotInput): ShotResult {
  const { mask, shooter, players, wind } = input;
  const dir = shooter.facing === "right" ? 1 : -1;
  const rad = (clampAimAngle(input.angle) * Math.PI) / 180;
  const speed = powerToSpeed(input.power);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  let x = shooter.x + dir * cos * MUZZLE_OFFSET;
  let y = shooter.y - sin * MUZZLE_OFFSET;
  let vx = dir * cos * speed;
  let vy = -sin * speed;

  const trajectory: TrajectoryPoint[] = [{ x, y, t: 0 }];
  let t = 0;
  let step = 0;
  let impact: ShotImpact | null = null;

  while (impact === null) {
    t += SIMULATION_DT;
    step++;
    vx += wind * WIND_ACCEL_PER_UNIT * SIMULATION_DT;
    vy += GRAVITY * SIMULATION_DT;
    x += vx * SIMULATION_DT;
    y += vy * SIMULATION_DT;

    if (x < -100 || x > WORLD_WIDTH + 100 || y > WORLD_HEIGHT + 50 || t > MAX_FLIGHT_SECONDS) {
      impact = { type: "OUT_OF_BOUNDS", x, y };
      break;
    }

    for (const p of players) {
      if (!p.alive) continue;
      if (p.playerId === shooter.playerId && t < SELF_COLLISION_GRACE_SECONDS) continue;
      if (bodyDistance(p, x, y, shooter.playerId) <= PROJECTILE_RADIUS) {
        impact = { type: "PLAYER", x, y };
        break;
      }
    }
    if (impact === null && isSolidPixel(mask, x, y)) {
      impact = { type: "TERRAIN", x, y };
    }

    if (impact === null && step % SAMPLE_EVERY_STEPS === 0) {
      trajectory.push({ x, y, t });
    }
  }

  trajectory.push({ x: impact.x, y: impact.y, t });
  return { trajectory, impact, flightSeconds: t };
}

/** Aplica um multiplicador ao dano e arredonda para inteiro (ex.: +50% sobre 38 = 57). */
export function scaleDamage(amount: number, multiplier: number): number {
  return Math.round(amount * multiplier);
}

/**
 * Ponto de pouso do teleporte: sobe a partir de logo acima do impacto até achar um corpo livre.
 * Não assenta o personagem: quem cuida disso é a rotina de queda do servidor. null se não há espaço.
 */
export function findTeleportSpot(mask: Uint8Array, impact: { x: number; y: number }): { x: number; y: number } | null {
  const x = Math.min(WORLD_WIDTH - PLAYER_RADIUS, Math.max(PLAYER_RADIUS, impact.x));
  let y = Math.min(WORLD_HEIGHT - PLAYER_RADIUS, Math.max(PLAYER_RADIUS, impact.y - PLAYER_RADIUS));
  while (y >= PLAYER_RADIUS) {
    if (isBodyClear(mask, x, y)) return { x, y };
    y -= 1;
  }
  return null;
}

export interface BlastBody {
  monster?: import("./pve.js").MonsterId;
  playerId: string;
  team: "RED" | "BLUE" | null;
  x: number;
  y: number;
  alive: boolean;
}

export interface BlastHit {
  playerId: string;
  amount: number;
}

/**
 * Dano da explosão. Quem está no centro leva MAX_DIRECT_DAMAGE; na borda de DAMAGE_RADIUS, MIN_SPLASH_DAMAGE.
 * Fogo amigo (2v2, friendlyFire desligado): o time não se machuca, exceto o próprio atirador.
 */
export function calculateBlastDamages(
  impact: { x: number; y: number },
  players: readonly BlastBody[],
  shooter: { playerId: string; team: "RED" | "BLUE" | null },
  mode: GameMode,
  friendlyFire: boolean,
  damageRadius: number = DAMAGE_RADIUS,
): BlastHit[] {
  const hits: BlastHit[] = [];
  for (const p of players) {
    if (!p.alive) continue;
    const distance = Math.max(0, bodyDistance(p, impact.x, impact.y, shooter.playerId));
    if (distance > damageRadius) continue;

    const isSelf = p.playerId === shooter.playerId;
    const isTeammate = mode === "2v2" && p.team !== null && p.team === shooter.team;
    if (!isSelf && isTeammate && !friendlyFire) continue;

    const ratio = distance / damageRadius;
    const amount = Math.round(MAX_DIRECT_DAMAGE - (MAX_DIRECT_DAMAGE - MIN_SPLASH_DAMAGE) * ratio);
    hits.push({ playerId: p.playerId, amount });
  }
  return hits;
}
