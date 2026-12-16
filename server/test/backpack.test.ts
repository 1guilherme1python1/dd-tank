import type { MatchRecord } from "../src/db/types.js";
import { STONES, type EquipmentId } from "@ddtank/shared";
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
    assert.equal(await api.repo.claimChest("outra-conta", "one"), null);
    const [first, retry] = await Promise.all([open("one"), open("one")]);
    assert.equal(first.status, 200);
    assert.deepEqual(first, retry);
    assert.equal(first.body.bundle.gold, 300);
    assert.equal(first.body.itemId, undefined);
    assert.deepEqual(first.body.backpack.inventory, []);
    assert.deepEqual(await api.repo.getLoot(userId), { quantities: {}, chests: [] });
    const itemId: EquipmentId = "cannon_classic";
    const { slot } = EQUIPMENT_CATALOG[itemId];
    const buy = (product: string) =>
      fetch(api.base + "/shop/buy", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer " + token },
        body: JSON.stringify({ product, serial: 0, price: 0, level: 12 }),
      }).then(json);
    assert.equal((await buy("invalid")).status, 409);
    assert.equal((await buy("cloth_knight")).status, 409);
    assert.equal((await buy(itemId)).status, 409);
    for (let i = 1; i < 14; i++) {
      if (i === 13) assert.equal((await buy(itemId)).status, 409);
      await api.repo.saveMatch(record("shop-" + i));
      await open("shop-" + i);
    }
    const orders = await Promise.all([buy(itemId), buy(itemId)]);
    assert.deepEqual(orders.map((r) => r.status).sort(), [200, 409]);
    const bought = orders.find((r) => r.status === 200)!.body;
    assert.equal(bought.forge.gold, 0);
    assert.equal(bought.forge.copies[0].level, 0);
    assert.deepEqual(bought.quantities, { [itemId]: 1 });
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

  it("todos recebem moedas e pedras, com bônus só para quem vence", async () => {
    const repo = new InMemoryRepository();
    const battle = record("team");
    battle.participants = (["WIN", "WIN", "LOSS", "LOSS"] as const).map((outcome, i) => ({
      ...battle.participants[0],
      outcome,
      userId: "player" + i,
    }));
    await repo.saveMatch(battle);
    for (const p of battle.participants) {
      const reward = await repo.claimChest(p.userId, battle.id);
      assert.ok(reward);
      assert.equal(reward.bundle.gold, p.outcome === "WIN" ? 500 : 300);
      assert.equal(
        Object.values(reward.bundle.materials).reduce((a, b) => a + b, 0),
        3,
      );
      assert.ok(Object.keys(reward.bundle.materials).every((key) => STONES.some((s) => s === key)));
      assert.deepEqual(await repo.claimChest(p.userId, battle.id), reward);
      const state = await repo.getForge(p.userId);
      assert.equal(state.opened, 1);
      assert.equal(state.copies.length, 0);
      assert.equal(state.gold, reward.bundle.gold);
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

  it("sorteia no servidor e cobra uma única vez ao repetir uma tentativa", async () => {
    await api.repo.saveMatch(record("forge"));
    for (let i = 0; i < 14; i++) {
      await api.repo.saveMatch(record("forge-extra-" + i));
      await open("forge-extra-" + i);
    }
    const chest = await open("forge");
    const buy = await json(
      await fetch(api.base + "/shop/buy", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer " + token },
        body: JSON.stringify({ product: "cannon_classic", serial: chest.body.backpack.forge.purchases ?? 0 }),
      }),
    );
    assert.equal(buy.status, 200);
    const backpack = buy.body;
    const uid = backpack.forge.copies.at(-1).uid;
    const attempt = (auth: boolean) =>
      fetch(api.base + "/backpack/strengthen", {
        method: "POST",
        headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer " + token } : {}) },
        body: JSON.stringify({
          uid,
          attempts: 0,
          stones: ["stone1"],
          luck: false,
          protection: false,
          level: 12,
          gold: -1000,
        }),
      });
    assert.equal((await attempt(false)).status, 401);
    const results = await Promise.all([attempt(true), attempt(true)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const state = await api.repo.getForge(userId);
    assert.equal(state.copies.find((c) => c.uid === uid)?.level, 1);
    assert.equal(state.gold, backpack.forge.gold - 50);
    assert.equal(state.materials.stone1, backpack.forge.materials.stone1 - 1);
  });
  it("ignora nível enviado pelo cliente na compra e ao equipar", async () => {
    await api.repo.changeForge(userId, (state) => {
      state.gold = 360_000;
      state.copies.push({ uid: "locked", itemId: "bazooka_dragon", level: 7, attempts: 7, failures: 0 });
    });
    const before = await api.repo.getForge(userId);
    const headers = { "content-type": "application/json", authorization: "Bearer " + token };
    const fake = { experience: 999999, level: 60 };
    const buy = await fetch(api.base + "/shop/buy", {
      method: "POST",
      headers,
      body: JSON.stringify({ ...fake, product: "bazooka_dragon", serial: before.purchases ?? 0 }),
    });
    assert.equal(buy.status, 409);
    assert.match(await buy.text(), /nível 55/);
    const wear = await fetch(api.base + "/backpack/equip", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ ...fake, slot: "weapon", itemId: "bazooka_dragon", uid: "locked" }),
    });
    assert.equal(wear.status, 403);
    assert.match(await wear.text(), /nível 55/);
    assert.deepEqual(await api.repo.getForge(userId), before);
  });
});
