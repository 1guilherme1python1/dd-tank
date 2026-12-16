import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  combatBonuses,
  MAX_DIRECT_DAMAGE,
  scaleDamage,
  MAX_FORGE,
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
const budget = { common: 6, rare: 10, epic: 16, legendary: 24 };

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
      for (const other of items.filter((o) => o !== item && o.slot === item.slot && item.rarity === o.rarity)) {
        const keys = Object.keys(item.stats) as (keyof EquipmentItem["stats"])[];
        assert.ok(
          keys.some((k) => item.stats[k] > other.stats[k]),
          item.id + " sem vantagem sobre " + other.id,
        );
      }
    }
  });

  it("compara Jade e Eclipse incluindo o investimento no ferreiro", () => {
    const base = computeCharacterStats({});
    const jade = computeCharacterStats({ clothing: "cloth_neko" });
    const eclipse = computeCharacterStats({ clothing: "cloth_eclipse" });
    const upgraded = computeCharacterStats({ clothing: "cloth_neko", levels: { clothing: 12 } });
    assert.equal(eclipse.power - jade.power, 32);
    assert.equal(upgraded.power - eclipse.power, 3);
    assert.equal(upgraded.defense - base.defense, 7.75);
  });

  it("aplica os tetos de combate mesmo com atributos extremos", () => {
    assert.deepEqual(combatBonuses({ attack: 500, defense: 500, agility: 500, luck: 500, hp: 150, power: 9999 }), {
      attackPercent: 35,
      defensePercent: 30,
      extraEnergy: 25,
      criticalPercent: 45,
    });
  });

  it("simula acertos diretos sem habilidades entre iniciante e veterano +12", () => {
    const veteran = computeCharacterStats({
      hat: "hat_crown",
      glasses: "glasses_star",
      hair: "hair_flame",
      clothing: "cloth_eclipse",
      weapon: "cannon_classic_legendary",
      offhand: "offhand_angel",
      ring: "ring_romance",
      wings: "wings_angel",
      levels: Object.fromEntries(EQUIPMENT_SLOTS.map((slot) => [slot, MAX_FORGE])),
    });
    const beginner = computeCharacterStats({});
    function hits(source: typeof beginner, target: typeof beginner, critical = false) {
      const damage = scaleDamage(
        MAX_DIRECT_DAMAGE,
        (1 + combatBonuses(source).attackPercent / 100) *
          (1 - combatBonuses(target).defensePercent / 100) *
          (critical ? 1 + CRITICAL_BONUS : 1),
      );
      return Math.ceil(target.hp / damage);
    }
    assert.equal(hits(beginner, beginner), 3);
    assert.equal(hits(beginner, veteran), 4);
    assert.equal(hits(veteran, beginner), 3);
    assert.equal(hits(veteran, beginner, true), 2);
  });

  it("limita dano e resistência frente à conta inicial em todos os conjuntos +0 e +12", () => {
    const choices = EQUIPMENT_SLOTS.map((slot) => items.filter((item) => item.slot === slot));
    for (const level of [0, MAX_FORGE]) {
      const set: EquippedLoadout = { levels: Object.fromEntries(EQUIPMENT_SLOTS.map((slot) => [slot, level])) };
      function check(index: number): void {
        if (index < EQUIPMENT_SLOTS.length) {
          for (const item of choices[index]) {
            set[item.slot] = item.id;
            check(index + 1);
          }
          return;
        }
        const stats = computeCharacterStats(set);
        const b = combatBonuses(stats);
        const damage = (1 + b.attackPercent / 100) * (1 + (CRITICAL_BONUS * b.criticalPercent) / 100);
        const resistance = stats.hp / DEFAULT_MAX_HP / (1 - b.defensePercent / 100);
        if (
          damage > (level ? 1.38 : 1.25) ||
          resistance > (level ? 1.61 : 1.37) ||
          stats.hp > 150 ||
          b.extraEnergy > 25 ||
          b.criticalPercent > 45
        )
          assert.fail(JSON.stringify({ set, damage, resistance, ...b }));
      }
      check(0);
    }
  });
});
