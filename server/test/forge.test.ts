import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BONUS, CHANCE, computeCharacterStats, quote, type ForgeRequest } from "@ddtank/shared";
import {
  equip,
  purchase,
  grantChest,
  initialForge,
  loadout,
  recycle,
  strengthen,
  ForgeError,
} from "../src/db/forge.js";

function fixture(level = 0) {
  const state = initialForge({ cannon_classic: 2 }, { weapon: "cannon_classic" });
  state.gold = 10000;
  state.materials = { stone1: 20, stone5: 3, luck: 2, protection: 2 };
  const copy = state.copies[1];
  copy.level = level;
  const request: ForgeRequest = { uid: copy.uid, attempts: 0, stones: ["stone1"], luck: false, protection: false };
  return { state, copy, request };
}

describe("Fortalecimento por cópia", () => {
  it("aplica os 12 bônus sem alterar a outra peça, nem ultrapassar +12", () => {
    const { state, copy, request } = fixture();
    for (let i = 0; i < 12; i++) {
      request.attempts = i;
      assert.equal(quote(copy, request).chance, CHANCE[i]);
      assert.equal(strengthen(state, request, () => 0).after, i + 1);
      assert.equal(computeCharacterStats(loadout(state)).attack, 54);
      equip(state, { slot: "weapon", itemId: copy.itemId, uid: copy.uid });
      assert.equal(computeCharacterStats(loadout(state)).attack, 54 + (4 * BONUS[i + 1]) / 100);
      equip(state, { slot: "weapon", itemId: copy.itemId, uid: state.copies[0].uid });
    }
    assert.throws(() => strengthen(state, { ...request, attempts: 12 }), ForgeError);
    assert.equal(state.gold, 6100);
    assert.equal(state.materials.stone1, 8);
  });
  it("acumula chance após falha, zera no sucesso e não rebaixa ao tentar +5", () => {
    const { state, copy, request } = fixture(4);
    assert.equal(strengthen(state, request, () => 99).after, 4);
    assert.equal(quote(copy, request).chance, 75);
    assert.throws(() => strengthen(state, request), ForgeError);
    assert.equal(strengthen(state, { ...request, attempts: 1 }, () => 74).after, 5);
    assert.equal(copy.failures, 0);
  });
  it("sorte, proteção, queda e consumo em falha", () => {
    const { state, copy, request } = fixture(11);
    const used: ForgeRequest = { ...request, luck: true, protection: true, stones: ["stone5", "stone5", "stone5"] };
    assert.equal(quote(copy, used).chance, 59);
    assert.equal(strengthen(state, used, () => 99).after, 11);
    assert.deepEqual(state.materials, { stone1: 20, stone5: 0, luck: 1, protection: 1 });
    const rolls = [99, 0];
    assert.equal(strengthen(state, { ...request, attempts: 1 }, () => rolls.shift()!).after, 10);
    assert.equal(copy.failures, 2);
  });
  it("rejeita materiais falsos, cópias desconhecidas e saldo insuficiente sem debitar", () => {
    const { state, request } = fixture(9);
    state.materials.stone5 = 1;
    const before = structuredClone(state);
    for (const patch of [
      { uid: "other" },
      { stones: [] },
      { stones: ["transfer"] },
      { stones: ["stone5", "stone5"] },
      { stones: Array(4).fill("stone1") },
      { luck: "true" },
    ]) {
      assert.throws(() => strengthen(state, { ...request, ...patch } as ForgeRequest), ForgeError);
      assert.deepEqual(state, before);
    }
    state.gold = 0;
    assert.throws(() => strengthen(state, request), ForgeError);
  });
  it("recicla só duplicatas +0 não equipadas, sem reutilizar a cópia", () => {
    const { state, copy } = fixture();
    assert.throws(() => recycle(state, state.copies[0].uid), ForgeError);
    copy.level = 1;
    assert.throws(() => recycle(state, copy.uid), ForgeError);
    copy.level = 0;
    recycle(state, copy.uid);
    assert.equal(state.copies.length, 1);
    assert.throws(() => recycle(state, copy.uid), ForgeError);
    assert.equal(state.gold, 10150);
  });
  it("entrega o bônus a cada cinco baús", () => {
    const state = initialForge();
    for (let i = 1; i <= 10; i++) {
      const reward = grantChest(state, false);
      assert.equal(reward.bundle.gold, 300);
      assert.equal(reward.bonus, i % 5 === 0);
      if (reward.bonus) assert.ok(reward.bundle.materials.stone5);
      assert.equal(
        Object.values(reward.bundle.materials).reduce((a, b) => a + b, 0),
        i % 5 ? 3 : 4,
      );
    }
    assert.equal(state.gold, 3000);
    assert.deepEqual(state.copies, []);
    assert.ok(Object.keys(state.materials).every((k) => /^stone[1-5]$/.test(k)));
  });
  it("compra amuletos e cópias distintas com saldo de partidas", () => {
    const state = initialForge();
    assert.throws(() => purchase(state, "luck", 0), ForgeError);
    for (let i = 0; i < 42; i++) grantChest(state, false);
    purchase(state, "cannon_classic", 0);
    purchase(state, "cannon_classic", 1);
    purchase(state, "luck", 2);
    purchase(state, "protection", 3);
    assert.notEqual(state.copies[0].uid, state.copies[1].uid);
    assert.equal(state.materials.luck, 1);
    assert.equal(state.materials.protection, 1);
    assert.equal(state.gold, 0);
  });
  it("exige o equivalente a 48 vitórias para comprar uma peça rara", () => {
    const state = initialForge();
    for (let i = 0; i < 47; i++) grantChest(state, true);
    assert.throws(() => purchase(state, "hat_pirate", 0), ForgeError);
    assert.equal(state.copies.length, 0);
    grantChest(state, true);
    purchase(state, "hat_pirate", 0);
    assert.equal(state.copies[0].itemId, "hat_pirate");
    assert.equal(state.gold, 0);
  });
});
