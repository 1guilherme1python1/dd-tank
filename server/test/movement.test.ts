import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PLAYER_RADIUS, WORLD_HEIGHT, WORLD_WIDTH, settlePlayerY, stepPlayerHorizontal } from "@ddtank/shared";

const R = PLAYER_RADIUS;

/** Preenche as linhas [fromY, toY] nas colunas [fromX, toX) com terreno sólido. */
function fill(mask: Uint8Array, fromY: number, toY: number, fromX = 0, toX = WORLD_WIDTH): void {
  for (let y = fromY; y <= toY; y++) {
    for (let x = fromX; x < toX; x++) mask[y * WORLD_WIDTH + x] = 1;
  }
}

describe("apoio dos pés", () => {
  it("um único pixel sólido na borda não segura o personagem", () => {
    const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
    mask[500 * WORLD_WIDTH + 306] = 1; // pixel isolado na linha 500, fora da largura de apoio
    fill(mask, 510, WORLD_HEIGHT - 1);

    assert.equal(settlePlayerY(mask, 300, 400), 510 - R - 1, "cai até o chão firme");
  });

  it("três colunas sólidas sob os pés já seguram", () => {
    const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
    fill(mask, 500, 500, 304, 307); // colunas 304..306 na linha 500
    fill(mask, 510, WORLD_HEIGHT - 1);

    assert.equal(settlePlayerY(mask, 300, 400), 500 - R - 1);
  });

  it("sem apoio até o fundo do mapa devolve null", () => {
    const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
    assert.equal(settlePlayerY(mask, 300, 100), null);
  });
});

describe("stepPlayerHorizontal", () => {
  it("anda 4 px em chão plano, sem mudar de altura", () => {
    const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
    fill(mask, 500, WORLD_HEIGHT - 1);

    assert.deepEqual(stepPlayerHorizontal(mask, 300, 481, "right"), { moved: true, x: 304, y: 481, fellOut: false });
    assert.deepEqual(stepPlayerHorizontal(mask, 300, 481, "left"), { moved: true, x: 296, y: 481, fellOut: false });
  });

  it("sobe um degrau de até MAX_CLIMB_PX (5 px neste caso)", () => {
    const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
    fill(mask, 500, WORLD_HEIGHT - 1, 0, 400);
    fill(mask, 495, WORLD_HEIGHT - 1, 400, WORLD_WIDTH);

    const step = stepPlayerHorizontal(mask, 398, 481, "right");
    assert.equal(step.moved, true);
    assert.equal(step.x, 402);
    assert.equal(step.y, 495 - R - 1);
    assert.equal(step.fellOut, false);
  });

  it("parede mais alta que o degrau bloqueia sem gastar o passo", () => {
    const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
    fill(mask, 500, WORLD_HEIGHT - 1);
    fill(mask, 440, 499, 304, WORLD_WIDTH); // parede de 60 px

    assert.deepEqual(stepPlayerHorizontal(mask, 300, 481, "right"), { moved: false, x: 300, y: 481, fellOut: false });
  });

  it("cai da borda e morre no abismo quando não há chão na nova coluna", () => {
    const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
    // Borda termina em x=303: a nova coluna (308) só tem 2 colunas de apoio na faixa dos pés.
    fill(mask, 500, WORLD_HEIGHT - 1, 0, 304);

    const step = stepPlayerHorizontal(mask, 304, 481, "right");
    assert.equal(step.moved, true);
    assert.equal(step.fellOut, true);
    assert.equal(step.y, WORLD_HEIGHT + R);
  });

  it("não sai dos limites horizontais da arena", () => {
    const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
    fill(mask, 500, WORLD_HEIGHT - 1);

    assert.equal(stepPlayerHorizontal(mask, R, 481, "left").moved, false);
  });
});
