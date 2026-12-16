import {
  BLAST_RADIUS,
  DAMAGE_RADIUS,
  POWER_CRATER_MULTIPLIER,
  POWER_DAMAGE_MULTIPLIER,
  POWER_MAX_CHARGES,
  POWER_SPLASH_MULTIPLIER,
  CRATER_DEFAULT_RADIUS,
  CRATER_MAX_RADIUS,
  CRATER_MIN_RADIUS,
  DEFAULT_AIM_ANGLE,
  combatBonuses,
  MONSTERS,
  pveDamage,
  pveComboMultiplier,
  levelProgress,
  computeCharacterStats,
  CRITICAL_BONUS,
  EXPLOSION_SETTLE_MS,
  HEAL_AMOUNT,
  ICE_FREEZE_RADIUS,
  ICE_FROZEN_TURNS,
  INVISIBLE_TURNS,
  MAX_MOVE_ENERGY,
  MAX_POWER,
  MIN_POWER,
  MOVE_ENERGY_COST,
  MOVE_MIN_INTERVAL_MS,
  MULTI_SHOT_DELAY_MS,
  TURN_DISCONNECT_TIMEOUT_MS,
  DELAY_COSTS,
  ITEM_DELAY_COSTS,
  ITEM_ENERGY_COSTS,
  TRIDENT_ANGLES,
  combatDamageMultiplier,
  combatShotCount,
  isCombatItem,
  type CombatItemId,
  MAP_WIND_LIMITS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  calculateBlastDamages,
  carveCrater,
  computeTerrainSlopeDeg,
  createItemCharges,
  findTeleportSpot,
  generateTerrainMask,
  clampAimToBounds,
  getAimAngleBounds,
  isItemId,
  isModifierItem,
  scaleDamage,
  settlePlayerY,
  simulateShot,
  stepPlayerHorizontal,
  toggleArmedItem,
  type Crater,
  type Facing,
  type GameMode,
  type ItemId,
  type MapId,
  type ModifierItemId,
  type MatchPlayerState,
  type MatchPlayerStats,
  type MatchShotFiredPayload,
  type MatchState,
  type MatchWinner,
  type PlayerHealedPayload,
  type ProjectileKind,
  type ResolvedProjectile,
  type RoomState,
  type ShotDamageEntry,
  type TeamColor,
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
  | { type: "playerHealed"; payload: PlayerHealedPayload }
  | { type: "crater"; crater: Crater; players: MatchPlayerState[] }
  | {
      type: "ended";
      winner: MatchWinner;
      players: MatchPlayerState[];
      stats: MatchPlayerStats[];
      mvpPlayerId: string | null;
    }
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

/**
 * MVP: maior dano causado; empate vai para quem fez mais abates e, depois, para quem sobreviveu.
 * Retorna null só se não há ninguém no placar.
 */
export function pickMvp(stats: readonly MatchPlayerStats[]): string | null {
  let best: MatchPlayerStats | null = null;
  for (const s of stats) {
    if (
      best === null ||
      s.damageDealt > best.damageDealt ||
      (s.damageDealt === best.damageDealt &&
        (s.kills > best.kills || (s.kills === best.kills && s.survived && !best.survived)))
    ) {
      best = s;
    }
  }
  return best?.playerId ?? null;
}

/** Contadores internos de um jogador; o estado público sai daqui com `survived` calculado. */
interface RawStats {
  playerId: string;
  nickname: string;
  team: TeamColor | null;
  damageDealt: number;
  kills: number;
  shotsFired: number;
  shotsHit: number;
  itemsUsed: number;
}

interface ActiveMatch {
  solo: boolean;
  mapId: MapId;
  mode: GameMode;
  /** Máscara do terreno no servidor (fonte de verdade). Nunca sai do servidor. */
  mask: Uint8Array;
  craters: Crater[];
  players: MatchPlayerState[];
  stats: Map<string, RawStats>;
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
  /** Custos do turno em andamento, somados ao delay de quem agiu ao encerrar o turno. */
  actionDelay: number;
  itemDelay: number;
  moveSpent: number;
  /** Verdadeiro se o jogador da vez também jogou no turno anterior. */
  isExtraTurn: boolean;
  /** Avisos do lance atual (ver MatchState.notices). */
  notices: string[];
}

/** Resultado de um projétil: o registro público e se acertou algum inimigo. */
interface ProjectileResult {
  projectile: ResolvedProjectile;
  hitEnemy: boolean;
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
    const stats = this.statsList();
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
      stats,
      mvpPlayerId: pickMvp(stats),
      turnOrderPreview: this.previewOrder(a),
      isExtraTurn: a.isExtraTurn,
      notices: [...a.notices],
    };
  }

  /** Cria a partida a partir do estado da sala (já em PLAYING) e começa o turno 1. */
  start(room: RoomState): Outcome {
    const plan = this.plan(room);
    if (!plan.ok) return plan;
    const { mask, spawns } = plan;

    const spawnById = new Map(spawns.map((s) => [s.playerId, s]));
    const players: MatchPlayerState[] = room.players.map((p) => {
      const stats = computeCharacterStats(p.equipped ?? {});
      const hp = p.monster ? MONSTERS[p.monster].hp : stats.hp;
      const energy = MAX_MOVE_ENERGY + combatBonuses(stats).extraEnergy;
      const spawn = spawnById.get(p.id);
      if (!spawn) throw new Error(`Spawn não definido para ${p.nickname}.`);
      const slopeAngle = computeTerrainSlopeDeg(mask, spawn.x, spawn.y);
      const bounds = getAimAngleBounds(spawn.facing, slopeAngle);
      return {
        playerId: p.id,
        ...(p.monster ? { monster: p.monster } : {}),
        nickname: p.nickname,
        level: levelProgress(p.experience).level,
        avatarId: p.avatarId,
        equipped: p.equipped ? { ...p.equipped } : {},
        team: p.team,
        connected: p.connected,
        x: spawn.x,
        y: spawn.y,
        facing: spawn.facing,
        aimAngle: clampAimToBounds(DEFAULT_AIM_ANGLE, bounds),
        slopeAngle,
        hp,
        maxHp: hp,
        alive: true,
        color: spawn.color,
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
        minAimAngle: bounds.min,
        maxAimAngle: bounds.max,
      };
    });

    const stats = new Map<string, RawStats>(
      room.players.map((p) => [
        p.id,
        {
          playerId: p.id,
          nickname: p.nickname,
          team: p.team,
          damageDealt: 0,
          kills: 0,
          shotsFired: 0,
          shotsHit: 0,
          itemsUsed: 0,
        },
      ]),
    );

    this.active = {
      solo: players.some((p) => p.monster),
      mapId: room.config.mapId,
      mode: room.config.mode,
      mask,
      craters: [],
      players,
      stats,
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
      actionDelay: 0,
      itemDelay: 0,
      moveSpent: 0,
      isExtraTurn: false,
      notices: [],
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
        if (!p.connected) delete p.charging;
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

  /** Limpa a partida atual e cancela os timers de turno e de resolução. */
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
        this.refreshTerrain(player, a.mask);
      }
    }

    this.emit({ type: "crater", crater: { ...crater }, players: this.copyPlayers() });
    this.afterDeaths();
    return { ok: true };
  }

  /**
   * Dispara o tiro do jogador da vez. Consome os modificadores armados e resolve 1 ou 2 projéteis
   * (ou o avião de teleporte). Depois publica `shotFired` e agenda o fim da fase RESOLVING.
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
    if (isFiniteNumber(data.angle)) {
      shooter.aimAngle = clampAimToBounds(data.angle, getAimAngleBounds(shooter.facing, shooter.slopeAngle));
    }

    // Entra em RESOLVING: nenhuma ação de turno é aceita até o timer de resolução.
    delete shooter.charging;
    a.turnPhase = "RESOLVING";
    a.notices = [];
    this.clearTurnTimer();

    // Avião e Gelo armados gastam 1 carga neste tiro. Habilidades de combate ativadas no turno valem aqui.
    const armedNow = [...shooter.armedItems];
    for (const id of armedNow) shooter.items[id] = Math.max(0, shooter.items[id] - 1);
    const combat: CombatItemId[] = [...shooter.combatItems];
    const usedItems = [...armedNow, ...combat];
    shooter.armedItems = [];
    const stat = a.stats.get(shooter.playerId)!;
    stat.itemsUsed += usedItems.length;

    const teleport = armedNow.includes("teleport");
    const isIceShot = !teleport && armedNow.includes("ice");
    const kind: ProjectileKind = teleport
      ? "teleport"
      : isIceShot
        ? "ice"
        : combat.length > 0
          ? "boosted"
          : "standard";

    // Power (medalhão): só um tiro que não seja o avião o consome. Ataque normal soma 1 carga.
    // O Gelo não gasta nem soma Power.
    const isPowerShot = !teleport && !isIceShot && shooter.powerArmed;
    if (isPowerShot) {
      shooter.powerArmed = false;
      shooter.powerCharges = 0;
    } else if (!teleport && !isIceShot) {
      shooter.powerCharges = Math.min(POWER_MAX_CHARGES, shooter.powerCharges + 1);
    }
    // Habilidades de combate (Power, tiros múltiplos, compensação) se combinam com o medalhão por multiplicação.
    const combo = a.solo ? pveComboMultiplier(combat) : combatDamageMultiplier(combat);
    const multiplier = combo * (isPowerShot ? POWER_DAMAGE_MULTIPLIER : 1);
    // Um único sorteio por ação, compartilhado por todos os projéteis.
    const stats = computeCharacterStats(shooter.equipped ?? {});
    const bonus = combatBonuses(stats);
    const monster = shooter.monster && MONSTERS[shooter.monster];
    const chance = monster ? monster.criticalPercent : bonus.criticalPercent;
    const critical = !teleport && !isIceShot && chance > 0 && this.random() * 100 < chance;
    const offense = (a.solo ? 1 : 1 + bonus.attackPercent / 100) * (critical ? 1 + CRITICAL_BONUS : 1);
    // Delay do turno: o tiro base e o Power do medalhão. Os itens já cobraram o delay ao ativar.
    a.actionDelay = DELAY_COSTS.baseShot + (isPowerShot ? DELAY_COSTS.powerShot : 0);
    for (const id of armedNow) a.itemDelay += ITEM_DELAY_COSTS[id];

    // Quantidade de tiros em sequência e, com o Tridente, 3 projéteis em leque por tiro.
    const shots = combatShotCount(combat);
    const fan: readonly number[] = combat.includes("trident_x3") ? TRIDENT_ANGLES : [0];

    if (!teleport) stat.shotsFired += 1;
    const projectiles: ResolvedProjectile[] = [];
    let hitEnemy = false;
    for (let shot = 0; shot < shots && shooter.alive; shot++) {
      for (const angleOffset of fan) {
        if (!shooter.alive) break;
        const result = this.resolveProjectile(a, shooter, {
          index: projectiles.length,
          launchDelayMs: shot * MULTI_SHOT_DELAY_MS,
          kind,
          power,
          multiplier,
          offense,
          attack: monster ? monster.attack : stats.attack,
          isPowerShot,
          angleOffset,
        });
        projectiles.push(result.projectile);
        hitEnemy ||= result.hitEnemy;
      }
    }
    if (!teleport && hitEnemy) stat.shotsHit += 1;

    if (critical && hitEnemy) a.notices.push(`Acerto crítico de ${shooter.nickname}!`);
    const totalDurationMs = Math.max(...projectiles.map((p) => p.launchDelayMs + p.flightDurationMs));
    this.emit({
      type: "shotFired",
      payload: {
        shooterId: shooter.playerId,
        isPowerShot,
        isIceShot,
        facing: shooter.facing,
        angle: shooter.aimAngle,
        power,
        wind: a.wind,
        usedItems,
        projectiles,
        totalDurationMs,
        playersFinal: this.copyPlayers(),
      },
    });

    this.clearResolveTimer();
    a.resolveTimer = this.clock.setTimeout(() => {
      if (this.active !== a) return;
      a.resolveTimer = null;
      this.resolveShot();
    }, totalDurationMs + EXPLOSION_SETTLE_MS);
    return { ok: true };
  }

  /**
   * Resolve um projétil: simula sobre o terreno e o estado atuais, aplica cratera e dano
   * (ou só teleporta), assenta quem ficou sem chão e atualiza as estatísticas do atirador.
   */
  private resolveProjectile(
    a: ActiveMatch,
    shooter: MatchPlayerState,
    options: {
      index: number;
      launchDelayMs: number;
      kind: ProjectileKind;
      power: number;
      multiplier: number;
      offense: number;
      attack: number;
      isPowerShot: boolean;
      /** Desvio em graus em relação à mira (Tridente). 0 para o tiro normal. */
      angleOffset: number;
    },
  ): ProjectileResult {
    const { index, launchDelayMs, kind, power, multiplier, isPowerShot, angleOffset } = options;
    const sim = simulateShot({
      mask: a.mask,
      shooter: { playerId: shooter.playerId, x: shooter.x, y: shooter.y, facing: shooter.facing },
      players: a.players,
      angle: shooter.aimAngle + angleOffset,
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
    let teleportedTo: { x: number; y: number } | null = null;
    let frozeEnemy = false;

    if (kind === "teleport") {
      // Avião: sem dano e sem cratera. Pousa no ponto de impacto, se houver espaço livre.
      if (sim.impact.type !== "OUT_OF_BOUNDS") {
        const spot = findTeleportSpot(a.mask, sim.impact);
        if (spot) {
          shooter.x = spot.x;
          shooter.y = spot.y;
          teleportedTo = spot;
        }
      }
    } else if (kind === "ice") {
      // Gelo: sem dano e sem cratera. Congela os inimigos vivos perto do impacto por 1 turno.
      if (sim.impact.type !== "OUT_OF_BOUNDS") {
        for (const p of a.players) {
          if (!p.alive || !this.isEnemy(shooter, p, a.mode)) continue;
          if (Math.hypot(p.x - sim.impact.x, p.y - sim.impact.y) > ICE_FREEZE_RADIUS) continue;
          p.frozenTurns = ICE_FROZEN_TURNS;
          frozeEnemy = true;
        }
      }
    } else if (sim.impact.type !== "OUT_OF_BOUNDS") {
      const craterRadius = isPowerShot ? BLAST_RADIUS * POWER_CRATER_MULTIPLIER : BLAST_RADIUS;
      const splashRadius = isPowerShot ? DAMAGE_RADIUS * POWER_SPLASH_MULTIPLIER : DAMAGE_RADIUS;
      crater = { x: sim.impact.x, y: sim.impact.y, radius: craterRadius };
      carveCrater(a.mask, crater);
      a.craters.push(crater);

      const hits = calculateBlastDamages(
        sim.impact,
        a.players,
        { playerId: shooter.playerId, team: shooter.team },
        a.mode,
        a.friendlyFire,
        splashRadius,
      );
      for (const hit of hits) {
        const target = this.playerById(hit.playerId);
        if (!target) continue;
        const enemy = this.isEnemy(shooter, target, a.mode);
        let amount: number;
        if (a.solo) {
          const defense = target.monster
            ? MONSTERS[target.monster].defense
            : computeCharacterStats(target.equipped ?? {}).defense;
          const damage = pveDamage(options.attack, defense, hit.amount, multiplier * (enemy ? options.offense : 1));
          amount = Math.min(target.hp, damage);
        } else {
          const defense = combatBonuses(computeCharacterStats(target.equipped ?? {})).defensePercent;
          const factor = enemy ? options.offense * (1 - defense / 100) : 1;
          amount = scaleDamage(hit.amount, multiplier * factor);
        }
        target.hp = Math.max(0, target.hp - amount);
        if (target.hp === 0) target.alive = false;
        if (amount > 0) {
          // Qualquer dano quebra o gelo na hora; dano de inimigo também revela um invisível.
          if (target.frozenTurns > 0) {
            target.frozenTurns = 0;
            a.notices.push(`O gelo de ${target.nickname} quebrou!`);
          }
          if (this.isEnemy(shooter, target, a.mode)) target.invisibleTurns = 0;
        }
        entryFor(hit.playerId).amount += amount;
      }
    }

    // Quem ficou sem chão (cratera, ponta de terreno ou teleporte) cai no abismo.
    for (const p of a.players) {
      if (!p.alive) continue;
      const settledY = settlePlayerY(a.mask, p.x, p.y);
      if (settledY === null) {
        p.alive = false;
        p.hp = 0;
        entryFor(p.playerId).fellOut = true;
      } else {
        p.y = settledY;
        this.refreshTerrain(p, a.mask);
      }
    }

    for (const entry of entries.values()) {
      const target = this.playerById(entry.playerId);
      if (!target) continue;
      entry.newHp = target.hp;
      entry.killed = !target.alive;
    }

    // Estatísticas: só inimigos contam; auto-dano e dano em aliado ficam de fora.
    let hitEnemy = frozeEnemy;
    for (const entry of entries.values()) {
      const target = this.playerById(entry.playerId);
      if (!target || !this.isEnemy(shooter, target, a.mode)) continue;
      const stat = a.stats.get(shooter.playerId)!;
      stat.damageDealt += entry.amount;
      if (entry.killed) stat.kills += 1;
      if (entry.amount > 0 || entry.killed) hitEnemy = true;
    }

    return {
      projectile: {
        index,
        launchDelayMs,
        kind,
        trajectory: sim.trajectory,
        flightDurationMs: Math.round(sim.flightSeconds * 1000),
        impact: sim.impact,
        crater,
        damages: [...entries.values()],
        teleportedTo,
        playersAfter: this.copyPlayers(),
      },
      hitEnemy,
    };
  }

  /**
   * Usa um item do jogador da vez:
   * - Habilidades de combate (teclas 1–8): gastam energia e delay ao ativar, uma vez por turno, e valem no tiro.
   * - Kit Médico e Invisibilidade: na hora, sem encerrar o turno.
   * - Avião e Gelo: armam (ou desarmam) o próximo tiro. A carga é gasta ao atirar.
   */
  toggleOrUseItem(playerId: unknown, itemId: unknown): Outcome {
    const blocked = this.requireTurn(playerId);
    if (blocked) return fail(blocked);
    const a = this.active!;
    if (!isItemId(itemId)) return fail("Item inválido.");

    const player = this.playerById(a.activePlayerId)!;
    if (!player.alive) return fail("Seu personagem não está mais na arena.");

    if (isCombatItem(itemId)) return this.activateCombat(a, player, itemId);

    if (itemId === "invisible" && player.invisibleTurns > 0) return fail("Você já está invisível.");
    if (player.items[itemId] <= 0) return fail("Você não tem mais cargas deste item.");

    if (itemId === "heal") {
      if (player.healedThisTurn) return fail("Você já usou o Kit Médico neste turno.");
      if (player.hp >= player.maxHp) return fail("Seu HP já está cheio.");
      if (player.moveEnergy < ITEM_ENERGY_COSTS.heal) return fail("Energia insuficiente para este item.");
      player.moveEnergy -= ITEM_ENERGY_COSTS.heal;
      a.itemDelay += ITEM_DELAY_COSTS.heal;

      const before = player.hp;
      player.hp = Math.min(player.maxHp, player.hp + HEAL_AMOUNT);
      player.items.heal -= 1;
      player.healedThisTurn = true;
      a.stats.get(player.playerId)!.itemsUsed += 1;

      this.emit({
        type: "playerHealed",
        payload: {
          playerId: player.playerId,
          amount: player.hp - before,
          newHp: player.hp,
          player: { ...player },
        },
      });
      return { ok: true };
    }

    if (itemId === "invisible") {
      if (player.moveEnergy < ITEM_ENERGY_COSTS.invisible) return fail("Energia insuficiente para este item.");
      player.moveEnergy -= ITEM_ENERGY_COSTS.invisible;
      a.itemDelay += ITEM_DELAY_COSTS.invisible;
      player.items.invisible -= 1;
      player.invisibleTurns = INVISIBLE_TURNS;
      a.stats.get(player.playerId)!.itemsUsed += 1;
      this.emit({ type: "playerUpdated", player: { ...player } });
      return { ok: true };
    }

    // Avião ou Gelo: armar (ou desarmar, sem gastar carga) respeitando a exclusividade entre eles.
    if (!isModifierItem(itemId)) return fail("Item inválido.");
    if (player.combatItems.length > 0) {
      return fail("As habilidades de combate não combinam com o Avião ou o Gelo neste turno.");
    }
    if (itemId === "ice" && player.powerArmed && !player.armedItems.includes("ice")) {
      return fail("O Gelo não combina com o Power neste turno.");
    }
    // Armar cobra a energia do item; desarmar devolve. Ao trocar de modificador, vale a diferença.
    const before: ItemId[] = player.armedItems;
    const after = toggleArmedItem(before, itemId);
    const cost = (ids: ItemId[]) => ids.reduce((sum, id) => sum + ITEM_ENERGY_COSTS[id], 0);
    const net = cost(after.filter((id) => !before.includes(id))) - cost(before.filter((id) => !after.includes(id)));
    if (net > 0 && player.moveEnergy < net) return fail("Energia insuficiente para este item.");
    player.moveEnergy -= net;
    player.armedItems = after as ModifierItemId[];
    this.emit({ type: "playerUpdated", player: { ...player } });
    return { ok: true };
  }

  /**
   * Ativa uma habilidade de combate: cobra energia e delay agora, uma vez por turno, e não combina com Avião/Gelo.
   * Vale para o tiro deste turno (ver `fire`). Zera ao trocar de turno.
   */
  private activateCombat(a: ActiveMatch, player: MatchPlayerState, id: CombatItemId): Outcome {
    if (player.combatItems.includes(id)) return fail("Este item já foi usado neste turno.");
    if (player.armedItems.length > 0) {
      return fail("As habilidades de combate não combinam com o Avião ou o Gelo neste turno.");
    }
    if (player.moveEnergy < ITEM_ENERGY_COSTS[id]) return fail("Energia insuficiente para este item.");
    player.moveEnergy -= ITEM_ENERGY_COSTS[id];
    player.combatItems = [...player.combatItems, id];
    a.itemDelay += ITEM_DELAY_COSTS[id];
    this.emit({ type: "playerUpdated", player: { ...player } });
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

    // Virar para o lado oposto é de graça e sempre permitido; só andar exige energia.
    const facing: Facing = direction;
    const turning = facing !== player.facing;
    if (!turning && player.moveEnergy < MOVE_ENERGY_COST) return fail("Sem energia de movimento neste turno.");
    a.lastMoveAt.set(player.playerId, now);

    player.facing = facing;
    if (player.moveEnergy >= MOVE_ENERGY_COST) {
      const step = stepPlayerHorizontal(a.mask, player.x, player.y, facing);
      if (step.moved) {
        player.x = step.x;
        player.y = step.y;
        player.moveEnergy -= MOVE_ENERGY_COST;
        a.moveSpent += MOVE_ENERGY_COST;
      }
      if (step.fellOut) {
        player.alive = false;
        player.hp = 0;
      }
    }
    if (player.alive) this.refreshTerrain(player, a.mask);

    this.emit({ type: "playerUpdated", player: { ...player } });
    this.afterDeaths();
    return { ok: true };
  }

  /** Sinal visual. A força e a resolução continuam exclusivamente em fire(). */
  setCharging(playerId: string, charging: unknown): void {
    if (typeof charging !== "boolean" || this.requireTurn(playerId)) return;
    const player = this.playerById(playerId);
    if (!player?.alive || !player.connected || !!player.charging === charging) return;
    if (charging) player.charging = true;
    else delete player.charging;
    this.emit({ type: "playerUpdated", player: { ...player } });
  }

  /** Ajusta a mira do jogador da vez, dentro do cone permitido pelo terreno (getAimAngleBounds). */
  aim(playerId: unknown, angle: unknown): Outcome {
    const blocked = this.requireTurn(playerId);
    if (blocked) return fail(blocked);
    if (!isFiniteNumber(angle)) return fail("Ângulo inválido.");

    const player = this.playerById(this.active!.activePlayerId)!;
    player.aimAngle = clampAimToBounds(angle, getAimAngleBounds(player.facing, player.slopeAngle));
    this.emit({ type: "playerUpdated", player: { ...player } });
    return { ok: true };
  }

  /**
   * Arma o Power (POW) do jogador da vez. Exige o medalhão cheio e nenhum Power já armado.
   * Quem consome de fato é o próximo disparo normal (ver `fire`).
   */
  activatePower(playerId: unknown): Outcome {
    const blocked = this.requireTurn(playerId);
    if (blocked) return fail(blocked);
    const a = this.active!;

    const player = this.playerById(a.activePlayerId)!;
    if (!player.alive) return fail("Seu personagem não está mais na arena.");
    if (player.powerCharges < POWER_MAX_CHARGES) return fail("O Power ainda não está carregado.");
    if (player.powerArmed) return fail("O Power já está armado.");
    if (player.armedItems.includes("ice")) return fail("O Gelo não combina com o Power neste turno.");

    player.powerArmed = true;
    this.emit({ type: "playerUpdated", player: { ...player } });
    return { ok: true };
  }

  /** Passa a vez do jogador atual. */
  passTurn(playerId: unknown): Outcome {
    const blocked = this.requireTurn(playerId);
    if (blocked) return fail(blocked);
    this.active!.actionDelay = DELAY_COSTS.pass;
    this.advanceTurn(true);
    return { ok: true };
  }

  // -------------------------------------------------------------------------
  // Turnos
  // -------------------------------------------------------------------------

  /**
   * Passa para o próximo jogador vivo da ordem. Sorteia o vento e recarrega a energia dele.
   * Modificadores armados e o Kit Médico do turno anterior expiram sem gastar carga.
   */
  private advanceTurn(publish: boolean): void {
    const a = this.active;
    if (!a || a.winner) return;

    const previous = this.playerById(a.activePlayerId);
    // Quem acabou de agir paga o delay do turno: ação, itens usados e a parcela de movimento.
    if (previous && previous.alive) {
      const moveDelay = Math.min(DELAY_COSTS.moveMax, Math.round(a.moveSpent / 10) * DELAY_COSTS.movePer10Energy);
      // Rodadas do PvE: cada participante vivo age uma vez, mesmo contra dois rivais.
      previous.delay += a.solo ? DELAY_COSTS.baseShot : a.actionDelay + a.itemDelay + moveDelay;
    }
    a.actionDelay = 0;
    a.itemDelay = 0;
    a.moveSpent = 0;

    // Invisibilidade conta um turno completo de quem acabou de agir.
    if (previous && previous.invisibleTurns > 0) previous.invisibleTurns -= 1;

    // Avisos de um turno passado (sem disparo) somem; os do disparo que acabou ficam até o próximo disparo.
    if (a.turnPhase === "AIMING") a.notices = [];
    const next = this.pickTurnIndex(a, a.turnIndex);
    if (next < 0) {
      this.checkWinner();
      return;
    }

    if (previous) {
      previous.armedItems = [];
      previous.combatItems = [];
      previous.healedThisTurn = false;
      previous.powerArmed = false;
      delete previous.charging;
    }

    a.isExtraTurn = previous !== undefined && previous.alive && a.turnOrder[next] === previous.playerId;
    a.turnIndex = next;
    a.activePlayerId = a.turnOrder[next];
    a.turnNumber += 1;
    a.turnPhase = "AIMING";
    a.turnEndsAt = this.clock.now() + a.turnSeconds * 1000;
    a.wind = this.drawWind(a);
    const current = this.playerById(a.activePlayerId)!;
    current.moveEnergy = current.maxMoveEnergy;
    current.armedItems = [];
    current.combatItems = [];
    current.healedThisTurn = false;
    current.powerArmed = false;
    this.scheduleTurnTimer();
    if (publish) this.emit({ type: "turnChanged" });
  }

  /**
   * Próximo jogador que de fato joga. Quem está congelado perde a vez: o contador desce 1, o delay vai para
   * depois dos jogadores livres (max(delay + 350, menor delay livre + 10)) e a escolha continua.
   * Guarda: se todos os vivos estão congelados, o menor contador desce de todos, para alguém descongelar e agir.
   */
  private pickTurnIndex(a: ActiveMatch, fromIndex: number): number {
    let from = fromIndex;
    // Cada volta consome 1 contador de congelamento ou termina, então o laço sempre acaba.
    for (;;) {
      const living = a.players.filter((p) => p.alive);
      if (living.length === 0) return -1;
      if (living.every((p) => p.frozenTurns > 0)) {
        const low = Math.min(...living.map((p) => p.frozenTurns));
        for (const p of living) {
          p.frozenTurns -= low;
          if (p.frozenTurns === 0) a.notices.push(`${p.nickname} descongelou!`);
        }
      }
      const next = this.pickNextIndex(a, from);
      if (next < 0) return -1;
      const candidate = this.playerById(a.turnOrder[next])!;
      if (candidate.frozenTurns <= 0) return next;

      candidate.frozenTurns -= 1;
      const free = a.players.filter((p) => p.alive && p.frozenTurns === 0 && p.playerId !== candidate.playerId);
      const minFree = free.length > 0 ? Math.min(...free.map((p) => p.delay)) : null;
      candidate.delay = minFree === null ? candidate.delay + 350 : Math.max(candidate.delay + 350, minFree + 10);
      a.notices.push(
        candidate.frozenTurns > 0
          ? `${candidate.nickname} está congelado! (${candidate.frozenTurns} turno restante)`
          : `${candidate.nickname} perdeu o 2º turno e descongelou!`,
      );
      from = next;
    }
  }

  /**
   * Próximo jogador: menor delay entre os vivos. Empate vai para quem está mais longe de quem acabou de
   * agir na ordem de slots, então o mesmo jogador só repete se for o único vivo.
   */
  private pickNextIndex(a: ActiveMatch, fromIndex: number, skipped: ReadonlySet<number> = new Set()): number {
    const n = a.turnOrder.length;
    let best = -1;
    let bestKey: [number, number] = [Infinity, Infinity];
    for (let i = 0; i < n; i++) {
      if (skipped.has(i)) continue;
      const p = this.playerById(a.turnOrder[i]);
      if (!p || !p.alive) continue;
      const key: [number, number] = [p.delay, (i - fromIndex - 1 + 2 * n) % n];
      if (key[0] < bestKey[0] || (key[0] === bestKey[0] && key[1] < bestKey[1])) {
        best = i;
        bestKey = key;
      }
    }
    return best;
  }

  /** Próximos jogadores (até 4) pela mesma ordem de `pickNextIndex`, sem mexer no estado. */
  private previewOrder(a: ActiveMatch): string[] {
    const n = a.turnOrder.length;
    const ranked: { id: string; delay: number; dist: number }[] = [];
    a.turnOrder.forEach((id, i) => {
      const p = this.playerById(id);
      if (p && p.alive) ranked.push({ id, delay: p.delay, dist: (i - a.turnIndex - 1 + 2 * n) % n });
    });
    ranked.sort((x, y) => x.delay - y.delay || x.dist - y.dist);
    return ranked.slice(0, 4).map((r) => r.id);
  }

  /** Vento deste turno: decimal (1 casa) dentro do limite do mapa. Zero se o vento está desligado. */
  private drawWind(a: ActiveMatch): number {
    if (!a.windEnabled) return 0;
    const limit = MAP_WIND_LIMITS[a.mapId];
    return Math.round((this.random() * 2 - 1) * limit * 10) / 10 + 0;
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
      a.actionDelay = DELAY_COSTS.timeout;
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

  /** Verifica a vitória; se acabou, publica `ended` (com placar e MVP) e cancela o timer de turno. */
  private checkWinner(): boolean {
    const a = this.active;
    if (!a) return false;
    if (a.winner) return true;

    const winner = resolveWinner(a.players, a.mode);
    if (!winner) return false;
    a.winner = winner;
    a.turnPhase = "ENDED";
    for (const player of a.players) delete player.charging;
    this.clearTurnTimer();
    const stats = this.statsList();
    this.emit({ type: "ended", winner, players: this.copyPlayers(), stats, mvpPlayerId: pickMvp(stats) });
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

  /** Inimigo: qualquer outro jogador, exceto aliado de time no 2v2. */
  private isEnemy(shooter: MatchPlayerState, target: MatchPlayerState, mode: GameMode): boolean {
    if (target.playerId === shooter.playerId) return false;
    if (mode === "2v2" && shooter.team !== null && target.team === shooter.team) return false;
    return true;
  }

  /** Placar em ordem de entrada. `survived` vem do estado atual dos personagens. */
  private statsList(): MatchPlayerStats[] {
    const a = this.active;
    if (!a) return [];
    return [...a.stats.values()].map((s) => ({
      playerId: s.playerId,
      nickname: s.nickname,
      team: s.team,
      damageDealt: s.damageDealt,
      kills: s.kills,
      shotsFired: s.shotsFired,
      shotsHit: s.shotsHit,
      itemsUsed: s.itemsUsed,
      survived: a.players.some((p) => p.playerId === s.playerId && p.alive),
    }));
  }

  /**
   * Recalcula a inclinação do personagem depois de mover, cair, ser empurrado por cratera ou teleportar,
   * e reajusta a mira para continuar dentro do cone físico dele.
   */
  private refreshTerrain(player: MatchPlayerState, mask: Uint8Array): void {
    player.slopeAngle = computeTerrainSlopeDeg(mask, player.x, player.y);
    const bounds = getAimAngleBounds(player.facing, player.slopeAngle);
    player.minAimAngle = bounds.min;
    player.maxAimAngle = bounds.max;
    player.aimAngle = clampAimToBounds(player.aimAngle, bounds);
  }

  private playerById(id: string | null): MatchPlayerState | undefined {
    if (id === null || !this.active) return undefined;
    return this.active.players.find((p) => p.playerId === id);
  }

  private copyPlayers(): MatchPlayerState[] {
    return this.active
      ? this.active.players.map((p) => ({
          ...p,
          items: { ...p.items },
          armedItems: [...p.armedItems],
          combatItems: [...p.combatItems],
        }))
      : [];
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
