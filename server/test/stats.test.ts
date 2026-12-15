import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { GameMode, MatchEndedPayload, MatchPlayerStats, MatchWinner, TeamColor } from "@ddtank/shared";
import { InMemoryRepository } from "../src/db/inMemoryRepository.js";
import { buildMatchRecord, saveFinishedMatch } from "../src/stats/recordMatch.js";

const stat = (
  playerId: string,
  nickname: string,
  team: TeamColor | null,
  over: Partial<MatchPlayerStats> = {},
): MatchPlayerStats => ({
  playerId,
  nickname,
  team,
  damageDealt: 0,
  kills: 0,
  shotsFired: 0,
  shotsHit: 0,
  itemsUsed: 0,
  survived: true,
  ...over,
});

function ended(winner: MatchWinner, stats: MatchPlayerStats[], mvpPlayerId: string | null): MatchEndedPayload {
  return { winner, players: [], stats, mvpPlayerId };
}

const finishedAt = new Date("2026-06-01T12:00:00Z");

function input(matchId: string, mode: GameMode, ev: MatchEndedPayload) {
  return { matchId, mode, mapId: "meadow" as const, turnsCount: 7, finishedAt, ended: ev };
}

async function seededRepo(): Promise<InMemoryRepository> {
  const repo = new InMemoryRepository();
  for (const [id, name] of [
    ["u-ana", "Ana"],
    ["u-beto", "Beto"],
    ["u-caio", "Caio"],
    ["u-dani", "Dani"],
  ] as const) {
    await repo.createUser({
      id,
      username: name.toLowerCase(),
      displayName: name,
      passwordHash: "hash",
      createdAt: finishedAt.toISOString(),
    });
  }
  return repo;
}

describe("resultado por jogador (buildMatchRecord)", () => {
  it("2v2: o time vencedor ganha, o outro perde, e o MVP é marcado", () => {
    const rec = buildMatchRecord(
      input(
        "m1",
        "2v2",
        ended({ type: "TEAM", team: "RED" }, [
          stat("u-ana", "Ana", "RED", { damageDealt: 60, kills: 1, shotsFired: 4, shotsHit: 2 }),
          stat("u-caio", "Caio", "RED", { damageDealt: 10 }),
          stat("u-beto", "Beto", "BLUE", { survived: false }),
          stat("u-dani", "Dani", "BLUE"),
        ], "u-ana"),
      ),
    );
    const byId = Object.fromEntries(rec.participants.map((p) => [p.userId, p]));
    assert.equal(byId["u-ana"]!.outcome, "WIN");
    assert.equal(byId["u-caio"]!.outcome, "WIN");
    assert.equal(byId["u-beto"]!.outcome, "LOSS");
    assert.equal(byId["u-dani"]!.outcome, "LOSS");
    assert.equal(byId["u-ana"]!.isMvp, true);
    assert.equal(byId["u-caio"]!.isMvp, false);
    assert.equal(rec.winnerType, "TEAM");
    assert.equal(rec.winnerTeam, "RED");
    assert.equal(rec.winnerUserId, null);
    assert.equal(rec.mvpUserId, "u-ana");
  });

  it("FFA: só o jogador vencedor ganha; os demais perdem", () => {
    const rec = buildMatchRecord(
      input(
        "m2",
        "ffa",
        ended({ type: "PLAYER", playerId: "u-beto", nickname: "Beto" }, [
          stat("u-beto", "Beto", null),
          stat("u-ana", "Ana", null),
          stat("u-caio", "Caio", null),
        ], "u-beto"),
      ),
    );
    const outcomes = Object.fromEntries(rec.participants.map((p) => [p.userId, p.outcome]));
    assert.deepEqual(outcomes, { "u-beto": "WIN", "u-ana": "LOSS", "u-caio": "LOSS" });
    assert.equal(rec.winnerUserId, "u-beto");
    assert.equal(rec.winnerTeam, null);
  });

  it("empate: todos DRAW e sem vencedor", () => {
    const rec = buildMatchRecord(
      input("m3", "ffa", ended({ type: "DRAW" }, [stat("u-ana", "Ana", null), stat("u-beto", "Beto", null)], null)),
    );
    assert.deepEqual(rec.participants.map((p) => p.outcome), ["DRAW", "DRAW"]);
    assert.equal(rec.winnerType, "DRAW");
    assert.equal(rec.winnerUserId, null);
    assert.equal(rec.mvpUserId, null);
  });
});

describe("gravação e placar", () => {
  it("a mesma partida gravada duas vezes conta uma vez só", async () => {
    const repo = await seededRepo();
    const ev = ended({ type: "PLAYER", playerId: "u-ana", nickname: "Ana" }, [
      stat("u-ana", "Ana", null, { kills: 1, damageDealt: 50, shotsFired: 2, shotsHit: 1 }),
      stat("u-beto", "Beto", null),
    ], "u-ana");

    assert.equal(await saveFinishedMatch(repo, input("dup", "ffa", ev)), true);
    assert.equal(await saveFinishedMatch(repo, input("dup", "ffa", ev)), false);

    const ana = await repo.profileStats("u-ana");
    assert.equal(ana?.matchesPlayed, 1);
    assert.equal(ana?.experience, 130);
    assert.equal((await repo.profileStats("u-beto"))?.experience, 50);
    assert.equal((await repo.leaderboard(2))[0].experience, 130);
    assert.equal(ana?.wins, 1);
    assert.equal((await repo.matchHistory(20)).length, 1);
  });

  it("perfil: taxa de vitória, precisão e MVPs", async () => {
    const repo = await seededRepo();
    // Ana vence 2 de 4 partidas.
    const wins = [true, true, false, false];
    for (const [i, won] of wins.entries()) {
      await saveFinishedMatch(
        repo,
        input(
          `p${i}`,
          "ffa",
          ended(
            won ? { type: "PLAYER", playerId: "u-ana", nickname: "Ana" } : { type: "PLAYER", playerId: "u-beto", nickname: "Beto" },
            [
              stat("u-ana", "Ana", null, { kills: 2, damageDealt: 40, shotsFired: 4, shotsHit: 1 }),
              stat("u-beto", "Beto", null, { damageDealt: 10 }),
            ],
            won ? "u-ana" : "u-beto",
          ),
        ),
      );
    }
    const profile = await repo.profileStats("u-ana");
    assert.ok(profile);
    assert.equal(profile.matchesPlayed, 4);
    assert.equal(profile.wins, 2);
    assert.equal(profile.losses, 2);
    assert.equal(profile.winRate, 50);
    assert.equal(profile.totalKills, 8);
    assert.equal(profile.totalDamage, 160);
    assert.equal(profile.mvpCount, 2);
    assert.equal(profile.accuracy, 25);

    const empty = await repo.profileStats("u-caio");
    assert.equal(empty?.matchesPlayed, 0);
    assert.equal(empty?.winRate, 0, "sem partidas, taxa zero (sem divisão por zero)");
  });

  it("ranking: vitórias, depois abates, depois dano; só quem jogou", async () => {
    const repo = await seededRepo();
    await saveFinishedMatch(
      repo,
      input("r1", "ffa", ended({ type: "PLAYER", playerId: "u-beto", nickname: "Beto" }, [
        stat("u-beto", "Beto", null, { kills: 1, damageDealt: 30 }),
        stat("u-ana", "Ana", null, { kills: 3, damageDealt: 90 }),
      ], "u-beto")),
    );
    const board = await repo.leaderboard(20);
    assert.deepEqual(board.map((p) => p.userId), ["u-beto", "u-ana"], "vitória vem antes de abates");
    assert.equal(board.some((p) => p.userId === "u-caio"), false, "quem não jogou não aparece");
  });

  it("histórico: rótulo do vencedor, MVP e filtro por conta", async () => {
    const repo = await seededRepo();
    await saveFinishedMatch(
      repo,
      input("h1", "2v2", ended({ type: "TEAM", team: "BLUE" }, [
        stat("u-ana", "Ana", "RED", { damageDealt: 10 }),
        stat("u-beto", "Beto", "BLUE", { damageDealt: 80, kills: 1 }),
      ], "u-beto")),
    );
    const all = await repo.matchHistory(20);
    assert.equal(all[0]!.winnerLabel, "Equipe Azul");
    assert.equal(all[0]!.mvpName, "Beto");
    assert.equal(all[0]!.participants.length, 2);

    const anaOnly = await repo.matchHistory(20, "u-caio");
    assert.equal(anaOnly.length, 0, "Caio não jogou");
    assert.equal((await repo.matchHistory(20, "u-ana")).length, 1);
  });
});
