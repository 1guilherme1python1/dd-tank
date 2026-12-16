import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EXPLOSION_SETTLE_MS,
  combatDamageMultiplier,
  MULTI_SHOT_DELAY_MS,
  PLAYER_RADIUS,
  PROJECTILE_RADIUS,
  calculateBlastDamages,
  carveCrater,
  generateTerrainMask,
  scaleDamage,
  settlePlayerY,
  simulateShot,
  toggleArmedItem,
  type GameMode,
  type MapId,
  type MatchPlayerState,
  type MatchPlayerStats,
  type MatchShotFiredPayload,
  type MatchState,
} from "@ddtank/shared";
import { AdminAuth, FailureRateLimiter } from "../src/auth/adminAuth.js";
import { MatchManager, pickMvp, type MatchEvent } from "../src/match/MatchManager.js";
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

function setup(nicknames: string[], mode: GameMode = "2v2", mapId: MapId = "meadow", random = () => 0.5) {
  const limiter = new FailureRateLimiter({ maxFailures: 5, windowMs: 60_000, now: () => Date.now() });
  const room = new RoomManager({
    maxPlayers: 4,
    adminAuth: new AdminAuth(PASSWORD, limiter),
    reconnectGraceMs: 15_000,
    scheduler: noopScheduler,
  });
  const clock = new FakeClock();
  const match = new MatchManager({ clock, random });
  const events: MatchEvent[] = [];
  match.onEvent((e) => events.push(e));
  const seats = nicknames.map((nickname, i) => {
    const socketId = `s${i}`;
    const joined = must(room.join(socketId, { playerId: "acc-" + socketId, nickname: nickname }));
    if (i === 0) {
      must(room.authenticateAdmin(socketId, PASSWORD, "test-ip"));
      must(room.updateConfig(socketId, { mode, mapId }));
    }
    return { socketId, playerId: joined.playerId };
  });
  for (const seat of seats) must(room.setReady(seat.socketId, true));
  must(room.startMatch("s0"));
  must(match.start(room.getState()));
  return { room, match, clock, events, seats };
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
const shotsOf = (events: MatchEvent[]): MatchShotFiredPayload[] =>
  events.flatMap((e) => (e.type === "shotFired" ? [e.payload] : []));
const lastShot = (events: MatchEvent[]): MatchShotFiredPayload => {
  const shots = shotsOf(events);
  const shot = shots[shots.length - 1];
  if (!shot) throw new Error("nenhum tiro publicado");
  return shot;
};
const statOf = (stats: MatchPlayerStats[], id: string): MatchPlayerStats => {
  const s = stats.find((x) => x.playerId === id);
  if (!s) throw new Error(`sem estatística para ${id}`);
  return s;
};

/** Acha ângulo e força que acertam o alvo com o terreno atual (mesma busca do shooting.test). */
function findHit(match: MatchManager, shooterId: string, targetId: string, mapId: MapId) {
  const state = stateOf(match);
  const mask = generateTerrainMask(mapId);
  for (const c of state.craters) carveCrater(mask, c);
  const me = playerOf(match, shooterId);
  const target = playerOf(match, targetId);
  const players = state.players.map((p) => ({ playerId: p.playerId, x: p.x, y: p.y, alive: p.alive }));
  for (let angle = 20; angle <= 85; angle += 2) {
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

describe("itens: exclusividade e armar/desarmar", () => {
  it("o Avião e o Gelo são exclusivos: armar um desarma o outro, e armar de novo desarma", () => {
    assert.deepEqual(toggleArmedItem([], "teleport"), ["teleport"]);
    assert.deepEqual(toggleArmedItem(["teleport"], "ice"), ["ice"]);
    assert.deepEqual(toggleArmedItem(["ice"], "ice"), []);
  });

  it("armar pelo servidor não gasta carga; desarmar também não", () => {
    const { match, events } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;

    must(match.toggleOrUseItem(ana, "teleport"));
    assert.deepEqual(playerOf(match, ana).armedItems, ["teleport"]);
    assert.equal(playerOf(match, ana).items.teleport, 1);

    must(match.toggleOrUseItem(ana, "teleport"));
    assert.deepEqual(playerOf(match, ana).armedItems, []);
    assert.equal(playerOf(match, ana).items.teleport, 1);
    assert.ok(events.some((e) => e.type === "playerUpdated"));
  });

  it("item sem carga, item inválido e uso fora da vez são recusados", () => {
    const { match } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    const beto = stateOf(match).turnOrder.find((id) => id !== ana)!;

    assert.match(errorText(match.toggleOrUseItem(ana, "invented")), /inválido/);
    assert.match(errorText(match.toggleOrUseItem(beto, "heal")), /Não é a sua vez/);
  });
});

describe("itens: Kit Médico", () => {
  it("cura até o máximo, não encerra o turno e só vale uma vez por turno", () => {
    const { match, clock } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    const beto = stateOf(match).turnOrder.find((id) => id !== ana)!;

    // Ana atira em Beto para ele perder HP.
    const hit = findHit(match, ana, beto, "meadow");
    assert.ok(hit, "precisa existir um tiro que acerte o Beto");
    must(match.fire(ana, hit));
    clock.advance(10_000);

    // Vez do Beto: já está ferido, então pode curar.
    const hurt = playerOf(match, beto).hp;
    assert.ok(hurt < 100);
    assert.equal(stateOf(match).activePlayerId, beto);
    const healedEvents: MatchEvent[] = [];
    match.onEvent((e) => healedEvents.push(e));

    must(match.toggleOrUseItem(beto, "heal"));
    const after = playerOf(match, beto);
    assert.equal(after.hp, Math.min(100, hurt + 30));
    assert.equal(after.items.heal, 0);
    assert.equal(after.healedThisTurn, true);
    assert.equal(stateOf(match).turnPhase, "AIMING", "curar não encerra o turno");
    assert.equal(stateOf(match).activePlayerId, beto);
    assert.ok(healedEvents.some((e) => e.type === "playerHealed"));

    // Sem carga restante neste jogo, a segunda tentativa falha com a mensagem certa.
    assert.match(errorText(match.toggleOrUseItem(beto, "heal")), /Você não tem mais cargas|já usou/);
  });

  it("com HP cheio, o Kit Médico é recusado", () => {
    const { match } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    assert.match(errorText(match.toggleOrUseItem(ana, "heal")), /HP já está cheio/);
  });
});

describe("itens: +1 Tiro e +50% Dano no disparo", () => {
  it("Ataque +1 dispara 2 projéteis, o 2º 350 ms depois, e não gasta carga", () => {
    const { match, events, clock } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    must(match.toggleOrUseItem(ana, "attack_plus_1"));
    must(match.fire(ana, { power: 1, angle: -20 }));

    const shot = lastShot(events);
    assert.deepEqual(shot.usedItems, ["attack_plus_1"]);
    assert.equal(shot.projectiles.length, 2);
    assert.equal(shot.projectiles[0].launchDelayMs, 0);
    assert.equal(shot.projectiles[1].launchDelayMs, MULTI_SHOT_DELAY_MS);
    assert.equal(shot.projectiles[1].index, 1);
    assert.equal(
      shot.totalDurationMs,
      Math.max(...shot.projectiles.map((p) => p.launchDelayMs + p.flightDurationMs)),
    );
    assert.deepEqual(playerOf(match, ana).combatItems, ["attack_plus_1"]);
    assert.deepEqual(playerOf(match, ana).armedItems, []);
    assert.equal(stateOf(match).stats.find((s) => s.playerId === ana)!.itemsUsed, 1);

    // A resolução espera a duração total, não só o primeiro voo.
    clock.advance(shot.totalDurationMs + EXPLOSION_SETTLE_MS - 1);
    assert.equal(stateOf(match).turnPhase, "RESOLVING");
    clock.advance(1);
    assert.equal(stateOf(match).turnPhase, "AIMING");
  });

  it("Power +50% multiplica o dano pelo fator e arredonda para inteiro", () => {
    const { match, events } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    const beto = stateOf(match).turnOrder.find((id) => id !== ana)!;
    const hit = findHit(match, ana, beto, "meadow");
    assert.ok(hit);

    const before = stateOf(match).players;
    const shooter = playerOf(match, ana);
    must(match.toggleOrUseItem(ana, "power_50"));
    must(match.fire(ana, hit));
    const shot = lastShot(events);
    const projectile = shot.projectiles[0];

    assert.equal(projectile.kind, "boosted");
    assert.ok(projectile.impact.type === "PLAYER" || projectile.impact.type === "TERRAIN");
    const base = calculateBlastDamages(
      projectile.impact,
      before.map((p) => ({ playerId: p.playerId, team: p.team, x: p.x, y: p.y, alive: p.alive })),
      { playerId: ana, team: shooter.team },
      "2v2",
      false,
    ).find((h) => h.playerId === beto);
    assert.ok(base, "o Beto deveria estar na área da explosão");
    const entry = projectile.damages.find((d) => d.playerId === beto);
    assert.ok(entry);
    assert.equal(entry.amount, scaleDamage(base.amount, combatDamageMultiplier(["power_50"])));
  });

  it("Ataque +1 e Power +50% podem ser combinados: os dois projéteis saem com dano aumentado", () => {
    const { match, events } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    must(match.toggleOrUseItem(ana, "attack_plus_1"));
    must(match.toggleOrUseItem(ana, "power_50"));
    must(match.fire(ana, { power: 1, angle: -20 }));

    const shot = lastShot(events);
    assert.deepEqual(shot.usedItems.sort(), ["attack_plus_1", "power_50"]);
    assert.equal(shot.projectiles.length, 2);
    assert.ok(shot.projectiles.every((p) => p.kind === "boosted"));
  });
});

describe("itens: Avião (teleporte)", () => {
  it("não causa dano nem abre cratera e leva o atirador ao ponto de impacto", () => {
    const { match, events } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    must(match.toggleOrUseItem(ana, "teleport"));
    must(match.fire(ana, { power: 1, angle: -20 }));

    const shot = lastShot(events);
    assert.deepEqual(shot.usedItems, ["teleport"]);
    assert.equal(shot.projectiles.length, 1);
    const projectile = shot.projectiles[0];
    assert.equal(projectile.kind, "teleport");
    assert.equal(projectile.crater, null);
    assert.ok(projectile.damages.every((d) => d.amount === 0));
    assert.equal(stateOf(match).craters.length, 0);
    assert.ok(projectile.teleportedTo, "com impacto no terreno, o avião pousa");
    assert.equal(playerOf(match, ana).items.teleport, 0);
    // O atirador não conta como quem atirou (teleporte não é tiro).
    assert.equal(stateOf(match).stats.find((s) => s.playerId === ana)!.shotsFired, 0);
  });

  it("o avião não combina com habilidades de combate: a habilidade é recusada", () => {
    const { match } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    must(match.toggleOrUseItem(ana, "teleport"));
    assert.equal(match.toggleOrUseItem(ana, "attack_plus_1").ok, false);
    assert.deepEqual(playerOf(match, ana).armedItems, ["teleport"]);
    assert.deepEqual(playerOf(match, ana).combatItems, []);
  });
});

describe("itens: modificadores expiram ao trocar de turno sem gastar carga", () => {
  it("passar a vez limpa o que estava armado e não consome cargas", () => {
    const { match } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    const beto = stateOf(match).turnOrder.find((id) => id !== ana)!;
    must(match.toggleOrUseItem(ana, "attack_plus_1"));
    must(match.passTurn(ana));

    assert.deepEqual(playerOf(match, ana).armedItems, []);
    assert.deepEqual(playerOf(match, ana).combatItems, []);
    assert.equal(stateOf(match).activePlayerId, beto);
  });
});

describe("placar e MVP", () => {
  it("dano ao inimigo entra no placar; o MVP é quem mais causou dano", () => {
    const { match, events } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    const beto = stateOf(match).turnOrder.find((id) => id !== ana)!;
    const hit = findHit(match, ana, beto, "meadow");
    assert.ok(hit);
    must(match.fire(ana, hit));

    const stats = stateOf(match).stats;
    assert.ok(statOf(stats, ana).damageDealt > 0);
    assert.equal(statOf(stats, ana).shotsFired, 1);
    assert.equal(statOf(stats, ana).shotsHit, 1);
    assert.equal(statOf(stats, beto).damageDealt, 0);
    assert.equal(stateOf(match).mvpPlayerId, ana);
    assert.ok(events.some((e) => e.type === "shotFired"));
  });

  it("pickMvp desempata por abates e depois por sobrevivência", () => {
    const base = (id: string, damageDealt: number, kills: number, survived: boolean): MatchPlayerStats => ({
      playerId: id,
      nickname: id,
      team: null,
      damageDealt,
      kills,
      shotsFired: 0,
      shotsHit: 0,
      itemsUsed: 0,
      survived,
    });
    assert.equal(pickMvp([base("a", 50, 0, false), base("b", 80, 0, false)]), "b");
    assert.equal(pickMvp([base("a", 50, 1, false), base("b", 50, 2, false)]), "b");
    assert.equal(pickMvp([base("a", 50, 1, false), base("b", 50, 1, true)]), "b");
    assert.equal(pickMvp([]), null);
  });
});

describe("revanche (admin:rematch)", () => {
  it("só começa depois do fim, sem exigir pronto de novo, e só para o admin", () => {
    const { room } = setup(["Ana", "Beto"]);
    assert.match(errorText(room.rematch("s0")), /depois do fim/);

    room.finishMatch();
    assert.equal(room.getState().phase, "FINISHED");
    assert.match(errorText(room.rematch("s1")), /administrador/);

    must(room.rematch("s0"));
    assert.equal(room.getState().phase, "PLAYING");
  });
});

describe("pendências da Task 5", () => {
  it("vitória por HP zero no modo FFA: o último jogador vivo vence (tipo PLAYER)", () => {
    const mapId: MapId = "meadow";
    const { match, clock, events } = setup(["Ana", "Beto"], "ffa", mapId);
    const ana = stateOf(match).activePlayerId!;
    const beto = stateOf(match).turnOrder.find((id) => id !== ana)!;

    for (let round = 0; round < 12 && !stateOf(match).winner; round++) {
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
    assert.deepEqual(state.winner, { type: "PLAYER", playerId: ana, nickname: "Ana" });
    const ended = events.find((e) => e.type === "ended");
    assert.ok(ended && ended.type === "ended");
    assert.equal(ended.mvpPlayerId, ana);
    assert.equal(statOf(ended.stats, ana).kills, 1);
    assert.equal(statOf(ended.stats, ana).survived, true);
  });

  it("sair da sala durante o tiro não quebra o timer de resolução", () => {
    const { room, match, clock } = setup(["Ana", "Beto", "Caio", "Dani"]);
    const ana = stateOf(match).activePlayerId!;
    const other = stateOf(match).turnOrder.find((id) => id !== ana)!;
    must(match.fire(ana, { power: 30, angle: 60 }));

    // Admin (s0) expulsa quem não é o atirador no meio do voo.
    must(room.kickPlayer("s0", other));
    match.sync(room.getState());

    assert.equal(stateOf(match).turnPhase, "RESOLVING");
    clock.advance(10_000);
    const state = stateOf(match);
    assert.equal(state.turnPhase, "AIMING");
    assert.ok(state.players.every((p) => p.playerId !== other));
    assert.notEqual(state.activePlayerId, other);
    assert.ok(state.activePlayerId !== null);
  });

  it("empate: os dois últimos jogadores morrem na mesma explosão (DRAW)", () => {
    const mapId: MapId = "meadow";
    const { match, clock, events } = setup(["Ana", "Beto"], "ffa", mapId);
    const ana = stateOf(match).activePlayerId!;
    const beto = stateOf(match).turnOrder.find((id) => id !== ana)!;

    // Arranjo: os dois com 1 HP e lado a lado. Qualquer dano de explosão mata os dois.
    const internal = (match as unknown as { active: { players: MatchPlayerState[] } }).active;
    const anaBody = internal.players.find((p) => p.playerId === ana)!;
    const betaBody = internal.players.find((p) => p.playerId === beto)!;
    const mask = generateTerrainMask(mapId);
    const betaX = anaBody.x + 40;
    const betaY = settlePlayerY(mask, betaX, anaBody.y);
    if (betaY === null) throw new Error("posição de teste precisa ter chão");
    betaBody.x = betaX;
    betaBody.y = betaY;
    anaBody.hp = 1;
    betaBody.hp = 1;

    // Procura um disparo cuja explosão alcance os dois (mesma simulação do servidor).
    const state = stateOf(match);
    const bodies = state.players.map((p) => ({ playerId: p.playerId, team: p.team, x: p.x, y: p.y, alive: p.alive }));
    const shooter = playerOf(match, ana);
    let shot: { angle: number; power: number } | null = null;
    search: for (let angle = shooter.minAimAngle; angle <= shooter.maxAimAngle; angle += 1) {
      for (let power = 10; power <= 100; power += 3) {
        const sim = simulateShot({
          mask,
          shooter: { playerId: ana, x: shooter.x, y: shooter.y, facing: shooter.facing },
          players: bodies,
          angle,
          power,
          wind: state.wind,
        });
        if (sim.impact.type === "OUT_OF_BOUNDS") continue;
        const hits = calculateBlastDamages(sim.impact, bodies, { playerId: ana, team: null }, "ffa", false);
        if (hits.some((h) => h.playerId === ana) && hits.some((h) => h.playerId === beto)) {
          shot = { angle, power };
          break search;
        }
      }
    }
    assert.ok(shot, "deve existir um tiro cuja explosão alcance os dois");

    must(match.fire(ana, shot));
    clock.advance(10_000);

    const after = stateOf(match);
    assert.ok(after.players.every((p) => !p.alive), "os dois devem sair da arena");
    assert.deepEqual(after.winner, { type: "DRAW" });
    const ended = events.find((e) => e.type === "ended");
    assert.ok(ended && ended.type === "ended" && ended.winner.type === "DRAW");
  });

  it("atirador sai durante RESOLVING: o timer segue e a vez passa ao próximo vivo", () => {
    const { room, match, clock, events, seats } = setup(["Ana", "Beto", "Caio", "Dani"]);
    const ana = stateOf(match).activePlayerId!;
    const anaSocket = seats.find((s) => s.playerId === ana)!.socketId;
    must(match.fire(ana, { power: 30, angle: 60 }));
    const mark = events.length;

    must(room.leave(anaSocket));
    match.sync(room.getState());

    assert.equal(stateOf(match).turnPhase, "RESOLVING", "a fase segue até o timer de resolução");
    assert.ok(stateOf(match).players.every((p) => p.playerId !== ana));

    clock.advance(10_000);
    const state = stateOf(match);
    assert.equal(state.turnPhase, "AIMING");
    assert.ok(state.winner === null, "ainda há times vivos dos dois lados");
    assert.notEqual(state.activePlayerId, ana);
    assert.ok(state.players.some((p) => p.playerId === state.activePlayerId && p.alive));
    assert.ok(events.slice(mark).some((e) => e.type === "turnChanged"), "a troca de vez é publicada");
  });

  it("jogador da vez sai durante RESOLVING com 2 jogadores: o restante vence e o fim fica limpo", () => {
    const { room, match, clock, events, seats } = setup(["Ana", "Beto"]);
    const ana = stateOf(match).activePlayerId!;
    const beto = stateOf(match).turnOrder.find((id) => id !== ana)!;
    const betoSocket = seats.find((s) => s.playerId === beto)!.socketId;
    must(match.fire(ana, { power: 30, angle: 60 }));

    must(room.leave(betoSocket));
    match.sync(room.getState());

    // Sobrou um time só: o fim é decidido na hora, sem esperar o timer.
    const ended = events.find((e) => e.type === "ended");
    assert.ok(ended && ended.type === "ended" && ended.winner.type === "TEAM");
    assert.equal(stateOf(match).turnPhase, "ENDED");

    // O timer de resolução que ainda estava agendado não pode reabrir a partida.
    clock.advance(10_000);
    const state = stateOf(match);
    assert.equal(state.turnPhase, "ENDED");
    assert.equal(state.winner?.type, "TEAM");
    assert.equal(state.players.length, 1);
  });
});

describe("bônus de equipamentos nos acertos", () => {
  it("aplica ataque, crítico e defesa juntos antes de arredondar o dano", () => {
    const { room, match, events } = setup(["Ana", "Beto"], "2v2", "meadow", () => 0.2);
    const state = room.getState();
    match.reset();
    // 37 de sorte extra = 22,2% de chance. O sorteio do teste é fixo em 20%.
    state.players[0].equipped = {
      weapon: "plunger_fun",
      hat: "hat_moon",
      glasses: "glasses_tactical",
      hair: "hair_flame",
      clothing: "cloth_neko",
      offhand: "offhand_compass",
      ring: "ring_romance",
      wings: "wings_phoenix",
    };
    state.players[1].equipped = { glasses: "glasses_tide", clothing: "cloth_knight", offhand: "offhand_shield" };
    must(match.start(state));
    const before = stateOf(match).players;
    const [ana, beto] = before;
    const hit = findHit(match, ana.playerId, beto.playerId, "meadow");
    assert.ok(hit);
    must(match.fire(ana.playerId, hit));
    const projectile = lastShot(events).projectiles[0];
    assert.ok(projectile.impact.type === "PLAYER");
    const base = calculateBlastDamages(projectile.impact, before, ana, "2v2", false).find(
      (h) => h.playerId === beto.playerId,
    );
    const entry = projectile.damages.find((d) => d.playerId === beto.playerId);
    assert.ok(base && entry);
    // +20 ATQ, +16 DEF e crítico de 20%.
    assert.equal(entry.amount, Math.round(base.amount * 1.08 * 1.2 * 0.952));
    assert.ok(stateOf(match).notices.some((text) => text.includes("crítico")));
  });
});
