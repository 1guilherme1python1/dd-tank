import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PLAYER_RADIUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  settlePlayerY,
  stepPlayerHorizontal,
  type Facing,
} from "@ddtank/shared";
import { AdminAuth, FailureRateLimiter } from "../src/auth/adminAuth.js";
import { MatchManager } from "../src/match/MatchManager.js";
import { RoomManager, type Outcome } from "../src/room/RoomManager.js";
import { FakeClock } from "./fakeClock.js";

/** Máscara sintética: pixel é sólido se py >= surface(px). surface devolve null onde não há terreno. */
function maskFrom(surface: (px: number) => number): Uint8Array {
  const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
  for (let px = 0; px < WORLD_WIDTH; px++) {
    const top = Math.round(surface(px));
    for (let py = Math.max(0, top); py < WORLD_HEIGHT; py++) mask[py * WORLD_WIDTH + px] = 1;
  }
  return mask;
}

const GROUND = 800;

/** Caminha para a direita (ou esquerda) até o limite de passos, parando quando não anda mais. */
function walk(mask: Uint8Array, x0: number, dir: Facing, maxSteps: number, ground = GROUND) {
  let x = x0;
  let y = settlePlayerY(mask, x0, ground - PLAYER_RADIUS - 40) ?? ground - PLAYER_RADIUS;
  let stuckAt = -1;
  for (let i = 0; i < maxSteps; i++) {
    const step = stepPlayerHorizontal(mask, x, y, dir);
    if (!step.moved) {
      stuckAt = i;
      break;
    }
    x = step.x;
    y = step.y;
  }
  return { x, y, stuckAt };
}

describe("caminhada: subida de rampas", () => {
  // Rampa de 120 px começando em x=200, depois chão plano.
  for (const deg of [30, 45, 55, 60, 63, 65]) {
    it(`sobe uma rampa de ${deg}° até o topo`, () => {
      const t = Math.tan((deg * Math.PI) / 180);
      const mask = maskFrom((px) => GROUND - t * Math.min(120, Math.max(0, px - 200)));
      const r = walk(mask, 180, "right", 400);
      assert.ok(r.x >= 330, `travou em x=${r.x.toFixed(1)} (${deg}°, parou no passo ${r.stuckAt})`);
    });
  }

  it("uma parede vertical de 40 px bloqueia o avanço", () => {
    const mask = maskFrom((px) => (px < 300 ? GROUND : GROUND - 40));
    const r = walk(mask, 250, "right", 200);
    assert.ok(r.x < 300, `atravessou a parede: x=${r.x.toFixed(1)}`);
  });
});

describe("caminhada: sair de uma cratera pela rampa", () => {
  // Vale em V: as laterais descem e sobem com a mesma inclinação, de x=300 a x=500.
  for (const deg of [40, 50]) {
    it(`desce um vale de laterais de ${deg}° e sai do outro lado`, () => {
      const t = Math.tan((deg * Math.PI) / 180);
      // Vale de 100 px de largura: fundo em x=400. Com 50° a profundidade passa de 119 px, então sobe o chão.
      const base = deg > 45 ? 700 : GROUND;
      const mask = maskFrom((px) => (px < 300 || px > 500 ? base : base + t * (100 - Math.abs(px - 400))));
      const r = walk(mask, 260, "right", 600, base);
      assert.ok(r.x >= 520, `não saiu do vale: x=${r.x.toFixed(1)} (parou no passo ${r.stuckAt})`);
    });
  }
});

/** Partida de duas pessoas, com a vez de Ana e o chão do mapa de teste. */
function setup() {
  const room = new RoomManager({
    maxPlayers: 4,
    adminAuth: new AdminAuth("pw", new FailureRateLimiter({ maxFailures: 5, windowMs: 60_000, now: () => Date.now() })),
    reconnectGraceMs: 15_000,
    scheduler: { setTimeout: () => 0, clearTimeout: () => {} },
  });
  const clock = new FakeClock();
  const match = new MatchManager({ clock, random: () => 0.5 });
  for (const [i, nick] of ["Ana", "Beto"].entries()) {
    const sid = `s${i}`;
    assert.ok(room.join(sid, { playerId: `acc-${i}`, nickname: nick }).ok);
    if (i === 0) {
      assert.ok(room.authenticateAdmin(sid, "pw", "ip").ok);
      assert.ok(room.updateConfig(sid, { mode: "2v2", mapId: "meadow" }).ok);
    }
  }
  for (const i of [0, 1]) assert.ok(room.setReady(`s${i}`, true).ok);
  assert.ok(room.startMatch("s0").ok);
  assert.ok(match.start(room.getState()).ok);
  const state = match.getState()!;
  return { match, clock, ana: state.activePlayerId! };
}

const must = (r: Outcome): void => {
  if (!r.ok) throw new Error(r.error);
};

describe("virar sem energia", () => {
  it("com energia zero, virar para o lado oposto muda o facing e não anda", () => {
    const { match, clock, ana } = setup();
    const before = match.getState()!.players.find((p) => p.playerId === ana)!;
    assert.equal(before.facing, "right");
    setEnergy(match, ana, 0);
    clock.advance(100);
    must(match.move(ana, "left"));
    const after = match.getState()!.players.find((p) => p.playerId === ana)!;
    assert.equal(after.facing, "left");
    assert.equal(after.x, before.x);
    assert.equal(after.moveEnergy, 0);
  });

  it("com energia zero, andar para o lado que já está virado é bloqueado", () => {
    const { match, clock, ana } = setup();
    setEnergy(match, ana, 0);
    clock.advance(100);
    const r = match.move(ana, "right");
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.error, "Sem energia de movimento neste turno.");
  });
});

function setEnergy(match: MatchManager, id: string, value: number): void {
  const active = (match as unknown as { active: { players: { playerId: string; moveEnergy: number }[] } }).active;
  active.players.find((p) => p.playerId === id)!.moveEnergy = value;
}
