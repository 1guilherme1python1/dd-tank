import {
  BLAST_RADIUS,
  DAMAGE_RADIUS,
  PLAYER_RADIUS,
  POWER_SPLASH_MULTIPLIER,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type MapId,
  type MatchPlayerState,
  type MatchShotFiredPayload,
  type ResolvedProjectile,
} from "@ddtank/shared";
import type { EffectsFrame, Fx, ShotAnim } from "./effects";
import {
  playDamageHit,
  playExplosion,
  playFallAbyss,
  playFreeze,
  playIceBreak,
  playShoot,
  playPowerBoom,
  playTeleportArrive,
} from "./soundEngine";

/** Duração de cada efeito temporário (usada também pelo renderizador). */
export const MUZZLE_MS = 180;
export const FLASH_MS = 70;
export const EXPLOSION_MS = 550;
export const SHOCK_MS = 300;
export const DEBRIS_MS = 900;
export const SMOKE_MS = 900;
export const EMBER_MS = 500;
export const HIT_MS = 200;
export const SHAKE_MS = 200;
export const SHAKE_STRONG_MS = 340;
export const FLOAT_MS = 1000;
export const RING_MS = 500;
export const SPARK_MS = 900;

/** Gravidade visual dos detritos e faíscas, em px/s². */
export const DEBRIS_GRAVITY = 1400;

const TELEPORT_RING_COLOR = "#67e8f9";
const HEAL_COLOR = "#86efac";
const ICE_COLOR = "#bae6fd";

/** Cores dos detritos por mapa: grama/terra, arenito/rocha, musgo/pedra. */
const DEBRIS_COLORS: Record<MapId, string[]> = {
  meadow: ["#4ade80", "#65a30d", "#92400e", "#a16207"],
  canyon: ["#d97706", "#b45309", "#fde68a", "#9a3412"],
  islands: ["#6b7280", "#a3a3a3", "#84cc16", "#57534e"],
  fortress: ["#a8a29e", "#78716c", "#57534e", "#d6d3d1"],
  skyruins: ["#5eead4", "#67e8f9", "#94a3b8", "#0f766e"],
  volcano: ["#44403c", "#f97316", "#1c1917", "#78350f"],
};

function lifetime(fx: Fx): number {
  switch (fx.kind) {
    case "muzzle":
      return MUZZLE_MS;
    case "flash":
      return FLASH_MS;
    case "fireball":
      return EXPLOSION_MS;
    case "shockwave":
      return SHOCK_MS;
    case "debris":
      return DEBRIS_MS;
    case "smoke":
      return SMOKE_MS;
    case "ember":
      return EMBER_MS;
    case "hit":
      return HIT_MS;
    case "shake":
      return fx.ms;
    case "ring":
      return RING_MS;
    case "spark":
      return SPARK_MS;
    case "float":
      return FLOAT_MS;
  }
}

/** Ruído determinístico em [0, 1): a mesma explosão sempre sai igual, sem Math.random. */
function hash(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

interface Flight {
  projectile: ResolvedProjectile;
  /** performance.now() em que o projétil é lançado (disparo + atraso). */
  startedAt: number;
  /** Disparo do Power (isPowerShot do servidor). Vale para todos os projéteis do disparo. */
  power: boolean;
  /** Já saiu do canhão (muzzle, som e, no avião, anel de partida). */
  started: boolean;
}

/**
 * Dirige a animação de um disparo, projétil a projétil. Cada um voa pelo relógio do cliente
 * (performance.now) a partir do seu atraso de lançamento e, ao chegar, o servidor aplica
 * cratera e jogadores. `flush` finaliza tudo na hora, para quando outro evento de partida
 * chegar antes do fim da animação.
 */
export class ShotDirector {
  private flights: Flight[] = [];
  private fx: Fx[] = [];
  /** Último congelamento visto por jogador (para detectar quando o gelo quebra ou termina). */
  private readonly frozen = new Map<string, number>();
  private mapId: MapId = "meadow";
  private readonly apply: (projectile: ResolvedProjectile) => void;

  constructor(apply: (projectile: ResolvedProjectile) => void) {
    this.apply = apply;
  }

  /** Mapa atual: define a cor dos detritos. */
  setMapId(mapId: MapId): void {
    this.mapId = mapId;
  }

  /** Começa um disparo. Um disparo anterior ainda em voo é finalizado antes. */
  start(payload: MatchShotFiredPayload, now: number): void {
    this.flush(now);
    for (const projectile of payload.projectiles) {
      this.flights.push({
        projectile,
        startedAt: now + projectile.launchDelayMs,
        started: false,
        power: payload.isPowerShot === true,
      });
    }
  }

  /** Finaliza todos os voos pendentes agora (lançamento + impacto + efeitos), na ordem de lançamento. */
  flush(now: number = performance.now()): void {
    const pending = this.flights;
    this.flights = [];
    for (const flight of pending) {
      if (!flight.started) this.launch(flight, now);
      this.land(flight.projectile, now, flight.power);
    }
  }

  /** Descarta tudo sem aplicar nada (saída da arena). */
  cancel(): void {
    this.flights = [];
    this.fx = [];
  }

  /** Cura: "+75 HP" flutuando sobre o personagem e partículas verdes subindo. */
  addHeal(x: number, y: number, amount: number, now: number): void {
    const baseX = clampX(x);
    const baseY = clampY(y - PLAYER_RADIUS - 30);
    this.fx.push({ kind: "float", x: baseX, y: baseY, text: `+${amount} HP`, color: HEAL_COLOR, at: now });
    for (let i = 0; i < 12; i++) {
      // Espalhadas em leque e subindo com alturas diferentes (determinístico).
      const spread = (i - 5.5) * 4;
      const rise = -(34 + ((i * 11) % 24));
      this.fx.push({
        kind: "spark",
        x: baseX + spread,
        y: baseY + 8,
        dx: spread * 0.5,
        dy: rise,
        color: i % 2 ? "#bbf7d0" : "#22c55e",
        at: now + (i % 4) * 40,
      });
    }
  }

  /** Avança o relógio: lança o que saiu, aplica os impactos que chegaram e devolve o quadro. */
  frame(now: number): EffectsFrame {
    for (const flight of this.flights) {
      if (!flight.started && now >= flight.startedAt) this.launch(flight, flight.startedAt);
    }

    const landed = this.flights.filter((f) => now - f.startedAt >= f.projectile.flightDurationMs);
    if (landed.length > 0) {
      this.flights = this.flights.filter((f) => !landed.includes(f));
      for (const flight of landed) this.land(flight.projectile, now, flight.power);
    }

    this.fx = this.fx.filter((fx) => now - fx.at < lifetime(fx));
    const shots: ShotAnim[] = this.flights
      .filter((f) => now >= f.startedAt)
      .map((f) => ({ projectile: f.projectile, startedAt: f.startedAt, power: f.power }));
    return { now, shots, fx: this.fx };
  }

  /** Saída do canhão: clarão, som do disparo e, no avião, anel de partida. */
  private launch(flight: Flight, at: number): void {
    flight.started = true;
    const { projectile } = flight;
    const origin = projectile.trajectory[0];
    const next = projectile.trajectory[1] ?? origin;
    const dx = next.x - origin.x;
    const dy = next.y - origin.y;
    const len = Math.hypot(dx, dy) || 1;
    this.fx.push({ kind: "muzzle", x: origin.x, y: origin.y, dx: dx / len, dy: dy / len, at });
    playShoot(projectile.kind, flight.power);
    if (projectile.kind === "teleport") {
      this.fx.push({ kind: "ring", x: origin.x, y: origin.y, color: TELEPORT_RING_COLOR, at });
    }
  }

  private land(projectile: ResolvedProjectile, now: number, power: boolean): void {
    this.apply(projectile);
    this.observeFrozen(projectile.playersAfter, now);
    this.spawnEffects(projectile, now, power);
  }

  /**
   * Compara o congelamento de cada jogador com o último que foi visto. Quando um jogador sai de
   * `frozenTurns > 0` para 0 (gelo quebrado por dano ou 2º turno perdido), estilhaça o gelo.
   */
  observeFrozen(players: readonly MatchPlayerState[], now: number): void {
    for (const p of players) {
      const before = this.frozen.get(p.playerId) ?? 0;
      if (before > 0 && p.frozenTurns === 0) this.shatterIce(p.x, p.y, now);
      this.frozen.set(p.playerId, p.frozenTurns);
    }
  }

  /** Estilhaços azul-claros e brancos em volta do personagem, com o som de cristal quebrando. */
  private shatterIce(x: number, y: number, now: number): void {
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      this.fx.push({
        kind: "spark",
        x,
        y,
        dx: Math.cos(angle) * 26,
        dy: Math.sin(angle) * 26 - 8,
        color: i % 2 ? "#ffffff" : "#bae6fd",
        at: now,
      });
    }
    playIceBreak();
  }

  private spawnEffects(projectile: ResolvedProjectile, now: number, power: boolean): void {
    const { impact, damages, playersAfter, kind, teleportedTo } = projectile;

    if (kind === "teleport") {
      // Avião: sem explosão nem dano. Anel no ponto de chegada e aviso, se pousou.
      const arrival = teleportedTo ?? (impact.type !== "OUT_OF_BOUNDS" ? impact : null);
      if (!arrival) return;
      this.fx.push({ kind: "ring", x: clampX(arrival.x), y: clampY(arrival.y), color: TELEPORT_RING_COLOR, at: now });
      if (teleportedTo) {
        playTeleportArrive();
        this.fx.push({
          kind: "float",
          x: clampX(teleportedTo.x),
          y: clampY(teleportedTo.y - PLAYER_RADIUS - 30),
          text: "✈ Teleporte",
          color: "#7dd3fc",
          at: now,
        });
      }
      return;
    }

    if (kind === "ice") {
      // Gelo: sem explosão nem dano. Cristais se espalham e quem ficou congelado recebe o aviso.
      if (impact.type === "OUT_OF_BOUNDS") return;
      this.fx.push({ kind: "ring", x: impact.x, y: impact.y, color: ICE_COLOR, at: now });
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2;
        this.fx.push({
          kind: "spark",
          x: impact.x,
          y: impact.y,
          dx: Math.cos(angle) * 34,
          dy: Math.sin(angle) * 34,
          color: i % 2 ? ICE_COLOR : "#38bdf8",
          at: now,
        });
      }
      playIceBreak();
      const frozen = playersAfter.filter((p) => p.alive && p.frozenTurns > 0);
      for (const p of frozen) {
        this.fx.push({
          kind: "float",
          x: clampX(p.x),
          y: clampY(p.y - PLAYER_RADIUS - 28),
          text: "CONGELADO!",
          color: "#7dd3fc",
          critical: true,
          at: now,
        });
      }
      if (frozen.length > 0) playFreeze();
      return;
    }

    const boosted = kind === "boosted";
    const killed = damages.some((d) => d.killed);
    if (impact.type !== "OUT_OF_BOUNDS") this.spawnExplosion(impact, boosted, killed, now, power);

    for (const hit of damages) {
      const player = playersAfter.find((p) => p.playerId === hit.playerId);
      if (!player) continue;
      // Textos acima do jogador; quem caiu do mapa tem a posição clampeada para continuar visível.
      const x = clampX(player.x);
      let y = clampY(player.y - PLAYER_RADIUS - 28);
      const push = (text: string, color: string, critical: boolean) => {
        this.fx.push({ kind: "float", x, y, text, color, critical, at: now });
        y -= 24;
      };

      if (hit.amount > 0) {
        const marks = power ? "!!" : boosted ? "!" : "";
        push(`-${hit.amount}${marks}`, power ? "#fde047" : boosted ? "#fb923c" : "#fca5a5", boosted || power);
        this.fx.push({ kind: "hit", playerId: hit.playerId, color: hit.killed ? "#ef4444" : "#ffffff", at: now });
        playDamageHit(hit.killed);
      }
      if (hit.fellOut) {
        push("ABISMO!", "#c4b5fd", true);
        playFallAbyss();
      } else if (hit.killed) {
        push("ELIMINADO!", "#f87171", true);
      }
    }
  }

  /** Explosão em camadas: flash, bola de fogo, onda, tremor, detritos, fumaça e faíscas. */
  private spawnExplosion(
    impact: { x: number; y: number },
    boosted: boolean,
    killed: boolean,
    now: number,
    power: boolean,
  ): void {
    const { x, y } = impact;
    // Power: explosão ~50% maior, com dupla onda de choque (a segunda vem logo depois).
    const scale = power ? 1.5 : boosted ? 1.3 : 1;
    const strong = boosted || power || killed;
    const seed = x * 0.37 + y;

    this.fx.push({ kind: "flash", x, y, at: now });
    this.fx.push({ kind: "fireball", x, y, radius: BLAST_RADIUS * scale, at: now });
    this.fx.push({ kind: "shockwave", x, y, radius: DAMAGE_RADIUS * (power ? POWER_SPLASH_MULTIPLIER : 1), at: now });
    if (power) {
      this.fx.push({ kind: "shockwave", x, y, radius: DAMAGE_RADIUS * POWER_SPLASH_MULTIPLIER * 0.6, at: now + 120 });
    }
    this.fx.push({
      kind: "shake",
      amount: power ? 20 : strong ? 14 : 8,
      ms: strong ? SHAKE_STRONG_MS : SHAKE_MS,
      at: now,
    });

    const palette = DEBRIS_COLORS[this.mapId];
    const debrisCount = power ? 34 : boosted ? 22 : 18;
    for (let i = 0; i < debrisCount; i++) {
      const r1 = hash(seed + i * 1.7);
      const r2 = hash(seed + i * 3.1 + 0.5);
      const r3 = hash(seed + i * 5.3 + 1.9);
      // Leque para cima, com velocidade variada: o arco é dado pela gravidade.
      const angle = -Math.PI / 2 + (r1 - 0.5) * Math.PI * 1.4;
      const speed = (240 + r2 * 380) * scale;
      this.fx.push({
        kind: "debris",
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 3 + r3 * 5,
        color: palette[i % palette.length],
        at: now,
      });
    }

    for (let i = 0; i < 7; i++) {
      this.fx.push({
        kind: "smoke",
        x: x + (hash(seed + i * 2.2) - 0.5) * 60,
        y: y - 6 - i * 2,
        r: 14 + hash(seed + i * 4.4) * 10,
        at: now + i * 30,
      });
    }

    const emberCount = power ? 48 : boosted ? 28 : 14;
    const emberColors = power
      ? ["#fef9c3", "#fbbf24", "#f97316", "#ef4444"]
      : boosted
        ? ["#fbbf24", "#ef4444"]
        : ["#fde047", "#fb923c"];
    for (let i = 0; i < emberCount; i++) {
      const r1 = hash(seed + i * 6.1 + 3);
      const r2 = hash(seed + i * 7.3 + 4);
      const angle = -Math.PI / 2 + (r1 - 0.5) * Math.PI * 1.8;
      const speed = (300 + r2 * 400) * scale;
      this.fx.push({
        kind: "ember",
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color: emberColors[i % emberColors.length],
        at: now,
      });
    }

    if (power) playPowerBoom();
    else playExplosion(boosted ? "boosted" : "standard");
  }
}

const clampX = (x: number): number => Math.min(WORLD_WIDTH - 40, Math.max(40, x));
const clampY = (y: number): number => Math.min(WORLD_HEIGHT - 40, Math.max(40, y));
