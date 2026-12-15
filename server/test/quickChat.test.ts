import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { QUICK_CHAT_PHRASES } from "@ddtank/shared";
import { FailureRateLimiter } from "../src/auth/rateLimiter.js";
import { RoomManager } from "../src/room/RoomManager.js";
import { buildQuickChatBubble } from "../src/room/quickChat.js";

function roomWith(...nicknames: string[]): RoomManager {
  const room = new RoomManager({ roomId: "t", roomNumber: 1, roomName: "Teste",
    maxPlayers: 4,
    reconnectGraceMs: 15_000,
    scheduler: { setTimeout: () => 0, clearTimeout: () => {} },
  });
  nicknames.forEach((nick, i) => {
    const r = room.join(`s${i}`, { playerId: `acc-${i}`, nickname: nick });
    assert.ok(r.ok);
  });
  return room;
}

describe("lobby:quickChat", () => {
  it("retransmite o texto do catálogo para quem está na sala", () => {
    const room = roomWith("Ana", "Beto");
    const result = buildQuickChatBubble(room, "s0", "start");
    assert.deepEqual(result, { ok: true, playerId: "acc-0", text: "Bora começar!" });
  });

  it("aceita todas as 6 frases do catálogo e nenhuma outra", () => {
    const room = roomWith("Ana");
    assert.equal(QUICK_CHAT_PHRASES.length, 6);
    for (const phrase of QUICK_CHAT_PHRASES) {
      const result = buildQuickChatBubble(room, "s0", phrase.id);
      assert.equal(result.ok, true);
      if (result.ok) assert.equal(result.text, phrase.text);
    }
  });

  it("recusa texto livre, ids inventados e valores que não são string", () => {
    const room = roomWith("Ana");
    const bad: unknown[] = ["<img src=x onerror=alert(1)>", "bora", "", undefined, null, 42, { id: "start" }, ["start"]];
    for (const value of bad) {
      const result = buildQuickChatBubble(room, "s0", value);
      assert.equal(result.ok, false, `deveria recusar ${JSON.stringify(value)}`);
    }
  });

  it("recusa quem não está na sala, mesmo com uma frase válida", () => {
    const room = roomWith("Ana");
    const result = buildQuickChatBubble(room, "socket-de-fora", "luck");
    assert.equal(result.ok, false);
  });
});
