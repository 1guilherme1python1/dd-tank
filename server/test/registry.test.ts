import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RoomRegistry, type RoomInstance } from "../src/room/RoomRegistry.js";

type Created = { ok: true; instance: RoomInstance };

function newRegistry() {
  return new RoomRegistry({
    maxPlayers: 4,
    reconnectGraceMs: 15_000,
    scheduler: { setTimeout: () => 0, clearTimeout: () => {} },
  });
}

function createRoom(registry: RoomRegistry, input: { name?: string; mode?: "2v2" | "ffa" } = {}): RoomInstance {
  const result = registry.create(input);
  assert.equal(result.ok, true, "a sala deveria ser criada");
  return (result as Created).instance;
}

function identity(nickname: string) {
  return { playerId: "acc-" + nickname.toLowerCase(), nickname };
}

describe("RoomRegistry: criação e numeração", () => {
  it("numera salas a partir de #1 e usa 'Sala #N' como nome padrão", () => {
    const registry = newRegistry();
    const first = createRoom(registry);
    const second = createRoom(registry);
    assert.equal(first.number, 1);
    assert.equal(first.name, "Sala #1");
    assert.equal(second.number, 2);
    assert.equal(second.name, "Sala #2");
  });

  it("reaproveita o menor número livre depois que uma sala é destruída", () => {
    const registry = newRegistry();
    const first = createRoom(registry);
    createRoom(registry);
    registry.destroy(first.id);
    assert.equal(createRoom(registry).number, 1);
  });

  it("recusa nome com mais de 24 caracteres e aceita o limite exato", () => {
    const registry = newRegistry();
    assert.equal(registry.create({ name: "x".repeat(25) }).ok, false);
    assert.equal(createRoom(registry, { name: "x".repeat(24) }).name.length, 24);
  });

  it("o estado da sala carrega id, número e nome", () => {
    const registry = newRegistry();
    const instance = createRoom(registry, { name: "Arena do Norte" });
    const state = instance.room.getState();
    assert.equal(state.roomId, instance.id);
    assert.equal(state.roomNumber, instance.number);
    assert.equal(state.roomName, "Arena do Norte");
  });
});

describe("RoomRegistry: isolamento entre salas", () => {
  it("jogadores de salas diferentes não se veem nem se afetam", () => {
    const registry = newRegistry();
    const roomA = createRoom(registry, { name: "A" });
    const roomB = createRoom(registry, { name: "B" });

    assert.equal(registry.join("sa", identity("Ana"), roomA.id).ok, true);
    assert.equal(registry.join("sb", identity("Beto"), roomB.id).ok, true);

    assert.deepEqual(roomA.room.getState().players.map((p) => p.nickname), ["Ana"]);
    assert.deepEqual(roomB.room.getState().players.map((p) => p.nickname), ["Beto"]);

    // Beto não é dono da sala A nem pode mudar suas regras.
    assert.equal(registry.roomOfSocket("sb")?.id, roomB.id);
    assert.equal(roomA.room.updateConfig("sb", { mapId: "volcano" }).ok, false);
    assert.equal(roomA.room.getState().config.mapId, "meadow");
  });

  it("uma mesma conta só ocupa uma sala: entrar em outra a tira da anterior", () => {
    const registry = newRegistry();
    const roomA = createRoom(registry);
    const roomB = createRoom(registry);

    registry.join("sa", identity("Ana"), roomA.id);
    registry.join("sa2", identity("Ana"), roomB.id);

    assert.equal(roomA.room.getState().players.length, 0, "saiu da sala A");
    assert.equal(registry.roomOfPlayer("acc-ana")?.id, roomB.id);
    assert.equal(roomB.room.getState().players.length, 1);
  });

  it("entrar em sala inexistente falha sem tirar a conta da sala atual", () => {
    const registry = newRegistry();
    const room = createRoom(registry);
    registry.join("sa", identity("Ana"), room.id);

    assert.equal(registry.join("sa2", identity("Ana"), "nao-existe").ok, false);
    assert.equal(registry.roomOfPlayer("acc-ana")?.id, room.id);
  });
});

describe("RoomRegistry: dono e saída", () => {
  it("quando o dono sai, o próximo jogador conectado da mesma sala vira dono", () => {
    const registry = newRegistry();
    const room = createRoom(registry);
    registry.join("s1", identity("Ana"), room.id);
    registry.join("s2", identity("Beto"), room.id);

    assert.equal(registry.leave("s1").ok, true);

    const beto = room.room.getState().players.find((p) => p.nickname === "Beto");
    assert.equal(beto?.isAdmin, true);
    assert.equal(room.room.summary().hostName, "Beto");
  });

  it("sair durante a partida remove o jogador e libera para entrar ou criar outra sala", () => {
    const registry = newRegistry();
    const room = createRoom(registry);
    registry.join("sa", identity("Ana"), room.id);
    registry.join("sb", identity("Beto"), room.id);
    room.room.setReady("sa", true);
    room.room.setReady("sb", true);
    assert.equal(room.room.startMatch("sa").ok, true);
    assert.equal(room.room.getState().phase, "PLAYING");

    assert.equal(registry.leave("sb").ok, true);
    assert.equal(registry.roomOfPlayer("acc-beto"), undefined, "Beto deixou de ocupar a sala");
    assert.equal(room.room.getState().players.some((p) => p.nickname === "Beto"), false);

    // Beto pode criar outra sala e entrar nela imediatamente.
    const outra = createRoom(registry, { name: "Nova" });
    assert.equal(registry.join("sb2", identity("Beto"), outra.id).ok, true);
    assert.equal(registry.roomOfPlayer("acc-beto")?.id, outra.id);
  });

  it("leave de um socket que não está em sala retorna erro", () => {
    const registry = newRegistry();
    assert.equal(registry.leave("fantasma").ok, false);
  });
});

describe("RoomRegistry: destruição de salas vazias", () => {
  it("destrói a sala quando o último jogador sai e a remove do Hub", () => {
    const registry = newRegistry();
    const room = createRoom(registry);
    registry.join("sa", identity("Ana"), room.id);
    assert.equal(registry.summaries().length, 1);

    registry.leave("sa");

    assert.equal(registry.get(room.id), undefined, "sala vazia foi destruída");
    assert.equal(registry.summaries().length, 0, "sala sumiu da lista do Hub");
  });

  it("uma sala sem ninguém em PLAYING também é destruída", () => {
    const registry = newRegistry();
    const room = createRoom(registry);
    registry.join("sa", identity("Ana"), room.id);
    registry.join("sb", identity("Beto"), room.id);
    room.room.setReady("sa", true);
    room.room.setReady("sb", true);
    room.room.startMatch("sa");

    registry.disconnect("sa");
    registry.disconnect("sb");

    assert.equal(registry.get(room.id), undefined);
  });

  it("notifica o Hub a cada criação, entrada e destruição", () => {
    const registry = newRegistry();
    let notifications = 0;
    const off = registry.onRoomsChanged(() => {
      notifications++;
    });

    const room = createRoom(registry);
    registry.join("sa", identity("Ana"), room.id);
    registry.leave("sa");
    off();

    assert.ok(notifications >= 3, `esperava ao menos 3 notificações, recebi ${notifications}`);
  });
});
