import {
  BLAST_RADIUS,
  EXPLOSION_SETTLE_MS,
  MAX_POWER,
  MIN_POWER,
  CRATER_DEFAULT_RADIUS,
  CRATER_MAX_RADIUS,
  CRATER_MIN_RADIUS,
  DEFAULT_AIM_ANGLE,
  DEFAULT_MAX_HP,
  MAX_AIM_ANGLE,
  MAX_MOVE_ENERGY,
  MIN_AIM_ANGLE,
  MOVE_ENERGY_COST,
  MOVE_MIN_INTERVAL_MS,
  TURN_DISCONNECT_TIMEOUT_MS,
  WIND_MAX,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  carveCrater,
  generateTerrainMask,
  settlePlayerY,
  stepPlayerHorizontal,
  calculateBlastDamages,
  clampAimAngle,
  simulateShot,
  type MatchShotFiredPayload,
  type ShotDamageEntry,
  type Crater,
  type Facing,
  type GameMode,
  type MapId,
  type MatchPlayerState,
  type MatchState,
  type MatchWinner,
  type RoomState,
  type TurnPhase,
} from "@ddtank/shared";
import type { Outcome } from "../room/RoomManager.js";
import { planSpawns, type SpawnAssignment } from "./layout.js";

const fail = (error: string) => ({ ok: false as const, error });

/** Relógio e timers injetáveis: os testes usam um relógio falso, sem dormir de verdade. */
export interface MatchClock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface MatchOptions {
  clock?: MatchClock;
  /** Gerador de números em [0, 1). Controla vento e ordem do FFA. */
  random?: () => number;
}

/** Eventos que a partida publica. Quem assina decide como enviar pela rede. */
export type MatchEvent =
  | { type: "state" }
  | { type: "turnChanged" }
  | { type: "playerUpdated"; player: MatchPlayerState }
  | { type: "crater"; crater: Crater; players: MatchPlayerState[] }
  | { type: "ended"; winner: MatchWinner; players: MatchPlayerState[] }
  | { type: "shotFired"; payload: MatchShotFiredPayload };

export type MatchListener = (event: MatchEvent) => void;

const systemClock: MatchClock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

/**
 * Vencedor pelas posições vivas. null = partida continua.
 * 0 vivos: empate. 2v2: um único time vivo. FFA: um único jogador vivo.
 */
export function resolveWinner(players: readonly MatchPlayerState[], mode: GameMode): MatchWinner | null {
  const alive = players.filter((p) => p.alive);
  if (alive.length === 0) return { type: "DRAW" };

  if (mode === "2v2") {
    const teams = new Set(alive.map((p) => p.team));
    if (teams.size > 1) return null;
    const [team] = teams;
    return team ? { type: "TEAM", team } : null;
  }

  if (alive.length > 1) return null;
  const [winner] = alive;
  return { type: "PLAYER", playerId: winner.playerId, nickname: winner.nickname };
}

interface ActiveMatch {
  mapId: MapId;
  mode: GameMode;
  /** Máscara do terreno no servidor (fonte de verdade). Nunca sai do servidor. */
  mask: Uint8Array;
  craters: Crater[];
  players: MatchPlayerState[];
  turnSeconds: number;
  windEnabled: boolean;
  turnNumber: number;
  turnOrder: string[];
  /** Índice do turno atual em turnOrder. -1 antes do primeiro turno. */
  turnIndex: number;
  activePlayerId: string | null;
  turnPhase: TurnPhase;
  turnEndsAt: number;
  wind: number;
  winner: MatchWinner | null;
  turnTimer: unknown | null;
  /** Timer que encerra a fase RESOLVING (voo + explosão) e passa a vez. */
  resolveTimer: unknown | null;
  lastMoveAt: Map<string, number>;
  friendlyFire: boolean;
}

/**
 * Partida em andamento: terreno, craters, personagens e turnos.
 * Não conhece Socket.IO: publica MatchEvent e quem assina envia pela rede.
 */
export class MatchManager {
  private active: ActiveMatch | null = null;
  private readonly clock: MatchClock;
  private readonly random: () => number;
  private readonly listeners = new Set<MatchListener>();

  constructor(options: MatchOptions = {}) {
    this.clock = options.clock ?? systemClock;
    this.random = options.random ?? Math.random;
  }

  onEvent(listener: MatchListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: MatchEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  isActive(): boolean {
    return this.active !== null;
  }

  /** Cópia do estado público (sem a máscara). null se não há partida. */
  getState(): MatchState | null {
    const a = this.active;
    if (!a) return null;
    return {
      mapId: a.mapId,
      worldWidth: WORLD_WIDTH,
      worldHeight: WORLD_HEIGHT,
      craters: a.craters.map((c) => ({ ...c })),
      players: this.copyPlayers(),
      turnNumber: a.turnNumber,
      turnOrder: [...a.turnOrder],
      activePlayerId: a.activePlayerId,
      turnPhase: a.turnPhase,
      turnEndsAt: a.turnEndsAt,
      serverTime: this.clock.now(),
      wind: a.wind,
      winner: a.winner ? { ...a.winner } : null,
    };
  }

  /** Cria a partida a partir do estado da sala (já em PLAYING) e começa o turno 1. */
  start(room: RoomState): Outcome {
    const plan = this.plan(room);
    if (!plan.ok) return plan;
    const { mask, spawns } = plan;

    const spawnById = new Map(spawns.map((s) => [s.playerId, s]));
    const players: MatchPlayerState[] = room.players.map((p) => {
      const spawn = spawnById.get(p.id);
      if (!spawn) throw new Error(`Spawn não definido para ${p.nickname}.`);
      return {
        playerId: p.id,
        nickname: p.nickname,
        team: p.team,
        connected: p.connected,
        x: spawn.x,
        y: spawn.y,
        facing: spawn.facing,
        aimAngle: DEFAULT_AIM_ANGLE,
        hp: DEFAULT_MAX_HP,
        maxHp: DEFAULT_MAX_HP,
        alive: true,
        color: spawn.color,
        moveEnergy: MAX_MOVE_ENERGY,
        maxMoveEnergy: MAX_MOVE_ENERGY,
      };
    });

    this.active = {
      mapId: room.config.mapId,
      mode: room.config.mode,
      mask,
      craters: [],
      players,
      turnSeconds: room.config.turnTimeSeconds,
      windEnabled: room.config.windEnabled,
      turnNumber: 0,
      turnOrder: this.buildTurnOrder(room.config.mode, players),
      turnIndex: -1,
      activePlayerId: null,
      turnPhase: "AIMING",
      turnEndsAt: 0,
      wind: 0,
      winner: null,
      turnTimer: null,
      resolveTimer: null,
      lastMoveAt: new Map(),
      friendlyFire: room.config.friendlyFire,
    };
    this.advanceTurn(false);
    return { ok: true };
  }

  /**
   * Mantém a partida em sincronia com a sala: conexão, time e saídas.
   * Se a sala voltou ao LOBBY, a partida é descartada (timers inclusos).
   * Publica playerUpdated para mudanças leves e state quando alguém sai da partida.
   */
  sync(room: RoomState): void {
    const a = this.active;
    if (!a) return;
    if (room.phase === "LOBBY") {
      this.reset();
      return;
    }

    const byId = new Map(room.players.map((p) => [p.id, p]));

    // 1) Conexão e time de quem continua na partida.
    const changed: MatchPlayerState[] = [];
    for (const p of a.players) {
      const current = byId.get(p.playerId);
      if (!current) continue;
      if (p.connected !== current.connected || p.team !== current.team) {
        p.connected = current.connected;
        p.team = current.team;
        changed.push(p);
      }
    }
    const activeConnectionChanged = changed.some((p) => p.playerId === a.activePlayerId);
    for (const p of changed) this.emit({ type: "playerUpdated", player: { ...p } });
    if (activeConnectionChanged) this.scheduleTurnTimer();

    // 2) Quem saiu (kick ou leave) sai da partida e da ordem de turnos.
    const removedIds = a.players.filter((p) => !byId.has(p.playerId)).map((p) => p.playerId);
    if (removedIds.length > 0) {
      a.players = a.players.filter((p) => byId.has(p.playerId));
      let activeRemoved = false;
      for (const id of removedIds) {
        const pos = a.turnOrder.indexOf(id);
        if (pos < 0) continue;
        a.turnOrder.splice(pos, 1);
        if (id === a.activePlayerId) {
          activeRemoved = true;
          a.turnIndex = pos - 1;
        } else if (pos <= a.turnIndex) {
          a.turnIndex -= 1;
        }
      }
      // Se quem saiu estava mirando, passa a vez. Se estava no meio de um tiro, o timer de resolução cuida disso.
      const advances = activeRemoved && a.turnPhase === "AIMING";
      if (advances) this.advanceTurn(false);
      this.emit({ type: "state" });
      if (advances && !a.winner) this.emit({ type: "turnChanged" });
    }

    this.checkWinner();
  }

  /** Limpa a partida atual e cancela o timer de turno. */
  reset(): void {
    this.clearTurnTimer();
    this.clearResolveTimer();
    this.active = null;
  }

  /**
   * Cava uma cratera no terreno do servidor, assenta os personagens e resolve mortes.
   * Não verifica permissões: a guarda de admin e de fase fica na sala (RoomManager.requireAdminPlaying).
   */
  carve(input: unknown): Outcome {
    const a = this.active;
    if (!a) return fail("Nenhuma partida em andamento.");

    const { x, y, radius } = (input ?? {}) as { x?: unknown; y?: unknown; radius?: unknown };
    if (!isFiniteNumber(x) || !isFiniteNumber(y)) return fail("Coordenadas inválidas.");
    if (x < 0 || x > WORLD_WIDTH || y < 0 || y > WORLD_HEIGHT) return fail("Coordenadas fora do mapa.");

    const craterRadius = radius === undefined ? CRATER_DEFAULT_RADIUS : radius;
    if (!isFiniteNumber(craterRadius) || craterRadius < CRATER_MIN_RADIUS || craterRadius > CRATER_MAX_RADIUS) {
      return fail(`O raio deve estar entre ${CRATER_MIN_RADIUS} e ${CRATER_MAX_RADIUS}.`);
    }

    const crater: Crater = { x, y, radius: craterRadius };
    carveCrater(a.mask, crater);
    a.craters.push(crater);

    for (const player of a.players) {
      if (!player.alive) continue;
      const settledY = settlePlayerY(a.mask, player.x, player.y);
      if (settledY === null) {
        // Caiu até o abismo.
        player.alive = false;
        player.hp = 0;
      } else {
        player.y = settledY;
      }
    }

    this.emit({ type: "crater", crater: { ...crater }, players: this.copyPlayers() });
    this.afterDeaths();
    return { ok: true };
  }

  /**
   * Dispara o tiro do jogador da vez: simula, aplica cratera e dano, assenta quem ficou sem chão
   * e agenda o fim da fase RESOLVING. Publica `shotFired` com o resultado completo.
   */
  fire(playerId: unknown, payload: unknown): Outcome {
    const blocked = this.requireTurn(playerId);
    if (blocked) return fail(blocked);
    const a = this.active!;

    const data = (payload ?? {}) as { power?: unknown; angle?: unknown };
    if (!isFiniteNumber(data.power)) return fail("Força inválida.");
    const power = Math.min(MAX_POWER, Math.max(MIN_POWER, data.power));

    const shooter = this.playerById(a.activePlayerId)!;
    if (!shooter.alive) return fail("Seu personagem não está mais na arena.");
    if (isFiniteNumber(data.angle)) shooter.aimAngle = clampAimAngle(data.angle);

    // Entra em RESOLVING: nenhuma ação de turno é aceita até o timer de resolução.
    a.turnPhase = "RESOLVING";
    this.clearTurnTimer();

    const sim = simulateShot({
      mask: a.mask,
      shooter: { playerId: shooter.playerId, x: shooter.x, y: shooter.y, facing: shooter.facing },
      players: a.players.map((p) => ({ playerId: p.playerId, x: p.x, y: p.y, alive: p.alive })),
      angle: shooter.aimAngle,
      power,
      wind: a.wind,
    });

    const entries = new Map<string, ShotDamageEntry>();
    const entryFor = (id: string): ShotDamageEntry => {
      let entry = entries.get(id);
      if (!entry) {
        entry = { playerId: id, amount: 0, newHp: this.playerById(id)?.hp ?? 0, killed: false, fellOut: false };
        entries.set(id, entry);
      }
      return entry;
    };

    let crater: Crater | null = null;
    if (sim.impact.type !== "OUT_OF_BOUNDS") {
      crater = { x: sim.impact.x, y: sim.impact.y, radius: BLAST_RADIUS };
      carveCrater(a.mask, crater);
      a.craters.push(crater);

      const hits = calculateBlastDamages(
        sim.impact,
        a.players,
        { playerId: shooter.playerId, team: shooter.team },
        a.mode,
        a.friendlyFire,
      );
      for (const hit of hits) {
        const target = this.playerById(hit.playerId);
        if (!target) continue;
        target.hp = Math.max(0, target.hp - hit.amount);
        if (target.hp === 0) target.alive = false;
        entryFor(hit.playerId).amount += hit.amount;
      }
    }

    // Quem ficou sem chão (cratera ou ponta de terreno) cai no abismo.
    for (const p of a.players) {
      if (!p.alive) continue;
      const settledY = settlePlayerY(a.mask, p.x, p.y);
      if (settledY === null) {
        p.alive = false;
        p.hp = 0;
        entryFor(p.playerId).fellOut = true;
      } else {
        p.y = settledY;
      }
    }

    for (const entry of entries.values()) {
      const target = this.playerById(entry.playerId);
      if (!target) continue;
      entry.newHp = target.hp;
      entry.killed = !target.alive;
    }

    this.emit({
      type: "shotFired",
      payload: {
        shooterId: shooter.playerId,
        facing: shooter.facing,
        angle: shooter.aimAngle,
        power,
        wind: a.wind,
        trajectory: sim.trajectory,
        flightDurationMs: Math.round(sim.flightSeconds * 1000),
        impact: sim.impact,
        crater: crater ? { ...crater } : null,
        damages: [...entries.values()],
        playersAfter: this.copyPlayers(),
      },
    });

    this.clearResolveTimer();
    a.resolveTimer = this.clock.setTimeout(() => {
      if (this.active !== a) return;
      a.resolveTimer = null;
      this.resolveShot();
    }, Math.round(sim.flightSeconds * 1000) + EXPLOSION_SETTLE_MS);
    return { ok: true };
  }

  /** Fim da fase RESOLVING: vitória ou próximo turno. */
  private resolveShot(): void {
    if (this.checkWinner()) return;
    this.advanceTurn(true);
  }

  private clearResolveTimer(): void {
    const a = this.active;
    if (a && a.resolveTimer !== null) {
      this.clock.clearTimeout(a.resolveTimer);
      a.resolveTimer = null;
    }
  }

  /** Um passo do jogador da vez. Só gasta energia se andou. */
  move(playerId: unknown, direction: unknown): Outcome {
    const blocked = this.requireTurn(playerId);
    if (blocked) return fail(blocked);
    const a = this.active!;
    if (direction !== "left" && direction !== "right") return fail("Direção inválida.");

    const player = this.playerById(a.activePlayerId)!;
    if (!player.alive) return fail("Seu personagem não está mais na arena.");

    const now = this.clock.now();
    const last = a.lastMoveAt.get(player.playerId);
    if (last !== undefined && now - last < MOVE_MIN_INTERVAL_MS) return fail("Movimento rápido demais.");
    if (player.moveEnergy < MOVE_ENERGY_COST) return fail("Sem energia de movimento neste turno.");
    a.lastMoveAt.set(player.playerId, now);

    const facing: Facing = direction;
    player.facing = facing;
    const step = stepPlayerHorizontal(a.mask, player.x, player.y, facing);
    if (step.moved) {
      player.x = step.x;
      player.y = step.y;
      player.moveEnergy -= MOVE_ENERGY_COST;
    }
    if (step.fellOut) {
      player.alive = false;
      player.hp = 0;
    }

    this.emit({ type: "playerUpdated", player: { ...player } });
    this.afterDeaths();
    return { ok: true };
  }

  /** Ajusta a mira do jogador da vez (clamp entre MIN_AIM_ANGLE e MAX_AIM_ANGLE). */
  aim(playerId: unknown, angle: unknown): Outcome {
    const blocked = this.requireTurn(playerId);
    if (blocked) return fail(blocked);
    if (!isFiniteNumber(angle)) return fail("Ângulo inválido.");

    const player = this.playerById(this.active!.activePlayerId)!;
    player.aimAngle = Math.min(MAX_AIM_ANGLE, Math.max(MIN_AIM_ANGLE, angle));
    this.emit({ type: "playerUpdated", player: { ...player } });
    return { ok: true };
  }

  /** Passa a vez do jogador atual. */
  passTurn(playerId: unknown): Outcome {
    const blocked = this.requireTurn(playerId);
    if (blocked) return fail(blocked);
    this.advanceTurn(true);
    return { ok: true };
  }

  // -------------------------------------------------------------------------
  // Turnos
  // -------------------------------------------------------------------------

  /** Passa para o próximo jogador vivo da ordem. Sorteia o vento e recarrega a energia dele. */
  private advanceTurn(publish: boolean): void {
    const a = this.active;
    if (!a || a.winner) return;

    const n = a.turnOrder.length;
    let next = -1;
    for (let step = 1; step <= n; step++) {
      const index = (a.turnIndex + step + n) % n;
      if (this.playerById(a.turnOrder[index])?.alive) {
        next = index;
        break;
      }
    }
    if (next < 0) {
      this.checkWinner();
      return;
    }

    a.turnIndex = next;
    a.activePlayerId = a.turnOrder[next];
    a.turnNumber += 1;
    a.turnPhase = "AIMING";
    a.turnEndsAt = this.clock.now() + a.turnSeconds * 1000;
    a.wind = a.windEnabled ? Math.floor(this.random() * (2 * WIND_MAX + 1)) - WIND_MAX : 0;
    this.playerById(a.activePlayerId)!.moveEnergy = MAX_MOVE_ENERGY;
    this.scheduleTurnTimer();
    if (publish) this.emit({ type: "turnChanged" });
  }

  /**
   * Timer do turno. Com o jogador da vez desconectado, o limite cai para 5 s.
   * Se ele voltar, o timer é recalculado com o tempo restante.
   */
  private scheduleTurnTimer(): void {
    const a = this.active;
    if (!a) return;
    this.clearTurnTimer();
    if (a.winner || a.turnPhase !== "AIMING") return;

    const remaining = Math.max(0, a.turnEndsAt - this.clock.now());
    const current = a.activePlayerId ? this.playerById(a.activePlayerId) : undefined;
    const delay = current && !current.connected ? Math.min(remaining, TURN_DISCONNECT_TIMEOUT_MS) : remaining;
    a.turnTimer = this.clock.setTimeout(() => {
      if (this.active !== a) return;
      a.turnTimer = null;
      this.advanceTurn(true);
    }, delay);
  }

  private clearTurnTimer(): void {
    const a = this.active;
    if (a && a.turnTimer !== null) {
      this.clock.clearTimeout(a.turnTimer);
      a.turnTimer = null;
    }
  }

  /** Ordem: 2v2 intercala RED e BLUE; FFA embaralha (Fisher-Yates com o gerador injetado). */
  private buildTurnOrder(mode: GameMode, players: MatchPlayerState[]): string[] {
    if (mode === "2v2") {
      const red = players.filter((p) => p.team === "RED").map((p) => p.playerId);
      const blue = players.filter((p) => p.team === "BLUE").map((p) => p.playerId);
      const order: string[] = [];
      for (let i = 0; i < Math.max(red.length, blue.length); i++) {
        if (red[i] !== undefined) order.push(red[i]);
        if (blue[i] !== undefined) order.push(blue[i]);
      }
      return order;
    }

    const ids = players.map((p) => p.playerId);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return ids;
  }

  /** Verifica a vitória; se acabou, publica `ended` e cancela o timer. */
  private checkWinner(): boolean {
    const a = this.active;
    if (!a) return false;
    if (a.winner) return true;

    const winner = resolveWinner(a.players, a.mode);
    if (!winner) return false;
    a.winner = winner;
    a.turnPhase = "ENDED";
    this.clearTurnTimer();
    this.emit({ type: "ended", winner, players: this.copyPlayers() });
    return true;
  }

  /** Depois de mortes: fim de partida, ou troca de turno se quem jogava morreu. */
  private afterDeaths(): void {
    if (this.checkWinner()) return;
    const a = this.active;
    // Durante RESOLVING quem decide a vez é o timer de resolução.
    if (!a || a.turnPhase !== "AIMING") return;
    const current = this.playerById(a.activePlayerId);
    if (!current || !current.alive) this.advanceTurn(true);
  }

  /** Motivo para recusar uma ação de turno, ou null se pode agir. */
  private requireTurn(playerId: unknown): string | null {
    const a = this.active;
    if (!a) return "Nenhuma partida em andamento.";
    if (a.winner) return "A partida já terminou.";
    if (a.turnPhase !== "AIMING") return "Aguarde o fim da ação atual.";
    if (typeof playerId !== "string" || playerId !== a.activePlayerId) return "Não é a sua vez.";
    return null;
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private playerById(id: string | null): MatchPlayerState | undefined {
    if (id === null || !this.active) return undefined;
    return this.active.players.find((p) => p.playerId === id);
  }

  private copyPlayers(): MatchPlayerState[] {
    return this.active ? this.active.players.map((p) => ({ ...p })) : [];
  }

  private plan(room: RoomState): Outcome<{ mask: Uint8Array; spawns: SpawnAssignment[] }> {
    try {
      const mask = generateTerrainMask(room.config.mapId);
      const spawns = planSpawns(mask, room.config.mode, room.players);
      return { ok: true, mask, spawns };
    } catch (err) {
      return fail(err instanceof Error ? err.message : "Não foi possível montar a partida.");
    }
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
