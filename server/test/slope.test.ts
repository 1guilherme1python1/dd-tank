import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_TERRAIN_SLOPE_DEG,
  PLAYER_RADIUS,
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
const noopScheduler = { setTimeout: () => 0, clearTimeout: () => {} };
const MAPS: MapId[] = ["meadow", "canyon", "islands"];

function must<T extends object>(result: Outcome<T>): { ok: true } & T {
  if (!result.ok) throw new Error(`esperava sucesso: ${result.error}`);
  return result;
}

/** Partida pronta com relógio falso. Ana é sempre o admin (s0). */
function setup(nicknames: string[], mode: GameMode, mapId: MapId) {
  const limiter = new FailureRateLimiter({ maxFailures: 5, windowMs: 60_000, now: () => Date.now() });
  const room = new RoomManager({
    maxPlayers: 4,
    adminAuth: new AdminAuth(PASSWORD, limiter),
    reconnectGraceMs: 15_000,
    scheduler: noopScheduler,
  });
  const clock = new FakeClock();
  const match = new MatchManager({ clock, random: () => 0.5 });
  nicknames.forEach((nickname, i) => {
    const socketId = `s${i}`;
    must(room.join(socketId, { playerId: "acc-" + socketId, nickname: nickname }));
    if (i === 0) {
      must(room.authenticateAdmin(socketId, PASSWORD, "test-ip"));
      must(room.updateConfig(socketId, { mode, mapId }));
    }
  });
  nicknames.forEach((_, i) => must(room.setReady(`s${i}`, true)));
  must(room.startMatch("s0"));
  must(match.start(room.getState()));
  return { match, clock };
}

const stateOf = (match: MatchManager): MatchState => {
  const s = match.getState();
  if (!s) throw new Error("deveria haver partida");
  return s;
};

const playerOf = (match: MatchManager, id: string): MatchPlayerState => {
  const p = stateOf(match).players.find((x) => x.playerId === id);
  if (!p) throw new Error(`jogador ${id} deveria existir`);
  return p;
};

const activeId = (match: MatchManager): string => {
  const id = stateOf(match).activePlayerId;
  if (!id) throw new Error("deveria haver jogador da vez");
  return id;
};

describe("inclinação e cone de mira no servidor", () => {
  for (const mapId of MAPS) {
    it(`${mapId}: cada personagem tem inclinação limitada e mira dentro do cone`, () => {
      const { match } = setup(["Ana", "Beto", "Caio", "Dani"], "ffa", mapId);
      for (const p of stateOf(match).players) {
        assert.ok(Math.abs(p.slopeAngle) <= MAX_TERRAIN_SLOPE_DEG, `inclinação de ${p.nickname}`);
        const b = getAimAngleBounds(p.facing, p.slopeAngle);
        assert.ok(p.aimAngle >= b.min && p.aimAngle <= b.max, `mira de ${p.nickname} fora do cone`);
      }
    });

    it(`${mapId}: aim nos dois extremos é recortado no cone do terreno`, () => {
      const { match } = setup(["Ana", "Beto"], "2v2", mapId);
      const ana = activeId(match);
      const p = playerOf(match, ana);
      const b = getAimAngleBounds(p.facing, p.slopeAngle);

      must(match.aim(ana, 999));
      assert.equal(playerOf(match, ana).aimAngle, b.max);

      must(match.aim(ana, -999));
      assert.equal(playerOf(match, ana).aimAngle, b.min);
    });

    it(`${mapId}: mira continua respondendo com o personagem encostado numa parede`, () => {
      const { match, clock } = setup(["Ana", "Beto"], "2v2", mapId);
      const ana = activeId(match);

      // Anda para a direita até bater (ou acabar a energia). Passos falhos não gastam energia.
      let stuck = 0;
      let lastX = playerOf(match, ana).x;
      for (let i = 0; i < 120 && stuck < 3; i++) {
        clock.advance(40);
        match.move(ana, "right");
        const x = playerOf(match, ana).x;
        stuck = x === lastX ? stuck + 1 : 0;
        lastX = x;
      }

      const p = playerOf(match, ana);
      assert.ok(stuck >= 3 || p.moveEnergy === 0, "deveria ter encostado numa parede ou gasto a energia");
      const b = getAimAngleBounds(p.facing, p.slopeAngle);

      // Mira sobe, desce e chega aos dois extremos do cone, mesmo parada na parede.
      must(match.aim(ana, b.min + 10));
      assert.equal(playerOf(match, ana).aimAngle, b.min + 10);
      must(match.aim(ana, b.max - 10));
      assert.equal(playerOf(match, ana).aimAngle, b.max - 10);
      must(match.aim(ana, 999));
      assert.equal(playerOf(match, ana).aimAngle, b.max);
    });

    it(`${mapId}: cratera ao lado do personagem mantém inclinação e mira válidas`, () => {
      const { match } = setup(["Ana", "Beto"], "2v2", mapId);
      const ana = activeId(match);
      const before = playerOf(match, ana);

      must(match.carve({ x: before.x + 14, y: before.y + PLAYER_RADIUS, radius: 30 }));

      for (const p of stateOf(match).players) {
        if (!p.alive) continue;
        assert.ok(Math.abs(p.slopeAngle) <= MAX_TERRAIN_SLOPE_DEG, `inclinação de ${p.nickname} após cratera`);
        const b = getAimAngleBounds(p.facing, p.slopeAngle);
        assert.ok(p.aimAngle >= b.min && p.aimAngle <= b.max, `mira de ${p.nickname} após cratera fora do cone`);
      }
    });
  }
});
