import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BLAST_RADIUS,
  EXPLOSION_SETTLE_MS,
  POWER_CRATER_MULTIPLIER,
  POWER_MAX_CHARGES,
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

function setup(nicknames: string[]) {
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
  const seats: { socketId: string; playerId: string }[] = [];
  nicknames.forEach((nickname, i) => {
    const socketId = `s${i}`;
    const joined = must(room.join(socketId, { playerId: "acc-" + socketId, nickname }));
    if (i === 0) {
      must(room.authenticateAdmin(socketId, PASSWORD, "test-ip"));
      must(room.updateConfig(socketId, { mode: "2v2", mapId: "meadow" }));
    }
    seats.push({ socketId, playerId: joined.playerId });
  });
  for (const seat of seats) must(room.setReady(seat.socketId, true));
  must(room.startMatch("s0"));
  must(match.start(room.getState()));
  return { match, clock, events };
}

const stateOf = (match: MatchManager): MatchState => {
  const s = match.getState();
  assert.ok(s);
  return s;
};
const playerOf = (match: MatchManager, id: string): MatchPlayerState => {
  const p = stateOf(match).players.find((x) => x.playerId === id);
  assert.ok(p);
  return p;
};
const shotsOf = (events: MatchEvent[]): MatchShotFiredPayload[] =>
  events.flatMap((e) => (e.type === "shotFired" ? [e.payload] : []));

/** Ajusta as cargas de Power direto no estado interno: o teste não precisa jogar 6 turnos. */
function setCharges(match: MatchManager, playerId: string, charges: number): void {
  const active = (match as unknown as { active: { players: MatchPlayerState[] } }).active;
  const p = active.players.find((x) => x.playerId === playerId);
  assert.ok(p);
  p.powerCharges = charges;
}

/** Resolve o disparo atual (voo + explosão) e volta à mira do próximo jogador. */
function resolveShot(clock: FakeClock, events: MatchEvent[]): MatchShotFiredPayload {
  const shot = shotsOf(events).at(-1);
  assert.ok(shot);
  clock.advance(shot.totalDurationMs + EXPLOSION_SETTLE_MS);
  return shot;
}

describe("power: ativação", () => {
  it("só arma com o medalhão cheio e na vez do jogador", () => {
    const { match, events } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    const beto = stateOf(match).turnOrder.find((id) => id !== ana)!;

    assert.match(errorText(match.activatePower(ana)), /carregado/);
    setCharges(match, ana, POWER_MAX_CHARGES - 1);
    assert.match(errorText(match.activatePower(ana)), /carregado/);

    setCharges(match, ana, POWER_MAX_CHARGES);
    assert.match(errorText(match.activatePower(beto)), /vez/);

    must(match.activatePower(ana));
    assert.equal(playerOf(match, ana).powerArmed, true);
    assert.equal(playerOf(match, ana).powerCharges, POWER_MAX_CHARGES, "armar não gasta a carga");
    assert.ok(
      events.some((e) => e.type === "playerUpdated" && e.player.playerId === ana && e.player.powerArmed),
      "emite playerUpdated",
    );
    assert.match(errorText(match.activatePower(ana)), /já está armado/);
  });

  it("não ativa durante RESOLVING", () => {
    const { match } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    setCharges(match, ana, POWER_MAX_CHARGES);
    must(match.fire(ana, { power: 30, angle: 60 }));
    assert.match(errorText(match.activatePower(ana)), /Aguarde/);
  });
});

describe("power: cargas", () => {
  it("cada ataque normal soma 1 carga, limitada a POWER_MAX_CHARGES", () => {
    const { match, clock, events } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    assert.equal(playerOf(match, ana).powerCharges, 0);

    must(match.fire(ana, { power: 30, angle: 60 }));
    resolveShot(clock, events);
    assert.equal(playerOf(match, ana).powerCharges, 1);

    setCharges(match, ana, POWER_MAX_CHARGES);
    const beto = stateOf(match).activePlayerId!;
    must(match.fire(beto, { power: 30, angle: 60 }));
    resolveShot(clock, events);
    assert.equal(playerOf(match, beto).powerCharges, 1);
    assert.equal(playerOf(match, ana).powerCharges, POWER_MAX_CHARGES, "a carga de Ana não passa do máximo");
  });

  it("o avião (teleporte) não soma nem consome carga", () => {
    const { match, clock, events } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    must(match.toggleOrUseItem(ana, "teleport"));
    must(match.fire(ana, { power: 30, angle: 60 }));
    resolveShot(clock, events);
    assert.equal(playerOf(match, ana).powerCharges, 0);
  });

  it("passar a vez não soma carga", () => {
    const { match } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    must(match.passTurn(ana));
    assert.equal(playerOf(match, ana).powerCharges, 0);
  });
});

describe("power: disparo", () => {
  it("disparo armado usa munição de Power, cratera maior, zera as cargas e desarma", () => {
    const { match, clock, events } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    setCharges(match, ana, POWER_MAX_CHARGES);
    must(match.activatePower(ana));

    must(match.fire(ana, { power: 30, angle: 60 }));
    const shot = resolveShot(clock, events);

    assert.equal(shot.isPowerShot, true);
    const crater = shot.projectiles[0].crater;
    assert.ok(crater, "o tiro de teste deve abrir cratera");
    assert.equal(crater.radius, BLAST_RADIUS * POWER_CRATER_MULTIPLIER);
    assert.equal(playerOf(match, ana).powerCharges, 0);
    assert.equal(playerOf(match, ana).powerArmed, false);
  });

  it("disparo comum não é de Power e não usa a cratera reforçada", () => {
    const { match, clock, events } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    must(match.fire(ana, { power: 30, angle: 60 }));
    const shot = resolveShot(clock, events);
    assert.notEqual(shot.isPowerShot, true);
    assert.equal(shot.projectiles[0].crater?.radius, BLAST_RADIUS);
  });

  it("avião com Power armado não consome o Power; o Power desarma quando o turno acaba", () => {
    const { match, clock, events } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    setCharges(match, ana, POWER_MAX_CHARGES);
    must(match.activatePower(ana));
    must(match.toggleOrUseItem(ana, "teleport"));
    must(match.fire(ana, { power: 30, angle: 60 }));
    const shot = resolveShot(clock, events);

    assert.notEqual(shot.isPowerShot, true);
    assert.equal(playerOf(match, ana).powerCharges, POWER_MAX_CHARGES);
    assert.equal(playerOf(match, ana).powerArmed, false);
  });

  it("+50% Dano e Power podem estar armados juntos sem erro", () => {
    const { match, clock, events } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    setCharges(match, ana, POWER_MAX_CHARGES);
    must(match.activatePower(ana));
    must(match.toggleOrUseItem(ana, "damage_boost"));
    must(match.fire(ana, { power: 30, angle: 60 }));
    const shot = resolveShot(clock, events);
    assert.equal(shot.isPowerShot, true);
    assert.deepEqual(shot.usedItems, ["damage_boost"]);
  });
});

describe("power: fim de turno", () => {
  it("passar a vez desarma o Power e mantém as 6 cargas", () => {
    const { match } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    setCharges(match, ana, POWER_MAX_CHARGES);
    must(match.activatePower(ana));

    must(match.passTurn(ana));
    assert.equal(playerOf(match, ana).powerArmed, false);
    assert.equal(playerOf(match, ana).powerCharges, POWER_MAX_CHARGES);
  });

  it("estouro do tempo desarma o Power e mantém as 6 cargas", () => {
    const { match, clock } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    setCharges(match, ana, POWER_MAX_CHARGES);
    must(match.activatePower(ana));

    // Avança só até o fim do turno: um passo além faria o turno de Beto estourar também.
    const { turnEndsAt, serverTime } = stateOf(match);
    clock.advance(turnEndsAt - serverTime);
    assert.notEqual(stateOf(match).activePlayerId, ana);
    assert.equal(playerOf(match, ana).powerArmed, false);
    assert.equal(playerOf(match, ana).powerCharges, POWER_MAX_CHARGES);
  });
});
