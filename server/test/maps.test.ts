import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  carveCrater,
  generateTerrainMask,
  isSolidPixel,
  settlePlayerY,
  type MapId,
  type Player,
} from "@ddtank/shared";
import { planSpawns } from "../src/match/layout.js";

/** Zonas de nascimento de cada mapa novo (espelho de SPAWN_ZONES em layout.ts). */
const ZONES: Record<"fortress" | "skyruins" | "volcano", readonly [number, number][]> = {
  fortress: [
    [150, 520],
    [1080, 1450],
  ],
  skyruins: [
    [100, 470],
    [1130, 1500],
  ],
  volcano: [
    [0, 560],
    [1040, 1600],
  ],
};

const ffaPlayers = (n: number): Player[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, team: null }) as unknown as Player);

describe("mapas novos: spawns só nas zonas laterais", () => {
  for (const map of Object.keys(ZONES) as (keyof typeof ZONES)[]) {
    it(`${map}: 4 jogadores nascem só nas plataformas laterais`, () => {
      const mask = generateTerrainMask(map as MapId);
      const spawns = planSpawns(mask, "ffa", ffaPlayers(4), map);
      assert.equal(spawns.length, 4);
      for (const s of spawns) {
        const inZone = ZONES[map].some(([x0, x1]) => s.x >= x0 && s.x <= x1);
        assert.ok(inZone, `${map}: spawn em x=${s.x} fora das zonas laterais`);
      }
    });
  }
});

describe("fortress: obstáculo central", () => {
  it("a torre bloqueia a linha horizontal y=400 entre as plataformas", () => {
    const mask = generateTerrainMask("fortress");
    assert.equal(isSolidPixel(mask, 800, 400), true, "a torre deve ser sólida no centro");
    assert.equal(isSolidPixel(mask, 800, 300), false, "acima do topo da torre o ar é livre");
  });

  it("explosão no centro destrói parte da torre, mas não a base", () => {
    const mask = generateTerrainMask("fortress");
    carveCrater(mask, { x: 800, y: 400, radius: 56 });
    assert.equal(isSolidPixel(mask, 800, 400), false, "o centro da cratera é removido");
    assert.equal(isSolidPixel(mask, 800, 700), true, "a base da torre continua sólida");
  });

  it("plataforma aérea destruída deixa o personagem cair através dela", () => {
    const mask = generateTerrainMask("fortress");
    // Remove a plataforma aérea (y 210..245) sob x=780.
    carveCrater(mask, { x: 800, y: 228, radius: 45 });
    const landed = settlePlayerY(mask, 780, 150);
    assert.notEqual(landed, null, "deve haver chão abaixo (topo da torre)");
    assert.ok((landed as number) > 245, `caiu até y=${landed}, passando da plataforma`);
  });
});
