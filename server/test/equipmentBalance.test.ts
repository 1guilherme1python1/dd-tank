import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  combatBonuses,
  computeCharacterStats,
  CRITICAL_BONUS,
  DEFAULT_MAX_HP,
  EQUIPMENT_CATALOG,
  EQUIPMENT_IDS,
  EQUIPMENT_SLOTS,
  type EquippedLoadout,
  type EquipmentItem,
} from "@ddtank/shared";

const items = Object.values(EQUIPMENT_CATALOG);
const budget = { common: 6, rare: 7, epic: 8, legendary: 9 };

describe("Equilíbrio dos equipamentos", () => {
  it("mantém as regras originais da arena para uma conta nova", () => {
    const base = computeCharacterStats({});
    assert.equal(base.hp, DEFAULT_MAX_HP);
    assert.deepEqual(combatBonuses(base), { attackPercent: 0, defensePercent: 0, extraEnergy: 0, criticalPercent: 0 });
  });

  it("cada peça respeita os pontos da raridade e oferece uma vantagem no próprio espaço", () => {
    assert.equal(new Set(EQUIPMENT_IDS).size, items.length);
    for (const item of items) {
      assert.equal(EQUIPMENT_CATALOG[item.id], item);
      const { attack, defense, agility, luck, hp } = item.stats;
      assert.ok(Object.values(item.stats).every((n) => Number.isInteger(n) && n >= 0));
      assert.equal(agility % 2, 0, item.id);
      assert.equal(attack + defense + agility + luck + 2 * hp, budget[item.rarity], item.id);
      for (const other of items.filter((o) => o !== item && o.slot === item.slot)) {
        const keys = Object.keys(item.stats) as (keyof EquipmentItem["stats"])[];
        assert.ok(
          keys.some((k) => item.stats[k] > other.stats[k]),
          item.id + " sem vantagem sobre " + other.id,
        );
      }
    }
  });

  it("limita o dano médio e a resistência de cada combinação completa frente à conta inicial", () => {
    let sets: EquippedLoadout[] = [{}];
    for (const slot of EQUIPMENT_SLOTS) {
      const choices = items.filter((item) => item.slot === slot);
      assert.ok(choices.length > 0);
      sets = sets.flatMap((set) => choices.map(({ id }) => ({ ...set, [slot]: id })));
    }
    for (const set of sets) {
      const stats = computeCharacterStats(set);
      const b = combatBonuses(stats);
      // Antes de arredondar o dano e sem modificadores de habilidades.
      const damage = (1 + b.attackPercent / 100) * (1 + (CRITICAL_BONUS * b.criticalPercent) / 100);
      const resistance = stats.hp / DEFAULT_MAX_HP / (1 - b.defensePercent / 100);
      if (damage > 1.2 || resistance > 1.2 || b.extraEnergy > 15 || b.criticalPercent > 55)
        assert.fail(JSON.stringify({ set, damage, resistance, ...b }));
    }
  });
});
