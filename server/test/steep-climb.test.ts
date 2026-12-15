import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PLAYER_RADIUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  carveCrater,
  computeTerrainSlopeDeg,
  getAimAngleBounds,
  settlePlayerY,
  simulateShot,
  stepPlayerHorizontal,
} from "@ddtank/shared";

function flatMask(ground: number): Uint8Array {
  const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
  for (let y = ground; y < WORLD_HEIGHT; y++) mask.fill(1, y * WORLD_WIDTH, (y + 1) * WORLD_WIDTH);
  return mask;
}

describe("subida da parede interna de uma cratera", () => {
  it("o personagem sobe a parede da cratera até inclinação acima de 45°", () => {
    // Cratera padrão (raio 56) aberta no chão em x=800. O personagem começa no fundo e anda para a direita.
    const ground = 500;
    const mask = flatMask(ground);
    carveCrater(mask, { x: 800, y: ground, radius: 56 });
    let x = 800;
    let y = settlePlayerY(mask, x, ground - 60) ?? ground - PLAYER_RADIUS;
    let maxSlope = 0;
    for (let i = 0; i < 400; i++) {
      const step = stepPlayerHorizontal(mask, x, y, "right");
      if (!step.moved) break;
      x = step.x;
      y = step.y;
      // A parede da direita sobe, então a inclinação é negativa: mede-se o módulo.
      maxSlope = Math.max(maxSlope, Math.abs(computeTerrainSlopeDeg(mask, x, y)));
    }
    assert.ok(maxSlope > 45, `inclinação máxima alcançada ${maxSlope}° (esperado acima de 45°)`);
    assert.ok(x > 800 + 20, `não saiu do fundo: x=${x.toFixed(1)}`);
  });
});

describe("janela de mira com tiro de costas", () => {
  it("em inclinação extrema, a janela passa de 90° e o tiro sai para trás", () => {
    // Olhando para a direita, numa parede que sobe com inclinação máxima: a janela sobe até 130°.
    const b = getAimAngleBounds("right", -65);
    assert.ok(b.max > 90, `janela termina em ${b.max}°`);
    assert.deepEqual(b, { min: 80, max: 130 });

    // Sem obstáculo, um ângulo de 120° para a direita manda o projétil para a esquerda (trás do personagem).
    const mask = flatMask(500);
    const shooter = { playerId: "p", x: 800, y: 500 - PLAYER_RADIUS, facing: "right" as const };
    const back = simulateShot({ mask, shooter, players: [], angle: 120, power: 60, wind: 0 });
    assert.ok(back.trajectory[2].x < back.trajectory[0].x, "ângulo de 120° deve ir para trás");

    const front = simulateShot({ mask, shooter, players: [], angle: 60, power: 60, wind: 0 });
    assert.ok(front.trajectory[2].x > front.trajectory[0].x, "ângulo de 60° vai para a frente");
  });
});
