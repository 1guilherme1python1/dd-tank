import {
  WORLD_HEIGHT,
  WORLD_WIDTH,
  DEFAULT_AIM_ANGLE,
  MAX_MOVE_ENERGY,
  PROJECTILE_RADIUS,
  combatBonuses,
  computeCharacterStats,
  computeTerrainSlopeDeg,
  createItemCharges,
  findSurfaceY,
  getAimAngleBounds,
  levelProgress,
  settlePlayerY,
  stepPlayerHorizontal,
  type Facing,
  simulateShot,
  type AuthUser,
  type EquippedLoadout,
  type MapId,
  type MatchPlayerState,
  type MatchState,
  type ResolvedProjectile,
} from "@ddtank/shared";

export const TARGET_RADIUS = 33;
const locations: Record<MapId, number[]> = {
  meadow: [541, 858, 1330],
  canyon: [460, 795, 1260],
  islands: [490, 980, 1420],
};

export function trainingField(mapId: MapId, mask: Uint8Array) {
  const x = 232;
  const y = settlePlayerY(mask, x, 0);
  if (y === null) throw new Error("Posição de treino sem apoio.");

  const targets = locations[mapId].map((x, index) => {
    const base = findSurfaceY(mask, x);
    if (base === null) throw new Error("Alvo sem apoio.");
    return { x, y: base - 67, base, points: (index + 1) * 100 };
  });
  return { ...position(mask, x, y, "right"), targets };
}

function position(mask: Uint8Array, x: number, y: number, facing: Facing) {
  const slopeAngle = computeTerrainSlopeDeg(mask, x, y);
  const limits = getAimAngleBounds(facing, slopeAngle);
  return { x, y, slopeAngle, facing, bounds: { min: Math.ceil(limits.min), max: Math.floor(limits.max) } };
}

export type TrainingField = ReturnType<typeof trainingField>;
export type Target = TrainingField["targets"][number];

export function walkTraining(mask: Uint8Array, field: TrainingField, direction: Facing) {
  const step = stepPlayerHorizontal(mask, field.x, field.y, direction);
  // Keep the player on the practice side of the field and away from the edge.
  const allowed = step.moved && !step.fellOut && step.x >= 80 && step.x <= field.targets[0].x - 80;
  if (!allowed && direction === field.facing) return field;
  const { x, y } = allowed ? step : field;
  return { ...position(mask, x, y, direction), targets: field.targets };
}

export function trainingState(
  field: TrainingField,
  mapId: MapId,
  user: AuthUser,
  equipped: EquippedLoadout,
  xp: number,
): MatchState {
  const stats = computeCharacterStats(equipped);
  const hp = stats.hp;
  const energy = MAX_MOVE_ENERGY + combatBonuses(stats).extraEnergy;
  const player: MatchPlayerState = {
    playerId: user.id,
    nickname: user.displayName,
    avatarId: user.avatarId,
    equipped,
    level: levelProgress(xp).level,
    team: null,
    connected: true,
    alive: true,
    color: "#ffc445",
    x: field.x,
    y: field.y,
    facing: field.facing,
    slopeAngle: field.slopeAngle,
    aimAngle: DEFAULT_AIM_ANGLE,
    minAimAngle: field.bounds.min,
    maxAimAngle: field.bounds.max,
    hp,
    maxHp: hp,
    moveEnergy: energy,
    maxMoveEnergy: energy,
    items: createItemCharges(),
    armedItems: [],
    combatItems: [],
    healedThisTurn: false,
    powerCharges: 0,
    powerArmed: false,
    frozenTurns: 0,
    invisibleTurns: 0,
    delay: 0,
  };
  return {
    mapId,
    worldWidth: WORLD_WIDTH,
    worldHeight: WORLD_HEIGHT,
    players: [player],
    craters: [],
    turnNumber: 1,
    turnOrder: [user.id],
    activePlayerId: user.id,
    turnPhase: "AIMING",
    turnEndsAt: 0,
    serverTime: 0,
    wind: 0,
    winner: null,
    stats: [],
    mvpPlayerId: null,
    turnOrderPreview: [],
    isExtraTurn: false,
    notices: [],
  };
}

// Os discos são maiores que os jogadores. Interrompe a animação no primeiro
// contato com um disco ainda de pé, sempre antes do impacto no terreno.
export function trainingShot(
  mask: Uint8Array,
  player: MatchPlayerState,
  targets: Target[],
  power: number,
  wind: number,
) {
  const result = simulateShot({ mask, shooter: player, players: [], angle: player.aimAngle, power, wind });
  let hit: Target | undefined;
  const index = result.trajectory.findIndex((point) => {
    hit = targets.find((t) => Math.hypot(t.x - point.x, t.y - point.y) <= TARGET_RADIUS + PROJECTILE_RADIUS);
    return !!hit;
  });
  const trajectory = index < 0 ? result.trajectory : result.trajectory.slice(0, index + 1);
  const end = trajectory[trajectory.length - 1];
  const projectile: ResolvedProjectile = {
    index: 0,
    launchDelayMs: 0,
    kind: "standard",
    trajectory,
    flightDurationMs: end.t * 1000,
    impact: hit ? { type: "PLAYER", x: end.x, y: end.y } : result.impact,
    crater: null,
    damages: [],
    teleportedTo: null,
    playersAfter: [player],
  };
  return { projectile, hit };
}
