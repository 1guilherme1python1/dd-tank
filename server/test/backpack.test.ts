import type { MatchRecord } from "../src/db/types.js";
import { EQUIPMENT_IDS, type EquipmentId } from "@ddtank/shared";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import express from "express";
import { DEFAULT_EQUIPPED_LOADOUT, EQUIPMENT_CATALOG, computeCharacterStats } from "@ddtank/shared";
import { AccountService } from "../src/auth/accounts.js";
import { FailureRateLimiter } from "../src/auth/adminAuth.js";
import { InMemoryRepository } from "../src/db/inMemoryRepository.js";
import { createApiRouter } from "../src/http/apiRoutes.js";

async function startApi() {
  const repo = new InMemoryRepository();
  const accounts = new AccountService({
    repo,
    loginLimiter: new FailureRateLimiter({ maxFailures: 100, windowMs: 60_000 }),
  });
  const app = express();
  app.use("/api", createApiRouter({ accounts, repo }));
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}/api`;
  return { repo, base, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

const json = async (res: Response) => ({ status: res.status, body: res.status === 204 ? null : await res.json() });

describe("API da Mochila", () => {
  let api: Awaited<ReturnType<typeof startApi>>;
  let token = "";
  let userId = "";
  function record(id: string): MatchRecord {
    return {
      id,
      mapId: "meadow",
      mode: "ffa",
      winnerType: "DRAW",
      winnerTeam: null,
      winnerUserId: null,
      mvpUserId: null,
      turnsCount: 1,
      finishedAt: new Date().toISOString(),
      participants: [
        {
          userId,
          nickname: "Artilheiro",
          team: null,
          outcome: "DRAW",
          damageDealt: 0,
          kills: 0,
          shotsFired: 0,
          shotsHit: 0,
          itemsUsed: 0,
          survived: true,
          isMvp: false,
        },
      ],
    };
  }
  function open(matchId: string) {
    return fetch(`${api.base}/backpack/chests/open`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ matchId }),
    }).then(json);
  }

  before(async () => {
    api = await startApi();
    const res = await fetch(`${api.base}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "artilheiro", displayName: "Artilheiro", password: "segredo123" }),
    });
    const body = (await res.json()) as { token: string; user: { id: string } };
    userId = body.user.id;
    token = body.token;
  });

  after(async () => {
    await api.close();
  });

  it("exige autenticação para ler ou alterar a mochila", async () => {
    const r1 = await fetch(`${api.base}/backpack`);
    assert.equal(r1.status, 401);

    const r2 = await fetch(`${api.base}/backpack/equip`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slot: "weapon", itemId: "bazooka_dragon" }),
    });
    assert.equal(r2.status, 401);
  });

  it("carrega loadout inicial padrão e calcula atributos e FC", async () => {
    const { status, body } = await json(
      await fetch(`${api.base}/backpack`, { headers: { authorization: `Bearer ${token}` } }),
    );
    assert.equal(status, 200);
    assert.deepEqual(body.equipped, DEFAULT_EQUIPPED_LOADOUT);
    assert.deepEqual(body.inventory, []);
    assert.deepEqual(body.chests, []);
    assert.deepEqual(body.quantities, {});
    assert.deepEqual(body.equipped, {});
    const forbidden = await fetch(`${api.base}/backpack/equip`, {
      method: "PATCH",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ slot: "weapon", itemId: "bazooka_dragon" }),
    });
    assert.equal(forbidden.status, 403);
    assert.deepEqual(body.stats, computeCharacterStats(DEFAULT_EQUIPPED_LOADOUT));
  });

  it("equipa e desequipa itens persistindo na conta e atualizando FC", async () => {
    const initial = await json(await fetch(`${api.base}/backpack`, { headers: { authorization: `Bearer ${token}` } }));
    const initialPower = initial.body.stats.power as number;

    assert.equal((await open("missing")).status, 404);
    assert.equal(await api.repo.saveMatch(record("one")), true);
    assert.equal(await api.repo.saveMatch(record("one")), false);
    assert.deepEqual(await api.repo.getLoot(userId), { quantities: {}, chests: ["one"] });
    assert.equal(await api.repo.openChest("outra-conta", "one"), null);
    const [first, retry] = await Promise.all([open("one"), open("one")]);
    assert.equal(first.status, 200);
    assert.deepEqual(first, retry);
    const itemId: EquipmentId = first.body.itemId;
    const { slot } = EQUIPMENT_CATALOG[itemId];
    assert.deepEqual(first.body.backpack.inventory, [itemId]);
    assert.deepEqual(await api.repo.getLoot(userId), { quantities: { [itemId]: 1 }, chests: [] });
    const eq = await json(
      await fetch(`${api.base}/backpack/equip`, {
        method: "PATCH",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ slot, itemId }),
      }),
    );
    assert.equal(eq.status, 200);
    assert.equal(eq.body.equipped[slot], itemId);
    assert.ok(eq.body.stats.power > initialPower);

    // Confirma persistência ao reabrir a mochila
    const reloaded = await json(await fetch(`${api.base}/backpack`, { headers: { authorization: `Bearer ${token}` } }));
    assert.equal(reloaded.body.equipped[slot], itemId);

    // Desequipar
    const uneq = await json(
      await fetch(`${api.base}/backpack/equip`, {
        method: "PATCH",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ slot, itemId: null }),
      }),
    );
    assert.equal(uneq.status, 200);
    assert.equal(uneq.body.equipped[slot], undefined);
    assert.deepEqual(uneq.body.stats, initial.body.stats);
  });

  it("só repete itens após completar a coleção e soma a quantidade", async () => {
    const repo = new InMemoryRepository();
    for (let i = 0; i <= EQUIPMENT_IDS.length; i++) {
      await repo.saveMatch(record(String(i)));
      await repo.openChest(userId, String(i));
      const { quantities } = await repo.getLoot(userId);
      assert.equal(Object.keys(quantities).length, Math.min(i + 1, EQUIPMENT_IDS.length));
      assert.equal(
        Object.values(quantities).reduce((a, b) => a + b, 0),
        i + 1,
      );
    }
  });

  it("rejeita slot inválido ou item incompatível com o slot", async () => {
    const badSlot = await json(
      await fetch(`${api.base}/backpack/equip`, {
        method: "PATCH",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ slot: "boots", itemId: "bazooka_dragon" }),
      }),
    );
    assert.equal(badSlot.status, 400);

    const mismatch = await json(
      await fetch(`${api.base}/backpack/equip`, {
        method: "PATCH",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ slot: "hat", itemId: "bazooka_dragon" }),
      }),
    );
    assert.equal(mismatch.status, 400);
  });
});
