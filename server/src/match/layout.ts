import {
  PLAYER_RADIUS,
  WORLD_WIDTH,
  findSurfaceY,
  isSolidPixel,
  type Facing,
  type GameMode,
  type MapId,
  type Player,
  type TeamColor,
} from "@ddtank/shared";

export interface SpawnAssignment {
  playerId: string;
  x: number;
  y: number;
  facing: Facing;
  color: string;
}

const R = PLAYER_RADIUS;
/** Distância horizontal mínima entre dois personagens nascendo (sem encavalar). */
const MIN_SEPARATION = 2 * R + 10;
const TEAM_COLOR: Record<TeamColor, string> = { RED: "#ef4444", BLUE: "#3b82f6" };
const FFA_PALETTE = ["#f97316", "#a855f7", "#22c55e", "#eab308", "#06b6d4", "#ec4899", "#84cc16", "#f43f5e"];
/** Tolerância de desnível sob o corpo, em pixels. Tenta a mais exigente primeiro. */
const SLOPE_TOLERANCES = [6, 10, 16];

interface Spot {
  x: number;
  y: number;
}

/**
 * Posições de nascimento. Cada jogador fica sobre o chão, com espaço livre acima da cabeça.
 * 2v2: RED na metade esquerda (olhando para a direita), BLUE na direita (olhando para a esquerda).
 * FFA: espalhados pelo mapa, virados para o centro.
 */
export function planSpawns(
  mask: Uint8Array,
  mode: GameMode,
  players: readonly Player[],
  mapId?: MapId,
): SpawnAssignment[] {
  if (mode === "2v2" && players.some((p) => p.team === null)) {
    throw new Error("No modo 2v2, todos os jogadores precisam de um time.");
  }

  let lastError: Error = new Error("Sem posições de spawn disponíveis.");
  for (const tolerance of SLOPE_TOLERANCES) {
    try {
      return planWithTolerance(mask, mode, players, tolerance, mapId);
    } catch (err) {
      lastError = err instanceof Error ? err : lastError;
    }
  }
  throw lastError;
}

/**
 * Faixas de x onde podem nascer jogadores nos mapas com obstáculos centrais. Fora delas (torre, monólito,
 * pilares) o ponto de apoio existe, mas não serve para nascer.
 */
const SPAWN_ZONES: Partial<Record<MapId, readonly { x0: number; x1: number }[]>> = {
  fortress: [
    { x0: 150, x1: 520 },
    { x0: 1080, x1: 1450 },
  ],
  skyruins: [
    { x0: 100, x1: 470 },
    { x0: 1130, x1: 1500 },
  ],
  volcano: [
    { x0: 0, x1: 560 },
    { x0: 1040, x1: 1600 },
  ],
};

function inSpawnZone(spot: Spot, mapId: MapId | undefined): boolean {
  const zones = mapId ? SPAWN_ZONES[mapId] : undefined;
  if (!zones) return true;
  return zones.some((z) => spot.x >= z.x0 && spot.x <= z.x1);
}

function planWithTolerance(
  mask: Uint8Array,
  mode: GameMode,
  players: readonly Player[],
  tolerance: number,
  mapId: MapId | undefined,
): SpawnAssignment[] {
  const spots = collectSpots(mask, tolerance).filter((s) => inSpawnZone(s, mapId));
  const half = WORLD_WIDTH / 2;

  if (mode === "2v2") {
    const assignments: SpawnAssignment[] = [];
    for (const team of ["RED", "BLUE"] as const) {
      const members = players.filter((p) => p.team === team);
      const pool = spots.filter((s) => (team === "RED" ? s.x < half - R : s.x > half + R));
      const picked = pickSpread(pool, members.length);
      members.forEach((member, i) => {
        assignments.push({
          playerId: member.id,
          x: picked[i].x,
          y: picked[i].y,
          facing: team === "RED" ? "right" : "left",
          color: TEAM_COLOR[team],
        });
      });
    }
    return assignments;
  }

  const picked = pickSpread(spots, players.length);
  return players.map((player, i) => ({
    playerId: player.id,
    x: picked[i].x,
    y: picked[i].y,
    facing: picked[i].x < half ? "right" : "left",
    color: FFA_PALETTE[i % FFA_PALETTE.length],
  }));
}

/** Todos os pontos de apoio válidos, em ordem crescente de x. */
function collectSpots(mask: Uint8Array, tolerance: number): Spot[] {
  const spots: Spot[] = [];
  for (let x = R + 1; x <= WORLD_WIDTH - R - 2; x++) {
    const y = groundedY(mask, x, tolerance);
    if (y !== null) spots.push({ x, y });
  }
  return spots;
}

/** Centro y de um personagem apoiado em x, ou null se o ponto não serve para nascer. */
function groundedY(mask: Uint8Array, x: number, tolerance: number): number | null {
  const surface = findSurfaceY(mask, x, 0);
  if (surface === null) return null;

  // Chão quase plano sob o corpo inteiro (sem abismo nem encosta).
  for (const dx of [-R, -Math.round(R / 2), Math.round(R / 2), R]) {
    const neighbor = findSurfaceY(mask, x + dx, 0);
    if (neighbor === null || Math.abs(neighbor - surface) > tolerance) return null;
  }

  const y = surface - R - 1;
  if (y - R < 0) return null;

  // Nenhum sólido no retângulo do corpo e da cabeça (sem encavalar em terreno).
  for (let py = y - 2 * R; py < surface; py++) {
    for (let dx = -R; dx <= R; dx++) {
      if (isSolidPixel(mask, x + dx, py)) return null;
    }
  }
  return y;
}

/**
 * Escolhe `count` pontos espalhados pela lista (quantis em x), sem ficarem próximos demais.
 * Lança erro se não houver espaço suficiente.
 */
function pickSpread(candidates: readonly Spot[], count: number): Spot[] {
  const chosen: Spot[] = [];
  if (count === 0) return chosen;
  if (candidates.length === 0) throw new Error("Sem pontos de apoio para o spawn.");

  for (let k = 0; k < count; k++) {
    const target = Math.round(((k + 1) / (count + 1)) * (candidates.length - 1));
    let picked: Spot | undefined;
    for (let d = 0; d < candidates.length && !picked; d++) {
      for (const index of [target - d, target + d]) {
        const candidate = candidates[index];
        if (candidate && chosen.every((c) => Math.abs(c.x - candidate.x) >= MIN_SEPARATION)) {
          picked = candidate;
          break;
        }
      }
    }
    if (!picked) throw new Error("Espaço insuficiente para nascer todos os jogadores.");
    chosen.push(picked);
  }
  return chosen;
}
