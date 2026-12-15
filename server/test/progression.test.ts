import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calculateMatchXpReward,
  computeLevelProgress,
  xpRequiredForNextLevel,
  type MatchPlayerStats,
  type MatchResultData,
} from "@ddtank/shared";
import { FailureRateLimiter } from "../src/auth/rateLimiter.js";
import { InMemoryRepository } from "../src/db/inMemoryRepository.js";
import { saveFinishedMatch } from "../src/stats/recordMatch.js";
import { RoomManager } from "../src/room/RoomManager.js";

const finishedAt = new Date("2026-06-01T12:00:00Z");

const stat = (playerId: string, nickname: string, over: Partial<MatchPlayerStats> = {}): MatchPlayerStats => ({
  playerId,
  nickname,
  team: null,
  damageDealt: 0,
  kills: 0,
  shotsFired: 0,
  shotsHit: 0,
  itemsUsed: 0,
  survived: true,
  ...over,
});

/** Vitória de `winnerId` sobre `loserId`, com as estatísticas passadas. */
function duel(winnerId: string, loserId: string, winnerStats: Partial<MatchPlayerStats> = {}): MatchResultData {
  return {
    winner: { type: "PLAYER", playerId: winnerId, nickname: winnerId },
    players: [],
    stats: [stat(winnerId, winnerId, winnerStats), stat(loserId, loserId)],
    mvpPlayerId: winnerId,
  };
}

async function repoWith(users: { id: string; xp: number; level: number }[]): Promise<InMemoryRepository> {
  const repo = new InMemoryRepository();
  for (const u of users) {
    await repo.createUser({
      id: u.id,
      username: u.id,
      displayName: u.id,
      avatarId: "red",
      passwordHash: "hash",
      createdAt: finishedAt.toISOString(),
      xp: u.xp,
      level: u.level,
    });
  }
  return repo;
}

const input = (matchId: string, ended: MatchResultData) => ({
  matchId,
  mode: "ffa" as const,
  mapId: "meadow" as const,
  turnsCount: 5,
  finishedAt,
  ended,
});

describe("curva de nível", () => {
  it("o nível 1 precisa de 100 XP e cada nível seguinte 50 a mais", () => {
    assert.equal(xpRequiredForNextLevel(1), 100);
    assert.equal(xpRequiredForNextLevel(2), 150);
    assert.equal(xpRequiredForNextLevel(3), 200);
  });

  it("0 XP é nível 1 com a barra vazia", () => {
    const p = computeLevelProgress(0);
    assert.deepEqual(p, { level: 1, totalXp: 0, currentLevelXp: 0, nextLevelXp: 100, progressPercent: 0 });
  });

  it("no limite exato sobe de nível e a barra zera", () => {
    assert.equal(computeLevelProgress(99).level, 1);
    const up = computeLevelProgress(100);
    assert.equal(up.level, 2);
    assert.equal(up.currentLevelXp, 0);
    assert.equal(up.nextLevelXp, 150);
  });

  it("pula vários níveis de uma vez: 100 + 150 + 200 + 250 = 700 leva ao nível 5", () => {
    assert.equal(computeLevelProgress(699).level, 4);
    const p = computeLevelProgress(700);
    assert.equal(p.level, 5);
    assert.equal(p.currentLevelXp, 0);
  });

  it("o progresso dentro do nível é o XP que sobra depois dos níveis fechados", () => {
    const p = computeLevelProgress(250 + 75); // nível 3 começa em 250; 75 de 200 do próximo
    assert.equal(p.level, 3);
    assert.equal(p.currentLevelXp, 75);
    assert.equal(p.nextLevelXp, 200);
    assert.equal(p.progressPercent, 37);
  });
});

describe("recompensa por partida", () => {
  it("base pelo resultado: vitória 100, empate 60, derrota 35", () => {
    const base = { kills: 0, damageDealt: 0, isMvp: false };
    assert.equal(calculateMatchXpReward({ outcome: "WIN", ...base }), 100);
    assert.equal(calculateMatchXpReward({ outcome: "DRAW", ...base }), 60);
    assert.equal(calculateMatchXpReward({ outcome: "LOSS", ...base }), 35);
  });

  it("abates valem 25 cada e dano vale 1 a cada 60, com teto de 40", () => {
    assert.equal(calculateMatchXpReward({ outcome: "LOSS", kills: 2, damageDealt: 0, isMvp: false }), 85);
    assert.equal(calculateMatchXpReward({ outcome: "LOSS", kills: 0, damageDealt: 100, isMvp: false }), 36);
    assert.equal(calculateMatchXpReward({ outcome: "LOSS", kills: 0, damageDealt: 5000, isMvp: false }), 75);
  });

  it("MVP soma 30 e as partes se combinam", () => {
    // vitória 100 + 1 abate 25 + 250 de dano (4) + MVP 30
    assert.equal(calculateMatchXpReward({ outcome: "WIN", kills: 1, damageDealt: 250, isMvp: true }), 159);
  });
});

describe("gravação do XP no fim da partida", () => {
  it("vitória soma XP na conta, sobe de nível no limite e grava xpEarned no histórico", async () => {
    // Ana tem 90 XP (nível 1). Vitória sem abates nem dano: +100 → 190 (nível 2).
    const repo = await repoWith([
      { id: "ana", xp: 90, level: 1 },
      { id: "beto", xp: 0, level: 1 },
    ]);
    const result = await saveFinishedMatch(repo, input("win-1", duel("ana", "beto")));

    assert.equal(result.saved, true);
    if (!result.saved) return;
    const ana = result.progression.find((p) => p.playerId === "ana");
    assert.deepEqual(ana, {
      playerId: "ana",
      xpEarned: 100 + 30 /* MVP */,
      previousXp: 90,
      newXp: 220,
      previousLevel: 1,
      newLevel: 2,
    });

    const stats = await repo.profileStats("ana");
    assert.equal(stats?.xp, 220);
    assert.equal(stats?.level, 2);

    const [match] = await repo.matchHistory(1, "ana");
    const anaRow = match?.participants.find((p) => p.userId === "ana");
    assert.equal(anaRow?.xpEarned, 130);
  });

  it("a mesma partida gravada duas vezes não soma XP de novo", async () => {
    const repo = await repoWith([
      { id: "ana", xp: 0, level: 1 },
      { id: "beto", xp: 0, level: 1 },
    ]);
    const ended = duel("ana", "beto");
    const first = await saveFinishedMatch(repo, input("dup-1", ended));
    const second = await saveFinishedMatch(repo, input("dup-1", ended));

    assert.equal(first.saved, true);
    assert.equal(second.saved, false);
    assert.equal((await repo.profileStats("ana"))?.xp, 130);
    assert.equal((await repo.profileStats("beto"))?.xp, 35);
  });
});

describe("nível na sala de espera", () => {
  const setupRoom = () =>
    new RoomManager({ roomId: "t", roomNumber: 1, roomName: "Teste",
      maxPlayers: 4,
      reconnectGraceMs: 15_000,
      scheduler: { setTimeout: () => 0, clearTimeout: () => {} },
    });

  it("o nível da conta aparece no jogador da sala; sem nível, entra no nível 1", () => {
    const room = setupRoom();
    assert.ok(room.join("s1", { playerId: "ana", nickname: "Ana", level: 7 }).ok);
    assert.ok(room.join("s2", { playerId: "beto", nickname: "Beto" }).ok);
    const levels = Object.fromEntries(room.getState().players.map((p) => [p.id, p.level]));
    assert.deepEqual(levels, { ana: 7, beto: 1 });
  });

  it("reentrar com o nível novo atualiza a vaga existente", () => {
    const room = setupRoom();
    assert.ok(room.join("s1", { playerId: "ana", nickname: "Ana", level: 1 }).ok);
    room.leave("s1");
    assert.ok(room.join("s3", { playerId: "ana", nickname: "Ana", level: 4 }).ok);
    assert.equal(room.getState().players[0]?.level, 4);
  });

  it("setPlayerLevel muda o nível de quem já está na sala", () => {
    const room = setupRoom();
    assert.ok(room.join("s1", { playerId: "ana", nickname: "Ana", level: 1 }).ok);
    room.setPlayerLevel("ana", 3);
    assert.equal(room.getState().players[0]?.level, 3);
  });
});
