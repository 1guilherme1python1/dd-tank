import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RoomManager } from "../src/room/RoomManager.js";

function setup() {
  return new RoomManager({
    roomId: "room-host",
    roomNumber: 1,
    roomName: "Dono",
    maxPlayers: 4,
    reconnectGraceMs: 15_000,
    scheduler: { setTimeout: () => 0, clearTimeout: () => {} },
  });
}

function isOwner(room: RoomManager, nickname: string): boolean {
  const p = room.getState().players.find((x) => x.nickname === nickname);
  assert.ok(p, `${nickname} deveria estar na sala`);
  return p.isAdmin;
}

describe("dono da sala (quem cria/entra primeiro)", () => {
  it("o primeiro jogador a entrar é o dono; os demais não", () => {
    const room = setup();
    room.join("s1", { playerId: "ana", nickname: "Ana" });
    room.join("s2", { playerId: "beto", nickname: "Beto" });

    assert.equal(isOwner(room, "Ana"), true);
    assert.equal(isOwner(room, "Beto"), false);
    assert.equal(room.summary().hostName, "Ana");
  });

  it("o dono troca o mapa; um jogador comum não altera as regras", () => {
    const room = setup();
    room.join("s1", { playerId: "ana", nickname: "Ana" });
    room.join("s2", { playerId: "beto", nickname: "Beto" });

    assert.equal(room.updateConfig("s2", { mapId: "volcano" }).ok, false);
    assert.equal(room.getState().config.mapId, "meadow", "o mapa não muda para o jogador comum");

    assert.equal(room.updateConfig("s1", { mapId: "fortress" }).ok, true);
    assert.equal(room.getState().config.mapId, "fortress");
  });

  it("se o dono sai, o próximo jogador conectado assume sem intervenção", () => {
    const room = setup();
    room.join("s1", { playerId: "ana", nickname: "Ana" });
    room.join("s2", { playerId: "beto", nickname: "Beto" });
    room.join("s3", { playerId: "caio", nickname: "Caio" });

    assert.equal(room.leave("s1").ok, true);

    assert.equal(isOwner(room, "Beto"), true, "Beto assume como próximo na fila");
    assert.equal(isOwner(room, "Caio"), false);
    assert.equal(room.updateConfig("s2", { turnTimeSeconds: 20 }).ok, true);
  });

  it("ações de dono são recusadas para quem não é o dono", () => {
    const room = setup();
    room.join("s1", { playerId: "ana", nickname: "Ana" });
    room.join("s2", { playerId: "beto", nickname: "Beto" });
    const anaId = room.getState().players.find((p) => p.nickname === "Ana")!.id;

    const restrito = /restrito/;
    assert.match((room.updateConfig("s2", { mode: "ffa" }) as { error: string }).error, restrito);
    assert.match((room.kickPlayer("s2", anaId) as { error: string }).error, restrito);
    assert.match((room.startMatch("s2") as { error: string }).error, restrito);
    assert.match((room.returnToLobby("s2") as { error: string }).error, restrito);
    assert.match((room.movePlayerTeam("s2", anaId, "RED") as { error: string }).error, restrito);
  });
});
