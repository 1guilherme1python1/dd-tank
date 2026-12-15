import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_MAX_HP,
  MAX_DIRECT_DAMAGE,
  calculateBlastDamages,
  combatDamageMultiplier,
  scaleDamage,
} from "@ddtank/shared";

const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `esperado ${expected}, veio ${actual}`);

describe("empilhamento de dano: bônus somam sobre 1.0", () => {
  it("Power das habilidades soma entre si (+50% e +20% = 1.7, não 1.5 × 1.2)", () => {
    close(combatDamageMultiplier(["power_50", "power_20"]), 1.7);
  });

  it("POWER armado soma aos bônus de Power (+80% + 50% = 2.3)", () => {
    close(combatDamageMultiplier(["power_50"], true), 2.3);
    close(combatDamageMultiplier([], true), 1.8);
  });

  it("tiros múltiplos compensam por multiplicação, sem explodir o dano", () => {
    // +2 (3 projéteis, fator 0.6) com +50% e +20%: (1 + 0.5 + 0.2) × 0.6 = 1.02.
    close(combatDamageMultiplier(["attack_plus_2", "power_50", "power_20"]), 1.02);
  });
});

describe("combo pesado não elimina alvo com vida cheia em um turno", () => {
  it("3 projéteis em cheio em alvo com DEFAULT_MAX_HP não zeram a vida", () => {
    assert.equal(DEFAULT_MAX_HP, 250);
    const multiplier = combatDamageMultiplier(["attack_plus_2", "power_50", "power_20"]);
    const target = { playerId: "alvo", team: null, x: 500, y: 500, alive: true };
    const impact = { x: 500, y: 500 };

    // Cada projétil cai no centro do alvo, então leva o dano máximo direto, já multiplicado.
    const [hit] = calculateBlastDamages(impact, [target], { playerId: "atirador", team: null }, "ffa", false);
    assert.equal(hit.amount, MAX_DIRECT_DAMAGE);
    const perShot = scaleDamage(hit.amount, multiplier);
    const total = 3 * perShot;

    assert.ok(total < DEFAULT_MAX_HP, `total ${total} deveria ser menor que ${DEFAULT_MAX_HP}`);
    assert.ok(DEFAULT_MAX_HP - total > 0, "o alvo continua vivo");
  });
});
