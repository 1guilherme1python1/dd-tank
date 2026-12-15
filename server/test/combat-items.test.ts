import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EXPLOSION_SETTLE_MS,
  MULTI_SHOT_DELAY_MS,
  combatDamageMultiplier,
  combatShotCount,
  type EquippedLoadout,
  type GameMode,
  type MapId,
  type MatchPlayerState,
  type MatchShotFiredPayload,
  type MatchState,
} from "@ddtank/shared";
import { AdminAuth, FailureRateLimiter } from "../src/auth/adminAuth.js";
import { MatchManager, type MatchEvent } from "../src/match/MatchManager.js";
import { RoomManager, type Outcome } from "../src/room/RoomManager.js";
import { FakeClock } from "./fakeClock.js";

const PASSWORD = "s3cret";
const noopScheduler = { setTimeout: () => 0, clearTimeout: () => {} };

function must<T extends object>(result: Outcome<T>): { ok: true } & T {
  if (!result.ok) throw new Error(`esperava sucesso: ${result.error}`);
  return result;
}
function errorText(result: Outcome): string {
  if (result.ok) throw new Error("esperava erro, mas a operação foi aceita");
  return result.error;
}

function setup(
  nicknames: string[],
  mode: GameMode = "2v2",
  mapId: MapId = "meadow",
  equipment: EquippedLoadout[] = [],
) {
  const limiter = new FailureRateLimiter({ maxFailures: 5, windowMs: 60_000, now: () => Date.now() });
  const room = new RoomManager({
    maxPlayers: 4,
    adminAuth: new AdminAuth(PASSWORD, limiter),
    reconnectGraceMs: 15_000,
    scheduler: noopScheduler,
  });
  const clock = new FakeClock();
  const match = new MatchManager({ clock, random: () => 0.5 });
  const events: MatchEvent[] = [];
  match.onEvent((e) => events.push(e));
  const seats = nicknames.map((nickname, i) => {
    const socketId = `s${i}`;
    const joined = must(room.join(socketId, { playerId: "acc-" + socketId, nickname, equipped: equipment[i] }));
    if (i === 0) {
      must(room.authenticateAdmin(socketId, PASSWORD, "test-ip"));
      must(room.updateConfig(socketId, { mode, mapId }));
    }
    return { socketId, playerId: joined.playerId };
  });
  for (const seat of seats) must(room.setReady(seat.socketId, true));
  must(room.startMatch("s0"));
  must(match.start(room.getState()));
  return { match, clock, events, ids: seats.map((s) => s.playerId) };
}

const stateOf = (match: MatchManager): MatchState => {
  const s = match.getState();
  if (!s) throw new Error("sem partida");
  return s;
};
const playerOf = (match: MatchManager, id: string): MatchPlayerState => {
  const p = stateOf(match).players.find((x) => x.playerId === id);
  if (!p) throw new Error(`jogador ${id} não encontrado`);
  return p;
};
const lastShot = (events: MatchEvent[]): MatchShotFiredPayload => {
  const shots = events.flatMap((e) => (e.type === "shotFired" ? [e.payload] : []));
  const shot = shots[shots.length - 1];
  if (!shot) throw new Error("nenhum tiro publicado");
  return shot;
};

/** Dispara com a mira dada e deixa a resolução terminar. */
function fireAndSettle(ctx: { match: MatchManager; clock: FakeClock; events: MatchEvent[] }, shooterId: string) {
  must(ctx.match.fire(shooterId, { power: 30, angle: 45 }));
  const shot = lastShot(ctx.events);
  ctx.clock.advance(shot.totalDurationMs + EXPLOSION_SETTLE_MS);
  return shot;
}

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

describe("habilidades de combate: fatores puros", () => {
  it("cada Ataque soma tiros em sequência: +2 e +1 juntos dão 4 tiros", () => {
    assert.equal(combatShotCount([]), 1);
    assert.equal(combatShotCount(["attack_plus_2"]), 3);
    assert.equal(combatShotCount(["attack_plus_1"]), 2);
    assert.equal(combatShotCount(["attack_plus_2", "attack_plus_1"]), 4);
  });

  it("os bônus de Power somam entre si e o balanceamento compensa tiros múltiplos e o tridente", () => {
    close(combatDamageMultiplier([]), 1);
    close(combatDamageMultiplier(["power_50"]), 1.5);
    close(combatDamageMultiplier(["power_50", "power_20"]), 1.7);
    close(combatDamageMultiplier(["trident_x3"]), 0.55);
    close(combatDamageMultiplier(["attack_plus_2"]), 0.6);
    close(combatDamageMultiplier(["attack_plus_1", "power_10"]), 0.8 * 1.1);
  });
});

describe("habilidades de combate: disparo", () => {
  it("Ataque +2 e +1 juntos disparam 4 tiros em sequência, 350 ms entre cada um", () => {
    const ctx = setup(["Ana", "Beto"]);
    const ana = stateOf(ctx.match).activePlayerId!;
    must(ctx.match.toggleOrUseItem(ana, "attack_plus_2"));
    must(ctx.match.toggleOrUseItem(ana, "attack_plus_1"));
    const shot = fireAndSettle(ctx, ana);

    assert.equal(shot.projectiles.length, 4);
    assert.deepEqual(
      shot.projectiles.map((p) => p.launchDelayMs),
      [0, MULTI_SHOT_DELAY_MS, 2 * MULTI_SHOT_DELAY_MS, 3 * MULTI_SHOT_DELAY_MS],
    );
    assert.deepEqual(shot.usedItems.sort(), ["attack_plus_1", "attack_plus_2"]);
  });

  it("Tridente divide o disparo em 3 projéteis em leque, todos no mesmo instante", () => {
    const ctx = setup(["Ana", "Beto"]);
    const ana = stateOf(ctx.match).activePlayerId!;
    must(ctx.match.toggleOrUseItem(ana, "trident_x3"));
    const shot = fireAndSettle(ctx, ana);

    assert.equal(shot.projectiles.length, 3);
    assert.ok(shot.projectiles.every((p) => p.launchDelayMs === 0));
    assert.deepEqual(
      shot.projectiles.map((p) => p.index),
      [0, 1, 2],
    );
  });

  it("Tridente com Ataque +1: 2 tiros de 3 projéteis cada (6 no total)", () => {
    const ctx = setup(["Ana", "Beto"]);
    const ana = stateOf(ctx.match).activePlayerId!;
    must(ctx.match.toggleOrUseItem(ana, "trident_x3"));
    must(ctx.match.toggleOrUseItem(ana, "attack_plus_1"));
    const shot = fireAndSettle(ctx, ana);

    assert.equal(shot.projectiles.length, 6);
    assert.deepEqual(
      shot.projectiles.map((p) => p.launchDelayMs),
      [0, 0, 0, MULTI_SHOT_DELAY_MS, MULTI_SHOT_DELAY_MS, MULTI_SHOT_DELAY_MS],
    );
  });

  it("a habilidade de Power não gasta carga; o tiro continua somando 1 carga no medalhão", () => {
    const ctx = setup(["Ana", "Beto"]);
    const ana = stateOf(ctx.match).activePlayerId!;
    must(ctx.match.toggleOrUseItem(ana, "power_30"));
    fireAndSettle(ctx, ana);
    assert.equal(playerOf(ctx.match, ana).powerCharges, 1, "o tiro normal soma 1 carga do medalhão, como sempre");
    assert.deepEqual(playerOf(ctx.match, ana).items, { teleport: 1, heal: 1, ice: 1, invisible: 1 });
  });
});

describe("habilidades de combate: turno e bloqueios", () => {
  it("o uso é zerado ao trocar de turno, e a mesma habilidade volta a ficar disponível", () => {
    const ctx = setup(["Ana", "Beto"]);
    const ana = stateOf(ctx.match).activePlayerId!;
    const beto = stateOf(ctx.match).turnOrder.find((id) => id !== ana)!;
    must(ctx.match.toggleOrUseItem(ana, "attack_plus_1"));
    must(ctx.match.passTurn(ana));
    assert.deepEqual(playerOf(ctx.match, ana).combatItems, []);
    assert.equal(stateOf(ctx.match).activePlayerId, beto);

    // Pela ordem de delay, Beto (100) joga antes de Ana (200): passa a vez até Ana voltar.
    for (let i = 0; i < 10 && stateOf(ctx.match).activePlayerId !== ana; i++) {
      must(ctx.match.passTurn(stateOf(ctx.match).activePlayerId!));
    }
    assert.equal(stateOf(ctx.match).activePlayerId, ana);
    must(ctx.match.toggleOrUseItem(ana, "attack_plus_1"));
    assert.deepEqual(playerOf(ctx.match, ana).combatItems, ["attack_plus_1"]);
  });

  it("não dá para ativar nada durante a resolução do disparo", () => {
    const ctx = setup(["Ana", "Beto"]);
    const ana = stateOf(ctx.match).activePlayerId!;
    must(ctx.match.fire(ana, { power: 30, angle: 45 }));
    assert.equal(errorText(ctx.match.toggleOrUseItem(ana, "power_10")), "Aguarde o fim da ação atual.");
  });

  it("habilidade de combate com energia zerada é recusada e não muda nada", () => {
    const ctx = setup(["Ana", "Beto"]);
    const ana = stateOf(ctx.match).activePlayerId!;
    must(ctx.match.toggleOrUseItem(ana, "attack_plus_2")); // 45
    must(ctx.match.toggleOrUseItem(ana, "trident_x3")); // 50 → energia 5
    assert.equal(playerOf(ctx.match, ana).moveEnergy, 5);
    assert.equal(errorText(ctx.match.toggleOrUseItem(ana, "power_10")), "Energia insuficiente para este item.");
    assert.deepEqual(playerOf(ctx.match, ana).combatItems, ["attack_plus_2", "trident_x3"]);
  });
});

describe("equipamentos na arena", () => {
  it("aplica a vida, restaura a energia extra e não altera o adversário sem itens", () => {
    const ctx = setup(["Ana", "Beto"], "2v2", "meadow", [
      { hair: "hair_aurora", ring: "ring_jade", clothing: "cloth_eclipse" },
    ]);
    const {
      match,
      ids: [ana, beto],
    } = ctx;
    assert.equal(playerOf(match, ana).maxHp, 103);
    assert.equal(playerOf(match, ana).hp, 103);
    assert.equal(playerOf(match, ana).maxMoveEnergy, 103);
    assert.equal(playerOf(match, beto).hp, 100);
    assert.equal(playerOf(match, beto).maxMoveEnergy, 100);
    must(match.toggleOrUseItem(ana, "power_10"));
    assert.equal(playerOf(match, ana).moveEnergy, 93);
    must(match.passTurn(ana));
    for (let i = 0; i < 10 && stateOf(match).activePlayerId !== ana; i++)
      must(match.passTurn(stateOf(match).activePlayerId!));
    assert.equal(stateOf(match).activePlayerId, ana);
    assert.equal(playerOf(match, ana).moveEnergy, 103);
  });
});
