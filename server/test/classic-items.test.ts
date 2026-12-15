import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DAMAGE_RADIUS,
  EXPLOSION_SETTLE_MS,
  ICE_FROZEN_TURNS,
  INVISIBLE_TURNS,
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

const must = (r: Outcome): void => {
  if (!r.ok) throw new Error(`esperava sucesso: ${r.error}`);
};

function setup(nicknames: string[], mode: GameMode = "2v2", mapId: MapId = "meadow") {
  const room = new RoomManager({
    maxPlayers: 4,
    adminAuth: new AdminAuth(PASSWORD, new FailureRateLimiter({ maxFailures: 5, windowMs: 60_000, now: () => Date.now() })),
    reconnectGraceMs: 15_000,
    scheduler: noopScheduler,
  });
  const clock = new FakeClock();
  const match = new MatchManager({ clock, random: () => 0.5 });
  const events: MatchEvent[] = [];
  match.onEvent((e) => events.push(e));
  nicknames.forEach((nick, i) => {
    const sid = `s${i}`;
    must(room.join(sid, { playerId: `acc-${i}`, nickname: nick }));
    if (i === 0) {
      must(room.authenticateAdmin(sid, PASSWORD, "test-ip"));
      must(room.updateConfig(sid, { mode, mapId, windEnabled: true }));
    }
  });
  for (let i = 0; i < nicknames.length; i++) must(room.setReady(`s${i}`, true));
  must(room.startMatch("s0"));
  must(match.start(room.getState()));
  return { match, clock, events, ids: nicknames.map((_, i) => `acc-${i}`) };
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

/** Ajusta direto o contador de congelamento (teste de regra de borda, sem passar por um tiro). */
function setFrozen(match: MatchManager, id: string, turns: number): void {
  const internal = match as unknown as { active: { players: MatchPlayerState[] } };
  internal.active.players.find((p) => p.playerId === id)!.frozenTurns = turns;
}

/** Mira e força que fazem o projétil cair a até `maxDist` do alvo (não sai do mapa). */
function findImpactNear(match: MatchManager, shooterId: string, targetId: string, mapId: MapId, maxDist: number) {
  const state = stateOf(match);
  const mask = generateTerrainMask(mapId);
  for (const c of state.craters) carveCrater(mask, c);
  const me = playerOf(match, shooterId);
  const target = playerOf(match, targetId);
  const players = state.players.map((p) => ({ playerId: p.playerId, x: p.x, y: p.y, alive: p.alive }));
  for (let angle = me.minAimAngle; angle <= me.maxAimAngle; angle += 1) {
    for (let power = 10; power <= 100; power += 2) {
      const sim = simulateShot({
        mask,
        shooter: { playerId: me.playerId, x: me.x, y: me.y, facing: me.facing },
        players,
        angle,
        power,
        wind: state.wind,
      });
      if (sim.impact.type === "OUT_OF_BOUNDS") continue;
      if (Math.hypot(sim.impact.x - target.x, sim.impact.y - target.y) <= maxDist) return { angle, power };
    }
  }
  return null;
}

/** Acha um disparo que atinge o alvo com o projétil no corpo (mesma busca de items.test). */
function findHit(match: MatchManager, shooterId: string, targetId: string, mapId: MapId) {
  const state = stateOf(match);
  const mask = generateTerrainMask(mapId);
  for (const c of state.craters) carveCrater(mask, c);
  const me = playerOf(match, shooterId);
  const target = playerOf(match, targetId);
  const players = state.players.map((p) => ({ playerId: p.playerId, x: p.x, y: p.y, alive: p.alive }));
  for (let angle = me.minAimAngle; angle <= me.maxAimAngle; angle += 1) {
    for (let power = 10; power <= 100; power += 2) {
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
  throw new Error("sem disparo que acerte o alvo");
}

/** Dispara e deixa a explosão terminar. */
function fireAndSettle(
  ctx: { match: MatchManager; clock: FakeClock; events: MatchEvent[] },
  shooterId: string,
  shot: { angle: number; power: number },
) {
  must(ctx.match.fire(shooterId, shot));
  const payload = lastShot(ctx.events);
  ctx.clock.advance(payload.totalDurationMs + EXPLOSION_SETTLE_MS);
  return payload;
}

/** Passa a vez de quem estiver jogando até `id` ser o jogador da vez. */
function passUntil(match: MatchManager, id: string) {
  for (let i = 0; i < 30 && stateOf(match).activePlayerId !== id; i++) {
    must(match.passTurn(stateOf(match).activePlayerId!));
  }
  if (stateOf(match).activePlayerId !== id) throw new Error(`${id} não voltou a jogar`);
}

describe("Gelo: armar, custo e exclusividade", () => {
  it("armar o Gelo cobra 50 de energia e não gasta carga; desarmar devolve a energia", () => {
    const { match, ids } = setup(["Ana", "Beto"]);
    const [ana] = ids;
    must(match.toggleOrUseItem(ana, "ice"));
    assert.deepEqual(playerOf(match, ana).armedItems, ["ice"]);
    assert.equal(playerOf(match, ana).moveEnergy, 50);
    assert.equal(playerOf(match, ana).items.ice, 1);

    must(match.toggleOrUseItem(ana, "ice"));
    assert.deepEqual(playerOf(match, ana).armedItems, []);
    assert.equal(playerOf(match, ana).moveEnergy, 100);
  });

  it("o Gelo não combina com o Avião: armar um desarma o outro e a energia acompanha a troca", () => {
    const { match, ids } = setup(["Ana", "Beto"]);
    const [ana] = ids;
    must(match.toggleOrUseItem(ana, "ice"));
    must(match.toggleOrUseItem(ana, "teleport"));
    assert.deepEqual(playerOf(match, ana).armedItems, ["teleport"]);
    assert.equal(playerOf(match, ana).moveEnergy, 40); // 100 - 60 do Avião

    must(match.toggleOrUseItem(ana, "ice"));
    assert.deepEqual(playerOf(match, ana).armedItems, ["ice"]);
    assert.equal(playerOf(match, ana).moveEnergy, 50); // devolveu 60 e cobrou 50
  });

  it("o Gelo não combina com o Power: com Gelo armado o Power é recusado", () => {
    const { match, ids } = setup(["Ana", "Beto"]);
    const [ana] = ids;
    must(match.toggleOrUseItem(ana, "ice"));
    assert.equal(match.activatePower(ana).ok, false);
  });
});

describe("Gelo: disparo e congelamento de 2 turnos", () => {
  it("não causa dano nem cratera, não carrega o Power e congela o inimigo perto do impacto por 2 turnos", () => {
    const ctx = setup(["Ana", "Beto"]);
    const [ana, beto] = ctx.ids;
    const aim = findImpactNear(ctx.match, ana, beto, "meadow", 40);
    assert.ok(aim, "precisa existir um disparo caindo perto do Beto");

    must(ctx.match.toggleOrUseItem(ana, "ice"));
    const shot = fireAndSettle(ctx, ana, aim);

    assert.equal(shot.isIceShot, true);
    assert.equal(shot.projectiles[0].kind, "ice");
    assert.equal(shot.projectiles[0].crater, null);
    assert.deepEqual(shot.projectiles[0].damages, []);
    assert.equal(stateOf(ctx.match).craters.length, 0);
    assert.equal(playerOf(ctx.match, ana).powerCharges, 0);
    assert.equal(playerOf(ctx.match, beto).hp, playerOf(ctx.match, beto).maxHp);
    assert.equal(shot.playersFinal.find((p) => p.playerId === beto)!.frozenTurns, ICE_FROZEN_TURNS);
  });

  it("1v1 sem dano: B perde o 1º e o 2º turno, e na vez seguinte joga normalmente", () => {
    const ctx = setup(["Ana", "Beto"]);
    const [ana, beto] = ctx.ids;
    const aim = findImpactNear(ctx.match, ana, beto, "meadow", 40);
    assert.ok(aim);

    must(ctx.match.toggleOrUseItem(ana, "ice"));
    fireAndSettle(ctx, ana, aim);
    // 1º turno perdido pelo Beto: Ana ganha um turno livre.
    assert.equal(playerOf(ctx.match, beto).frozenTurns, 1);
    assert.equal(stateOf(ctx.match).activePlayerId, ana);

    must(ctx.match.passTurn(ana)); // Ana não dá dano: Beto perde o 2º turno
    assert.equal(playerOf(ctx.match, beto).frozenTurns, 0);
    assert.ok(stateOf(ctx.match).notices.includes("Beto perdeu o 2º turno e descongelou!"));
    assert.equal(stateOf(ctx.match).activePlayerId, ana, "Ana ganha o 2º turno livre");

    // Com a fórmula de atraso (+350 acumulado no congelado), Ana ainda pode jogar outras vezes
    // até o atraso de Beto ser alcançado. O teste só garante que Beto volta a jogar sem travar.
    passUntil(ctx.match, beto);
    assert.equal(playerOf(ctx.match, beto).frozenTurns, 0);
  });

  it("quebra antecipada: dano > 0 em um congelado zera o contador no impacto e avisa", () => {
    const ctx = setup(["Ana", "Beto"]);
    const [ana, beto] = ctx.ids;
    const freeze = findImpactNear(ctx.match, ana, beto, "meadow", 40);
    assert.ok(freeze);
    must(ctx.match.toggleOrUseItem(ana, "ice"));
    fireAndSettle(ctx, ana, freeze);
    assert.equal(playerOf(ctx.match, beto).frozenTurns, 1);

    // Ana tem a vez livre: acerta Beto com dano.
    const hit = findImpactNear(ctx.match, ana, beto, "meadow", DAMAGE_RADIUS - 1);
    assert.ok(hit, "precisa existir um disparo que cause dano no Beto");
    const before = playerOf(ctx.match, beto).hp;
    const shot = fireAndSettle(ctx, ana, hit);

    assert.ok(playerOf(ctx.match, beto).hp < before, "o disparo precisa causar dano");
    assert.equal(shot.playersFinal.find((p) => p.playerId === beto)!.frozenTurns, 0);
    assert.ok(stateOf(ctx.match).notices.includes("O gelo de Beto quebrou!"));
  });

  it("quebra com 2 turnos restantes: o contador vai a 0 no mesmo impacto", () => {
    const ctx = setup(["Ana", "Beto"]);
    const [ana, beto] = ctx.ids;
    setFrozen(ctx.match, beto, ICE_FROZEN_TURNS);
    const hit = findImpactNear(ctx.match, ana, beto, "meadow", DAMAGE_RADIUS - 1);
    assert.ok(hit);
    fireAndSettle(ctx, ana, hit);
    assert.equal(playerOf(ctx.match, beto).frozenTurns, 0);
  });
});

describe("Gelo: guarda contra travamento", () => {
  it("se todos os vivos estão congelados, o menor contador desce de todos e a partida segue", () => {
    const ctx = setup(["Ana", "Beto"]);
    const [ana, beto] = ctx.ids;
    setFrozen(ctx.match, ana, ICE_FROZEN_TURNS);
    setFrozen(ctx.match, beto, ICE_FROZEN_TURNS);

    must(ctx.match.passTurn(ana));
    const state = stateOf(ctx.match);
    assert.ok(state.activePlayerId, "alguém tem que jogar");
    assert.equal(playerOf(ctx.match, state.activePlayerId!).frozenTurns, 0);
  });

  it("com contadores 2 e 1, quem ficou em 0 joga e a partida não trava", () => {
    const ctx = setup(["Ana", "Beto"]);
    const [ana, beto] = ctx.ids;
    setFrozen(ctx.match, ana, ICE_FROZEN_TURNS);
    setFrozen(ctx.match, beto, 1);

    must(ctx.match.passTurn(ana));
    assert.equal(stateOf(ctx.match).activePlayerId, beto);
    assert.equal(playerOf(ctx.match, beto).frozenTurns, 0);
  });
});

describe("Invisibilidade", () => {
  it("custa 40 de energia e 1 carga, não encerra o turno e dura 2 turnos", () => {
    const { match, ids } = setup(["Ana", "Beto"]);
    const [ana] = ids;
    must(match.toggleOrUseItem(ana, "invisible"));
    const p = playerOf(match, ana);
    assert.equal(p.moveEnergy, 60);
    assert.equal(p.items.invisible, 0);
    assert.equal(p.invisibleTurns, INVISIBLE_TURNS);
    assert.equal(stateOf(match).activePlayerId, ana);
  });

  it("não pode ser ativada de novo enquanto está invisível", () => {
    const { match, ids } = setup(["Ana", "Beto"]);
    const [ana] = ids;
    must(match.toggleOrUseItem(ana, "invisible"));
    const again = match.toggleOrUseItem(ana, "invisible");
    assert.equal(again.ok, false);
    assert.equal(!again.ok && again.error, "Você já está invisível.");
  });

  it("perde um turno de invisibilidade a cada turno completo de quem a usou", () => {
    const { match, ids } = setup(["Ana", "Beto"]);
    const [ana, beto] = ids;
    must(match.toggleOrUseItem(ana, "invisible"));
    must(match.passTurn(ana));
    assert.equal(playerOf(match, ana).invisibleTurns, 1);

    passUntil(match, beto);
    passUntil(match, ana);
    must(match.passTurn(ana));
    assert.equal(playerOf(match, ana).invisibleTurns, 0);
  });

  it("levar dano de um inimigo revela o invisível", () => {
    const ctx = setup(["Ana", "Beto"]);
    const [ana, beto] = ctx.ids;
    must(ctx.match.toggleOrUseItem(ana, "invisible"));
    must(ctx.match.passTurn(ana));
    passUntil(ctx.match, beto);

    const hit = findHit(ctx.match, beto, ana, "meadow");
    fireAndSettle(ctx, beto, hit);
    assert.equal(playerOf(ctx.match, ana).invisibleTurns, 0);
  });
});
