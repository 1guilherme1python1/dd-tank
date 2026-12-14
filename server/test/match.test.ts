import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import {
  PLAYER_RADIUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  carveCrater,
  findSurfaceY,
  generateTerrainMask,
  isSolidPixel,
  settlePlayerY,
  type GameMode,
  type MapId,
  type Player,
} from "@ddtank/shared";
import { AdminAuth, FailureRateLimiter } from "../src/auth/adminAuth.js";
import { planSpawns } from "../src/match/layout.js";
import { MatchManager } from "../src/match/MatchManager.js";
import { RoomManager, type Outcome } from "../src/room/RoomManager.js";
import { FakeClock } from "./fakeClock.js";

const MAPS: MapId[] = ["meadow", "canyon", "islands"];
const PASSWORD = "s3cret";
const R = PLAYER_RADIUS;
const noopScheduler = { setTimeout: () => 0, clearTimeout: () => {} };

function makeRoom(): RoomManager {
  const limiter = new FailureRateLimiter({ maxFailures: 5, windowMs: 60_000, now: () => Date.now() });
  return new RoomManager({
    maxPlayers: 4,
    adminAuth: new AdminAuth(PASSWORD, limiter),
    reconnectGraceMs: 15_000,
    scheduler: noopScheduler,
  });
}

/** Garante sucesso e devolve o resultado tipado. */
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
  token: string;
}

/**
 * Cria uma partida pronta: o primeiro jogador vira admin, todos ficam prontos e a partida começa.
 * Ana é sempre o admin (socket s0); os demais usam s1, s2, s3.
 */
function startedRoom(nicknames: string[], mode: GameMode = "2v2", mapId: MapId = "meadow") {
  const room = makeRoom();
  const match = new MatchManager({ clock: new FakeClock(), random: () => 0.5 });
  const seats = new Map<string, Seat>();

  nicknames.forEach((nick, i) => {
    const socketId = `s${i}`;
    const joined = must(room.join(socketId, { nickname: nick }));
    if (i === 0) {
      must(room.authenticateAdmin(socketId, PASSWORD, "test-ip"));
      must(room.updateConfig(socketId, { mode, mapId }));
    }
    seats.set(nick, { socketId, playerId: joined.playerId, token: joined.sessionToken });
  });

  for (const seat of seats.values()) must(room.setReady(seat.socketId, true));
  must(room.startMatch("s0"));
  must(match.start(room.getState()));
  return { room, match, seats };
}

function playersFor(mode: GameMode): Player[] {
  return ["A", "B", "C", "D"].map(
    (name, i): Player => ({
      id: name,
      nickname: name,
      team: mode === "2v2" ? (i % 2 === 0 ? "RED" : "BLUE") : null,
      isAdmin: i === 0,
      isReady: true,
      connected: true,
    }),
  );
}

describe("terreno determinístico", () => {
  it("gera a mesma máscara em chamadas repetidas, nos 3 mapas", () => {
    for (const map of MAPS) {
      const hash = (m: Uint8Array) => createHash("sha256").update(m).digest("hex");
      const first = generateTerrainMask(map);
      assert.equal(first.length, WORLD_WIDTH * WORLD_HEIGHT);
      assert.equal(hash(first), hash(generateTerrainMask(map)), `${map} deve ser determinístico`);
    }
  });

  it("cada mapa tem terreno sólido e vazio, e os 3 são diferentes entre si", () => {
    const hashes = new Set<string>();
    for (const map of MAPS) {
      const mask = generateTerrainMask(map);
      let solid = 0;
      for (const v of mask) solid += v;
      const ratio = solid / mask.length;
      assert.ok(ratio > 0.05 && ratio < 0.95, `${map}: proporção sólida ${ratio.toFixed(2)} fora do esperado`);
      hashes.add(createHash("sha256").update(mask).digest("hex"));
    }
    assert.equal(hashes.size, MAPS.length);
  });

  it("canyon tem abismo sob a ponte, e islands não tem chão contínuo na base", () => {
    const canyon = generateTerrainMask("canyon");
    assert.equal(findSurfaceY(canyon, 800, 450), null, "abismo sob a ponte");
    assert.equal(findSurfaceY(canyon, 200, 0), 330, "platô esquerdo com topo em y=330");

    const islands = generateTerrainMask("islands");
    assert.equal(findSurfaceY(islands, 20, 0), null, "coluna sem ilha vira abismo");
  });

  it("meadow tem chão em todas as colunas", () => {
    const mask = generateTerrainMask("meadow");
    for (let x = 0; x < WORLD_WIDTH; x += 25) {
      assert.notEqual(findSurfaceY(mask, x, 0), null, `coluna ${x} sem chão`);
    }
  });
});

describe("cratera e utilitários de terreno", () => {
  it("carveCrater remove pixels dentro do raio e preserva os de fora", () => {
    const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT).fill(1);
    carveCrater(mask, { x: 100, y: 100, radius: 10 });

    assert.equal(isSolidPixel(mask, 100, 100), false, "centro removido");
    assert.equal(isSolidPixel(mask, 110, 100), false, "borda do raio removida");
    assert.equal(isSolidPixel(mask, 111, 100), true, "logo além do raio preservado");
    assert.equal(isSolidPixel(mask, 110, 110), true, "canto fora do círculo preservado");
    assert.equal(isSolidPixel(mask, 100, 89), true, "acima do raio preservado");
  });

  it("isSolidPixel retorna false fora dos limites do mapa", () => {
    const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT).fill(1);
    assert.equal(isSolidPixel(mask, -1, 5), false);
    assert.equal(isSolidPixel(mask, WORLD_WIDTH, 5), false);
    assert.equal(isSolidPixel(mask, 5, WORLD_HEIGHT), false);
  });

  it("settlePlayerY apoia no chão e devolve null quando não há chão abaixo", () => {
    const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
    mask.fill(1, 500 * WORLD_WIDTH, 510 * WORLD_WIDTH); // faixa de chão nas linhas 500..509

    assert.equal(settlePlayerY(mask, 300, 100), 500 - R - 1, "cai até apoiar sobre a faixa");
    assert.equal(settlePlayerY(mask, 300, 481), 481, "já apoiado: não muda");

    carveCrater(mask, { x: 300, y: 505, radius: 30 }); // remove a faixa sob x=300
    assert.equal(settlePlayerY(mask, 300, 481), null, "sem chão até o fundo: null");
  });
});

describe("spawn", () => {
  for (const map of MAPS) {
    it(`posiciona até 4 jogadores em ${map}, sobre o chão, sem encavalar e com times separados no 2v2`, () => {
      const mask = generateTerrainMask(map);

      for (const mode of ["ffa", "2v2"] as const) {
        const players = playersFor(mode);
        const spawns = planSpawns(mask, mode, players);
        assert.equal(spawns.length, players.length, `${map}/${mode}: um spawn por jogador`);

        for (const s of spawns) {
          assert.ok(s.x - R >= 0 && s.x + R < WORLD_WIDTH, `${map}/${mode}: x fora dos limites`);
          assert.ok(s.y - R >= 0 && s.y + R < WORLD_HEIGHT, `${map}/${mode}: y fora dos limites`);
          assert.equal(isSolidPixel(mask, s.x, s.y + R + 1), true, `${map}/${mode}: sem chão sob ${s.playerId}`);
          for (let dy = -R; dy <= R; dy++) {
            for (let dx = -R; dx <= R; dx++) {
              if (dx * dx + dy * dy > R * R) continue;
              assert.equal(isSolidPixel(mask, s.x + dx, s.y + dy), false, `${map}/${mode}: corpo encavalado`);
            }
          }
        }

        for (let i = 0; i < spawns.length; i++) {
          for (let j = i + 1; j < spawns.length; j++) {
            assert.ok(Math.abs(spawns[i].x - spawns[j].x) >= 2 * R, `${map}/${mode}: spawns sobrepostos`);
          }
        }

        if (mode === "2v2") {
          const half = WORLD_WIDTH / 2;
          for (const s of spawns) {
            const team = players.find((p) => p.id === s.playerId)?.team;
            if (team === "RED") assert.ok(s.x < half && s.facing === "right", `${map}: vermelho na esquerda`);
            if (team === "BLUE") assert.ok(s.x > half && s.facing === "left", `${map}: azul na direita`);
          }
        }
      }
    });
  }

  it("MatchManager.start deixa todos vivos, nascendo com HP cheio", () => {
    for (const map of MAPS) {
      const { match } = startedRoom(["Ana", "Beto", "Caio", "Dani"], "ffa", map);
      const state = match.getState();
      assert.ok(state);
      assert.equal(state.players.length, 4);
      for (const p of state.players) {
        assert.equal(p.alive, true);
        assert.equal(p.hp, p.maxHp);
        assert.equal(p.aimAngle, 45);
      }
    }
  });
});

describe("match:debugCrater", () => {
  it("bloqueado para não-admin e fora da partida", () => {
    const { room } = startedRoom(["Ana", "Beto"]);
    assert.match(errorText(room.requireAdminPlaying("s1")), /restrito/);
    assert.equal(room.requireAdminPlaying("s0").ok, true);

    const lobby = makeRoom();
    must(lobby.join("s0", { nickname: "Ana" }));
    must(lobby.authenticateAdmin("s0", PASSWORD, "test-ip"));
    assert.match(errorText(lobby.requireAdminPlaying("s0")), /durante a partida/);
  });

  it("admin cava o terreno: a cratera fica registrada e o centro é removido", () => {
    const { match } = startedRoom(["Ana", "Beto"]);
    const crater = { x: 700, y: 300, radius: 55 };
    must(match.carve(crater));

    const state = match.getState();
    assert.ok(state);
    assert.equal(state.craters.length, 1);
    assert.deepEqual(state.craters[0], { x: 700, y: 300, radius: 55 });
  });

  it("valida coordenadas e raio", () => {
    const { match } = startedRoom(["Ana", "Beto"]);
    assert.match(errorText(match.carve({ x: "a", y: 1 })), /inválidas/);
    assert.match(errorText(match.carve({ x: -1, y: 10 })), /fora do mapa/);
    assert.match(errorText(match.carve({ x: 10, y: 10, radius: 500 })), /entre 20 e 100/);
    assert.match(errorText(match.carve({ x: 10, y: 10, radius: 5 })), /entre 20 e 100/);
  });

  it("personagem morre quando o chão sob ele é destruído até o abismo (islands)", () => {
    const { match } = startedRoom(["Ana", "Beto"], "2v2", "islands");
    const target = match.getState()?.players[0];
    assert.ok(target);

    for (let i = 0; i < 30; i++) {
      const current = match.getState()?.players.find((p) => p.playerId === target.playerId);
      assert.ok(current);
      if (!current.alive) break;
      must(match.carve({ x: current.x, y: current.y + R + 40, radius: 100 }));
    }

    const final = match.getState()?.players.find((p) => p.playerId === target.playerId);
    assert.ok(final);
    assert.equal(final.alive, false);
    assert.equal(final.hp, 0);
  });
});

describe("sincronização e reconexão da partida", () => {
  it("reconexão durante PLAYING devolve todas as craters acumuladas", () => {
    const { room, match, seats } = startedRoom(["Ana", "Beto"]);
    must(match.carve({ x: 400, y: 300, radius: 40 }));
    must(match.carve({ x: 500, y: 320, radius: 30 }));
    const beto = seats.get("Beto");
    assert.ok(beto);

    room.handleDisconnect(beto.socketId);
    match.sync(room.getState());
    assert.equal(match.getState()?.players.find((p) => p.playerId === beto.playerId)?.connected, false);

    must(room.join("s9", { nickname: "Beto", playerId: beto.playerId, sessionToken: beto.token }));
    match.sync(room.getState());

    const state = match.getState();
    assert.ok(state);
    assert.equal(room.getState().phase, "PLAYING", "reconectar não sai da partida");
    assert.equal(state.craters.length, 2, "todas as craters chegam ao reconectar");
    assert.equal(state.players.find((p) => p.playerId === beto.playerId)?.connected, true);
  });

  it("jogador removido da sala durante a partida some da partida", () => {
    const { room, match, seats } = startedRoom(["Ana", "Beto"]);
    const beto = seats.get("Beto");
    assert.ok(beto);

    must(room.kickPlayer("s0", beto.playerId));
    match.sync(room.getState());
    assert.equal(match.getState()?.players.length, 1);
  });

  it("voltar ao lobby limpa a partida atual", () => {
    const { room, match } = startedRoom(["Ana", "Beto"]);
    must(match.carve({ x: 400, y: 300, radius: 40 }));

    must(room.returnToLobby("s0"));
    match.sync(room.getState());
    assert.equal(match.isActive(), false);
    assert.equal(match.getState(), null);
  });
});
