import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EXPLOSION_SETTLE_MS,
  PLAYER_RADIUS,
  PROJECTILE_RADIUS,
  carveCrater,
  generateTerrainMask,
  simulateShot,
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

interface Seat {
  socketId: string;
  playerId: string;
}

function setup(nicknames: string[], mode: GameMode = "2v2", mapId: MapId = "meadow") {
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
  const seats: Seat[] = [];
  nicknames.forEach((nickname, i) => {
    const socketId = `s${i}`;
    const joined = must(room.join(socketId, { playerId: "acc-" + socketId, nickname: nickname }));
    if (i === 0) {
      must(room.authenticateAdmin(socketId, PASSWORD, "test-ip"));
      must(room.updateConfig(socketId, { mode, mapId }));
    }
    seats.push({ socketId, playerId: joined.playerId });
  });
  for (const seat of seats) must(room.setReady(seat.socketId, true));
  must(room.startMatch("s0"));
  must(match.start(room.getState()));
  return { room, match, clock, events, seats };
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

/** Acha um ângulo e uma força que acertam o alvo a partir do atirador, com o terreno atual. */
function findHit(match: MatchManager, shooterId: string, targetId: string, mapId: MapId): { angle: number; power: number } | null {
  const state = stateOf(match);
  const mask = generateTerrainMask(mapId);
  for (const c of state.craters) carveCrater(mask, c);
  const me = playerOf(match, shooterId);
  const target = playerOf(match, targetId);
  const players = state.players.map((p) => ({ playerId: p.playerId, x: p.x, y: p.y, alive: p.alive }));
  for (let angle = me.minAimAngle; angle <= me.maxAimAngle; angle += 1) {
    for (let power = 10; power <= 100; power += 3) {
      const sim = simulateShot({
        mask,
        shooter: { playerId: me.playerId, x: me.x, y: me.y, facing: me.facing },
        players,
        angle,
        power,
        wind: state.wind,
      });
      if (
        sim.impact.type === "PLAYER" &&
        Math.hypot(sim.impact.x - target.x, sim.impact.y - target.y) <= PLAYER_RADIUS + PROJECTILE_RADIUS + 1
      ) {
        return { angle, power };
      }
    }
  }
  return null;
}

describe("disparo: ciclo AIMING -> RESOLVING -> próximo turno", () => {
  it("o disparo entra em RESOLVING, trava as ações e volta à mira após o voo e a explosão", () => {
    const { match, clock, events } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    const beto = stateOf(match).turnOrder.find((id) => id !== ana)!;

    must(match.fire(ana, { power: 30, angle: 60 }));
    assert.equal(stateOf(match).turnPhase, "RESOLVING");

    const shot = shotsOf(events)[0];
    assert.ok(shot, "publica match:shotFired");
    assert.equal(shot.shooterId, ana);
    assert.equal(shot.angle, 60);
    assert.equal(shot.power, 30);

    // Enquanto resolve, nada é aceito.
    assert.match(errorText(match.move(ana, "right")), /Aguarde/);
    assert.match(errorText(match.aim(ana, 10)), /Aguarde/);
    assert.match(errorText(match.passTurn(ana)), /Aguarde/);
    assert.match(errorText(match.fire(ana, { power: 50 })), /Aguarde/);

    const resolveAt = shot.totalDurationMs + EXPLOSION_SETTLE_MS;
    clock.advance(resolveAt - 1);
    assert.equal(stateOf(match).turnPhase, "RESOLVING");
    clock.advance(1);
    assert.equal(stateOf(match).turnPhase, "AIMING");
    assert.equal(stateOf(match).activePlayerId, beto);
    assert.equal(stateOf(match).turnNumber, 2);
  });

  it("o ângulo enviado com o disparo substitui a mira anterior (clamp aplicado)", () => {
    const { match, events } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    const { maxAimAngle } = playerOf(match, ana);
    must(match.fire(ana, { power: 40, angle: 500 }));
    assert.equal(shotsOf(events)[0].angle, maxAimAngle);
  });

  it("tiro na terra gera cratera e a cratera já aparece no estado", () => {
    const { match, events } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    must(match.fire(ana, { power: 1, angle: -20 }));
    const shot = shotsOf(events)[0].projectiles[0];
    assert.notEqual(shot.impact.type, "OUT_OF_BOUNDS");
    assert.ok(shot.crater);
    assert.equal(shot.crater.radius, 56);
    assert.equal(stateOf(match).craters.length, 1);
  });

  it("voltar ao lobby durante RESOLVING cancela o timer de resolução", () => {
    const { room, match, clock } = setup(["Ana", "Beto"]);
    must(match.fire(stateOf(match).activePlayerId!, { power: 30, angle: 60 }));
    must(room.returnToLobby("s0"));
    match.sync(room.getState());
    assert.equal(match.isActive(), false);
    assert.equal(clock.pending, 0);
  });

  it("três acertos diretos zeram o HP e encerram a partida com vitória do time", () => {
    const mapId: MapId = "meadow";
    const { room, match, clock, events } = setup(["Ana", "Beto"], "2v2", mapId);
    const ana = stateOf(match).activePlayerId!;
    const beto = stateOf(match).turnOrder.find((id) => id !== ana)!;

    for (let round = 0; round < 8 && !stateOf(match).winner; round++) {
      if (stateOf(match).activePlayerId === beto) {
        must(match.passTurn(beto));
        continue;
      }
      const hit = findHit(match, ana, beto, mapId);
      assert.ok(hit, "deve existir um tiro que acerte o Beto");
      must(match.fire(ana, hit));
      clock.advance(10_000);
    }

    const state = stateOf(match);
    assert.deepEqual(state.winner, { type: "TEAM", team: "RED" });
    assert.equal(state.turnPhase, "ENDED");
    assert.equal(playerOf(match, beto).alive, false);
    assert.ok(events.some((e) => e.type === "ended"));

    // A sala vai para FINISHED pelo handler; aqui basta confirmar o pendente de timers zerado.
    assert.equal(clock.pending, 0);
    assert.ok(room.getState().phase === "PLAYING" || room.getState().phase === "FINISHED");
  });
});
