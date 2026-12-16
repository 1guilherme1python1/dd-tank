import assert from "node:assert/strict";
import { it } from "node:test";
import {
  WEAPON_VARIANTS,
  requiredLevel,
  shopPrice,
  RARITIES,
  xpForLevel,
  characterLook,
  EQUIPMENT_CATALOG,
  DEFAULT_AVATAR_ID,
} from "@ddtank/shared";
import { initialForge, loadout, purchase, equip, ForgeError } from "../src/db/forge.js";
for (const [family, ids] of Object.entries(WEAPON_VARIANTS)) {
  it(family + " mantém o desenho e exige o nível de cada raridade", () => {
    assert.equal(ids.length, 4);
    let previous = 0;
    ids.forEach((id, index) => {
      const level = [1, 15, 35, 55][index],
        price = [4_200, 24_000, 80_000, 360_000][index];
      const xp = xpForLevel(level);
      const item = EQUIPMENT_CATALOG[id];
      assert.equal(item.rarity, RARITIES[index]);
      assert.equal(requiredLevel(id), level);
      assert.equal(shopPrice(id), price);
      const total = Object.values(item.stats).reduce((a, b) => a + b, 0);
      assert.ok(total > previous);
      previous = total;
      const state = initialForge();
      state.gold = price;
      if (level > 1) {
        assert.throws(() => purchase(state, id, 0, xp - 1), ForgeError);
        assert.equal(state.gold, price);
        assert.equal(state.copies.length, 0);
      }
      purchase(state, id, 0, xp);
      assert.equal(state.gold, 0);
      const req = { slot: "weapon", itemId: id } as const;
      if (level > 1) assert.throws(() => equip(state, req, xp - 1), ForgeError);
      equip(state, req, xp);
      state.copies[0].level = 8;
      if (level > 1) assert.deepEqual(loadout(state, xp - 1), {});
      const equipped = loadout(state, xp);
      assert.equal(equipped.weapon, id);
      assert.equal(equipped.levels?.weapon, 8);
      const look = characterLook(DEFAULT_AVATAR_ID, equipped);
      assert.equal(look.gear.weapon, family);
      assert.equal(look.weaponRarity, item.rarity);
    });
  });
}
