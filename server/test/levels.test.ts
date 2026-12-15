import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { experienceFor, levelProgress, MAX_LEVEL, MAX_XP, xpForLevel } from "@ddtank/shared";
import { levelColor } from "../../client/src/lib/levelColors.js";

describe("nível da conta", () => {
  it("começa com a barra vazia e aumenta em 20 XP o custo a cada nível", () => {
    assert.deepEqual(levelProgress(0), { level: 1, total: 0, current: 0, required: 100, percent: 0 });
    for (let i = 1; i < MAX_LEVEL; i++) {
      const start = xpForLevel(i);
      const next = xpForLevel(i + 1);
      assert.equal(next - start, 100 + 20 * (i - 1));
      assert.equal(levelProgress(next - 1).level, i);
      assert.equal(levelProgress(next).level, i + 1);
      assert.equal(levelProgress(next).current, 0);
    }
    assert.deepEqual(levelProgress(120), {
      level: 2,
      total: 120,
      current: 20,
      required: 120,
      percent: (100 * 20) / 120,
    });
  });
  it("soma resultados e bônus sem perder XP em uma derrota", () => {
    const stats = { wins: 1, losses: 2, draws: 1, totalKills: 3, mvpCount: 1 };
    assert.equal(experienceFor(stats), 325);
    assert.equal(experienceFor({ ...stats, wins: 500 }), MAX_XP);
  });
  it("trava no nível 60 com a barra cheia", () => {
    assert.equal(MAX_LEVEL, 60);
    assert.equal(MAX_XP, 40120);
    assert.deepEqual(levelProgress(MAX_XP + 1000), { level: 60, total: 40120, current: 0, required: 0, percent: 100 });
  });
  it("troca de cor a cada dez níveis e reserva o ouro para o 60", () => {
    const colors = ["Prata", "Verde", "Azul", "Violeta", "Laranja", "Vermelho", "Ouro"];
    for (let i = 1; i <= MAX_LEVEL; i++) assert.equal(levelColor(i).name, colors[Math.floor(i / 10)]);
  });
});
