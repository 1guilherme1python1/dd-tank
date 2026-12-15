import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MOVE_MIN_INTERVAL_MS,
  PLAYER_RADIUS,
  type GameMode,
  type MapId,
  type MatchPlayerState,
  type MatchState,
  type MatchWinner,
} from "@ddtank/shared";
import { AdminAuth, FailureRateLimiter } from "../src/auth/adminAuth.js";
import { MatchManager, resolveWinner, type MatchEvent } from "../src/match/MatchManager.js";
import { RoomManager, type Outcome } from "../src/room/RoomManager.js";
import { FakeClock } from "./fakeClock.js";

const PASSWORD = "s3cret";
const R = PLAYER_RADIUS;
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
  nickname: string;
  socketId: string;
  playerId: string;
}

/** Partida pronta com relógio falso. Ana é sempre o admin (s0) e começa na 2v2 (RED). */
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
  const seats: Seat[] = [];

  nicknames.forEach((nickname, i) => {
    const socketId = `s${i}`;
    const joined = must(room.join(socketId, { playerId: "acc-" + socketId, nickname: nickname }));
    if (i === 0) {
      must(room.authenticateAdmin(socketId, PASSWORD, "test-ip"));
      must(room.updateConfig(socketId, { mode, mapId }));
    }
    seats.push({ nickname, socketId, playerId: joined.playerId });
  });
  for (const seat of seats) must(room.setReady(seat.socketId, true));
  must(room.startMatch("s0"));
  must(match.start(room.getState()));
  return { room, match, clock, seats };
}

const stateOf = (match: MatchManager): MatchState => {
  const s = match.getState();
  assert.ok(s, "deveria haver partida");
  return s;
};
const playerOf = (match: MatchManager, id: string): MatchPlayerState => {
  const p = stateOf(match).players.find((x) => x.playerId === id);
  assert.ok(p, `jogador ${id} deveria existir`);
  return p;
};
const activeId = (match: MatchManager): string => {
  const id = stateOf(match).activePlayerId;
  assert.ok(id, "deveria haver jogador da vez");
  return id;
};
const seatOf = (seats: Seat[], playerId: string): Seat => {
  const seat = seats.find((s) => s.playerId === playerId);
  assert.ok(seat);
  return seat;
};

function mkPlayer(id: string, team: MatchPlayerState["team"], alive: boolean): MatchPlayerState {
  return {
    playerId: id,
    nickname: id,
    team,
    connected: true,
    x: 0,
    y: 0,
    facing: "right",
    aimAngle: 45,
    slopeAngle: 0,
    hp: alive ? 100 : 0,
    maxHp: 100,
    alive,
    color: "#ffffff",
    moveEnergy: 100,
    maxMoveEnergy: 100,
  };
}

describe("ordem de turnos", () => {
  it("2v2 intercala RED e BLUE, sem dupla jogando duas vezes seguidas", () => {
    const { match } = setup(["Ana", "Beto", "Caio", "Dani"]);
    const teams = stateOf(match).turnOrder.map((id) => playerOf(match, id).team);
    assert.deepEqual(teams, ["RED", "BLUE", "RED", "BLUE"]);
  });

  it("FFA embaralha a ordem, mantendo todos os jogadores", () => {
    const { match } = setup(["Ana", "Beto", "Caio", "Dani"], "ffa");
    const s = stateOf(match);
    assert.deepEqual([...s.turnOrder].sort(), s.players.map((p) => p.playerId).sort());
  });

  it("o turno 1 começa com o primeiro da ordem, energia cheia e vento 0 (gerador fixo em 0,5)", () => {
    const { match } = setup(["Ana", "Beto"]);
    const s = stateOf(match);
    assert.equal(s.turnNumber, 1);
    assert.equal(s.activePlayerId, s.turnOrder[0]);
    assert.equal(s.turnPhase, "AIMING");
    assert.equal(s.wind, 0);
    assert.equal(playerOf(match, s.turnOrder[0]).moveEnergy, 100);
  });
});

describe("ações do turno", () => {
  it("só o jogador da vez move, mira ou passa", () => {
    const { match } = setup(["Ana", "Beto"]);
    const other = stateOf(match).turnOrder.find((id) => id !== activeId(match));
    assert.ok(other);
    assert.match(errorText(match.passTurn(other)), /vez/);
    assert.match(errorText(match.move(other, "right")), /vez/);
    assert.match(errorText(match.aim(other, 10)), /vez/);
  });

  it("passar a vez avança e recarrega a energia do próximo jogador", () => {
    const { match } = setup(["Ana", "Beto"]);
    const first = activeId(match);
    must(match.passTurn(first));
    const s = stateOf(match);
    assert.notEqual(s.activePlayerId, first);
    assert.equal(s.turnNumber, 2);
    assert.equal(playerOf(match, s.activePlayerId!).moveEnergy, 100);
  });

  it("a mira fica dentro da janela do jogador (minAimAngle..maxAimAngle) e rejeita valores inválidos", () => {
    const { match } = setup(["Ana", "Beto"]);
    const id = activeId(match);
    const { minAimAngle, maxAimAngle } = playerOf(match, id);
    must(match.aim(id, 300));
    assert.equal(playerOf(match, id).aimAngle, maxAimAngle);
    must(match.aim(id, -50));
    assert.equal(playerOf(match, id).aimAngle, minAimAngle);
    must(match.aim(id, 30));
    assert.equal(playerOf(match, id).aimAngle, 30);
    assert.match(errorText(match.aim(id, Number.NaN)), /inválido/);
  });

  it("move consome 2 de energia por passo e respeita o intervalo mínimo", () => {
    const { match, clock } = setup(["Ana", "Beto"]);
    const id = activeId(match);
    const startX = playerOf(match, id).x;

    must(match.move(id, "right"));
    assert.match(errorText(match.move(id, "left")), /rápido/);
    clock.advance(MOVE_MIN_INTERVAL_MS);
    must(match.move(id, "left"));

    const p = playerOf(match, id);
    assert.equal(p.moveEnergy, 100 - 2 * 2);
    assert.equal(p.x, startX, "voltou para a posição inicial");
    assert.equal(p.facing, "left");
  });

  it("sem energia bloqueia o movimento, e a energia volta no próximo turno do mesmo jogador", () => {
    const { match, clock } = setup(["Ana", "Beto"]);
    const first = activeId(match);
    let direction: "left" | "right" = "right";
    for (let i = 0; i < 50; i++) {
      clock.advance(MOVE_MIN_INTERVAL_MS);
      must(match.move(first, direction));
      direction = direction === "right" ? "left" : "right";
    }
    assert.equal(playerOf(match, first).moveEnergy, 0);

    // Sem energia: andar para o lado já virado é bloqueado; virar para o outro lado é de graça.
    const facing = playerOf(match, first).facing;
    const xBefore = playerOf(match, first).x;
    clock.advance(MOVE_MIN_INTERVAL_MS);
    assert.match(errorText(match.move(first, facing)), /energia/);
    clock.advance(MOVE_MIN_INTERVAL_MS);
    must(match.move(first, facing === "right" ? "left" : "right"));
    assert.equal(playerOf(match, first).x, xBefore);
    assert.equal(playerOf(match, first).moveEnergy, 0);

    // Por delay (não por rodízio): passa a vez até o primeiro voltar a jogar, e aí a energia volta cheia.
    must(match.passTurn(first));
    for (let i = 0; i < 8 && activeId(match) !== first; i++) must(match.passTurn(activeId(match)));
    assert.equal(activeId(match), first);
    assert.equal(playerOf(match, first).moveEnergy, 100);
  });

  it("o timer do turno avança sozinho quando o tempo acaba", () => {
    const { match, clock } = setup(["Ana", "Beto"]);
    const first = activeId(match);
    clock.advance(20_000 - 1);
    assert.equal(activeId(match), first);
    clock.advance(1);
    assert.notEqual(activeId(match), first);
    assert.equal(stateOf(match).turnNumber, 2);
  });

  it("jogador da vez desconectado perde a vez em 5 segundos", () => {
    const { room, match, clock, seats } = setup(["Ana", "Beto"]);
    const first = activeId(match);
    const seat = seatOf(seats, first);

    room.handleDisconnect(seat.socketId);
    match.sync(room.getState());
    clock.advance(4_999);
    assert.equal(activeId(match), first);
    clock.advance(1);
    assert.notEqual(activeId(match), first);
  });

  it("reconectar dentro da janela de 5 s mantém a vez com o tempo restante", () => {
    const { room, match, clock, seats } = setup(["Ana", "Beto"]);
    const first = activeId(match);
    const seat = seatOf(seats, first);

    room.handleDisconnect(seat.socketId);
    match.sync(room.getState());
    clock.advance(2_000);
    must(room.join("s9", { playerId: seat.playerId, nickname: seat.nickname }));
    match.sync(room.getState());

    clock.advance(17_999);
    assert.equal(activeId(match), first, "ainda é a vez dele, com o tempo do turno original");
    clock.advance(1);
    assert.notEqual(activeId(match), first);
  });

  it("quem morre na vez passa a vez para o próximo", () => {
    // Com 4 jogadores, o time vermelho ainda tem o Caio quando a Ana morre.
    const { match } = setup(["Ana", "Beto", "Caio", "Dani"], "2v2", "islands");
    const first = activeId(match);
    for (let i = 0; i < 30; i++) {
      const current = playerOf(match, first);
      if (!current.alive) break;
      must(match.carve({ x: current.x, y: current.y + R + 40, radius: 100 }));
    }
    assert.equal(playerOf(match, first).alive, false);
    assert.notEqual(activeId(match), first);
    assert.equal(stateOf(match).winner, null, "o outro time ainda está vivo");
  });
});

describe("vitória", () => {
  it("ao cair no abismo, o último time vivo vence e a partida termina", () => {
    const { match, clock } = setup(["Ana", "Beto"], "2v2", "islands");
    const events: MatchEvent[] = [];
    match.onEvent((e) => events.push(e));

    const beto = stateOf(match).players.find((p) => p.nickname === "Beto");
    assert.ok(beto);
    for (let i = 0; i < 30; i++) {
      const current = playerOf(match, beto.playerId);
      if (!current.alive) break;
      must(match.carve({ x: current.x, y: current.y + R + 40, radius: 100 }));
    }

    const s = stateOf(match);
    assert.deepEqual(s.winner, { type: "TEAM", team: "RED" });
    assert.equal(s.turnPhase, "ENDED");
    assert.equal(clock.pending, 0, "timer do turno cancelado");
    assert.ok(events.some((e) => e.type === "ended"));
  });

  it("resolveWinner: empate, time, jogador individual e partida em andamento", () => {
    const draw: MatchWinner = { type: "DRAW" };
    assert.deepEqual(resolveWinner([mkPlayer("a", "RED", false), mkPlayer("b", "BLUE", false)], "2v2"), draw);
    assert.deepEqual(resolveWinner([mkPlayer("a", null, false), mkPlayer("b", null, false)], "ffa"), draw);
    assert.deepEqual(resolveWinner([mkPlayer("a", "RED", true), mkPlayer("b", "BLUE", false)], "2v2"), {
      type: "TEAM",
      team: "RED",
    });
    assert.deepEqual(resolveWinner([mkPlayer("a", null, true), mkPlayer("b", null, false)], "ffa"), {
      type: "PLAYER",
      playerId: "a",
      nickname: "a",
    });
    assert.equal(resolveWinner([mkPlayer("a", "RED", true), mkPlayer("b", "BLUE", true)], "2v2"), null);
    assert.equal(resolveWinner([mkPlayer("a", null, true), mkPlayer("b", null, true)], "ffa"), null);
  });

  it("sala em FINISHED mantém a partida; voltar ao lobby limpa tudo", () => {
    const { room, match, clock } = setup(["Ana", "Beto"]);
    must(room.finishMatch());
    match.sync(room.getState());
    assert.equal(room.getState().phase, "FINISHED");
    assert.equal(match.isActive(), true, "a partida ainda existe para mostrar o resultado");
    assert.match(errorText(room.join("s8", { playerId: "acc-s8", nickname: "Caio" })), /Partida em andamento/);

    must(room.returnToLobby("s0"));
    match.sync(room.getState());
    assert.equal(match.isActive(), false);
    assert.equal(clock.pending, 0);
  });

  it("o relógio falso só dispara timers agendados: sem timers após voltar ao lobby", () => {
    const { room, match, clock } = setup(["Ana", "Beto"]);
    must(room.returnToLobby("s0"));
    match.sync(room.getState());
    clock.advance(60_000);
    assert.equal(match.isActive(), false);
  });
});

describe("Animação de preparação", () => {
  it("só publica mudanças do jogador da vez e encerra a pose no disparo", () => {
    const { match } = setup(["Ana", "Beto"]);
    const id = activeId(match);
    const other = stateOf(match).players.find((p) => p.playerId !== id)!;
    const events: MatchEvent[] = [];
    match.onEvent((e) => events.push(e));
    match.setCharging(other.playerId, true);
    match.setCharging(id, "true");
    assert.equal(events.length, 0);
    match.setCharging(id, true);
    match.setCharging(id, true);
    assert.equal(events.length, 1);
    assert.equal(events[0].type, "playerUpdated");
    assert.equal(playerOf(match, id).charging, true);
    match.setCharging(id, false);
    assert.ok(!playerOf(match, id).charging);
    match.setCharging(id, true);
    must(match.fire(id, { power: 30 }));
    match.setCharging(id, true);
    assert.ok(!playerOf(match, id).charging);
  });

  it("limpa a pose na troca de turno e na desconexão", () => {
    const { match, room, seats } = setup(["Ana", "Beto"]);
    const first = activeId(match);
    match.setCharging(first, true);
    must(match.passTurn(first));
    assert.ok(!playerOf(match, first).charging);
    const next = activeId(match);
    match.setCharging(next, true);
    room.handleDisconnect(seatOf(seats, next).socketId);
    match.sync(room.getState());
    assert.ok(!playerOf(match, next).charging);
  });
});
