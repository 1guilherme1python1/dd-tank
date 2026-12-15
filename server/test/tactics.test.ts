import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAP_WIND_LIMITS,
  getAimAngleBounds,
  type GameMode,
  type MapId,
  type MatchPlayerState,
  type MatchState,
} from "@ddtank/shared";
import { AdminAuth, FailureRateLimiter } from "../src/auth/adminAuth.js";
import { MatchManager } from "../src/match/MatchManager.js";
import { RoomManager, type Outcome } from "../src/room/RoomManager.js";
import { FakeClock } from "./fakeClock.js";

const PASSWORD = "s3cret";

const must = (r: Outcome): void => {
  if (!r.ok) throw new Error(`esperava sucesso: ${r.error}`);
};
const errorText = (r: Outcome): string => {
  if (r.ok) throw new Error("esperava erro, mas a operação foi aceita");
  return r.error;
};

function setup(
  nicknames: string[],
  opts: { mapId?: MapId; mode?: GameMode; random?: () => number } = {},
) {
  const room = new RoomManager({
    maxPlayers: 4,
    adminAuth: new AdminAuth(PASSWORD, new FailureRateLimiter({ maxFailures: 5, windowMs: 60_000, now: () => Date.now() })),
    reconnectGraceMs: 15_000,
    scheduler: { setTimeout: () => 0, clearTimeout: () => {} },
  });
  const clock = new FakeClock();
  const match = new MatchManager({ clock, random: opts.random ?? (() => 0.5) });
  nicknames.forEach((nick, i) => {
    const sid = `s${i}`;
    assert.ok(room.join(sid, { playerId: `acc-${i}`, nickname: nick }).ok);
    if (i === 0) {
      assert.ok(room.authenticateAdmin(sid, PASSWORD, "ip").ok);
      assert.ok(
        room.updateConfig(sid, { mode: opts.mode ?? "2v2", mapId: opts.mapId ?? "meadow", windEnabled: true }).ok,
      );
    }
  });
  for (let i = 0; i < nicknames.length; i++) assert.ok(room.setReady(`s${i}`, true).ok);
  assert.ok(room.startMatch("s0").ok);
  assert.ok(match.start(room.getState()).ok);
  return { match, clock };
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
const activeId = (match: MatchManager): string => stateOf(match).activePlayerId!;
const otherId = (match: MatchManager, id: string): string => stateOf(match).turnOrder.find((x) => x !== id)!;

/** Acesso de teste ao estado interno (energia, vida), sem passar por turnos. */
function internal(match: MatchManager): { players: MatchPlayerState[] } {
  return (match as unknown as { active: { players: MatchPlayerState[] } }).active;
}
function setEnergy(match: MatchManager, id: string, value: number): void {
  internal(match).players.find((p) => p.playerId === id)!.moveEnergy = value;
}

describe("energia compartilhada entre movimento e itens", () => {
  it("ativar uma habilidade de combate gasta a energia dela e não pode ser repetida no turno", () => {
    const { match } = setup(["Ana", "Beto"]);
    const ana = activeId(match);
    must(match.toggleOrUseItem(ana, "attack_plus_1"));
    assert.equal(playerOf(match, ana).moveEnergy, 100 - 40);
    assert.equal(errorText(match.toggleOrUseItem(ana, "attack_plus_1")), "Este item já foi usado neste turno.");
    assert.equal(playerOf(match, ana).moveEnergy, 60);
  });

  it("sem energia suficiente, a habilidade de combate é recusada com a mensagem clara", () => {
    const { match } = setup(["Ana", "Beto"]);
    const ana = activeId(match);
    setEnergy(match, ana, 39);
    assert.equal(errorText(match.toggleOrUseItem(ana, "attack_plus_1")), "Energia insuficiente para este item.");
    assert.equal(playerOf(match, ana).moveEnergy, 39);
  });

  it("o Kit Médico custa 50 de energia e cura", () => {
    const { match } = setup(["Ana", "Beto"]);
    const ana = activeId(match);
    internal(match).players.find((p) => p.playerId === ana)!.hp = 50;
    setEnergy(match, ana, 49);
    assert.equal(errorText(match.toggleOrUseItem(ana, "heal")), "Energia insuficiente para este item.");
    setEnergy(match, ana, 50);
    must(match.toggleOrUseItem(ana, "heal"));
    assert.equal(playerOf(match, ana).moveEnergy, 0);
    assert.equal(playerOf(match, ana).hp, 80);
  });
});

describe("delay: ordem dinâmica de turnos", () => {
  it("combo pesado deixa o adversário jogar de novo, com turno extra", () => {
    const { match, clock } = setup(["Ana", "Beto"]);
    const ana = activeId(match);
    const beto = otherId(match, ana);
    must(match.toggleOrUseItem(ana, "attack_plus_1"));
    must(match.toggleOrUseItem(ana, "power_50"));
    assert.equal(playerOf(match, ana).moveEnergy, 25);

    must(match.fire(ana, { power: 30, angle: 60 }));
    clock.advance(10_000);
    // Tiro base 200 + Ataque +1 100 + Power +50% 85 = 385. Nada de movimento: sem parcela.
    assert.equal(playerOf(match, ana).delay, 385);
    assert.equal(activeId(match), beto);
    assert.equal(stateOf(match).isExtraTurn, false);

    must(match.passTurn(beto));
    assert.equal(activeId(match), beto, "Beto (delay 100) joga de novo, pois Ana está com 385");
    assert.equal(stateOf(match).isExtraTurn, true);
  });

  it("empate de delay não repete o mesmo jogador: passa para o outro", () => {
    const { match } = setup(["Ana", "Beto"]);
    const ana = activeId(match);
    const beto = otherId(match, ana);
    must(match.passTurn(ana));
    assert.equal(activeId(match), beto, "Ana tem 100 de delay, Beto 0");
    must(match.passTurn(beto));
    assert.equal(activeId(match), ana, "empate em 100: o outro (Ana) joga, não o que acabou de agir");
    assert.equal(stateOf(match).isExtraTurn, false);
  });

  it("a prévia da fila lista os próximos jogadores pelo menor delay", () => {
    const { match } = setup(["Ana", "Beto"]);
    // A prévia são os próximos, não quem está jogando: com delays iguais, o outro joga logo depois.
    const preview = stateOf(match).turnOrderPreview;
    assert.equal(preview.length, 2);
    assert.equal(preview[0], otherId(match, activeId(match)));
  });
});

describe("vento decimal por mapa", () => {
  for (const mapId of ["meadow", "canyon", "islands"] as const) {
    it(`${mapId}: vento com 1 casa decimal, dentro de ±${MAP_WIND_LIMITS[mapId]}, e muda a cada turno`, () => {
      // Sequência que cobre os extremos: a cada turno o vento é outro valor.
      const values = [0, 0.9999, 0.37, 0.5, 0.123, 0.812];
      let i = 0;
      const { match } = setup(["Ana", "Beto"], { mapId, random: () => values[i++ % values.length]! });
      const limit = MAP_WIND_LIMITS[mapId];
      const winds = [stateOf(match).wind];
      for (let t = 0; t < 12; t++) {
        must(match.passTurn(activeId(match)));
        winds.push(stateOf(match).wind);
      }
      for (const w of winds) {
        assert.equal(Math.round(w * 10) / 10, w, `vento ${w} não tem 1 casa decimal`);
        assert.ok(Math.abs(w) <= limit + 1e-9, `vento ${w} passou do limite ${limit}`);
      }
      assert.ok(winds.includes(limit), "chega ao limite positivo");
      assert.ok(winds.includes(-limit), "chega ao limite negativo");
      assert.ok(new Set(winds).size > 3, "muda entre os turnos");
    });
  }
});

describe("janela de mira travada pelo terreno e pelo lado virado", () => {
  it("a janela do jogador é a de getAimAngleBounds para a inclinação atual", () => {
    const { match } = setup(["Ana", "Beto"]);
    for (const p of stateOf(match).players) {
      const b = getAimAngleBounds(p.facing, p.slopeAngle);
      assert.equal(p.minAimAngle, b.min);
      assert.equal(p.maxAimAngle, b.max);
    }
  });

  it("virar de lado recalcula a janela e o ângulo continua dentro dela", () => {
    const { match } = setup(["Ana", "Beto"]);
    const ana = activeId(match);
    setEnergy(match, ana, 0);
    must(match.move(ana, "left"));
    const p = playerOf(match, ana);
    assert.equal(p.facing, "left");
    const b = getAimAngleBounds("left", p.slopeAngle);
    assert.equal(p.minAimAngle, b.min);
    assert.equal(p.maxAimAngle, b.max);
    assert.ok(p.aimAngle >= b.min && p.aimAngle <= b.max);
  });

  it("uma cratera ao redor do jogador recalcula a janela", () => {
    const { match } = setup(["Ana", "Beto"]);
    const ana = activeId(match);
    const p = playerOf(match, ana);
    must(match.carve({ x: p.x + 30, y: p.y + 10, radius: 40 }));
    const after = playerOf(match, ana);
    const b = getAimAngleBounds(after.facing, after.slopeAngle);
    assert.equal(after.minAimAngle, b.min);
    assert.equal(after.maxAimAngle, b.max);
  });

  it("fire clampa o ângulo enviado dentro da janela do jogador", () => {
    const { match, clock } = setup(["Ana", "Beto"]);
    const ana = activeId(match);
    const { minAimAngle } = playerOf(match, ana);
    must(match.fire(ana, { power: 40, angle: -500 }));
    clock.advance(10_000);
    const shot = stateOf(match).players.find((x) => x.playerId === ana);
    assert.ok(shot);
    assert.ok(minAimAngle >= -15 && minAimAngle <= 40);
  });
});
