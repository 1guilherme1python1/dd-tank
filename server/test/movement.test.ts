import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_TERRAIN_SLOPE_DEG,
  PLAYER_RADIUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  clampAimToBounds,
  computeTerrainSlopeDeg,
  findSurfaceY,
  generateTerrainMask,
  getAimAngleBounds,
  settlePlayerY,
  stepPlayerHorizontal,
  type Facing,
} from "@ddtank/shared";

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

/** Chão com uma superfície por coluna: surface(x) é a primeira linha sólida. */
function surfaceMask(surface: (x: number) => number): Uint8Array {
  const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
  for (let x = 0; x < WORLD_WIDTH; x++) {
    for (let y = surface(x); y < WORLD_HEIGHT; y++) mask[y * WORLD_WIDTH + x] = 1;
  }
  return mask;
}

// Centro em (300, 481): os pés ficam em 499, logo acima da superfície de referência em 500.
const CENTER = { x: 300, y: 481 };

describe("inclinação do terreno", () => {
  it("terreno plano: inclinação 0 e cone padrão", () => {
    const mask = surfaceMask(() => 500);
    assert.equal(computeTerrainSlopeDeg(mask, CENTER.x, CENTER.y), 0);
    assert.deepEqual(getAimAngleBounds("right", 0), { min: 15, max: 65 });
    assert.deepEqual(getAimAngleBounds("left", 0), { min: 15, max: 65 });
  });

  it("chão que desce para a direita dá sinal positivo (26,6°)", () => {
    const mask = surfaceMask((x) => Math.round(500 + 0.5 * (x - 300)));
    assert.equal(computeTerrainSlopeDeg(mask, CENTER.x, CENTER.y), 26.6);
  });

  it("chão que sobe para a direita dá sinal negativo (-26,6°)", () => {
    const mask = surfaceMask((x) => Math.round(500 - 0.5 * (x - 300)));
    assert.equal(computeTerrainSlopeDeg(mask, CENTER.x, CENTER.y), -26.6);
  });

  it("cratera íngreme usa a amostra de ±8 px: degrau de 30 px dá atan(30/16) ≈ 61,9°", () => {
    const up = surfaceMask((x) => (x < 300 ? 485 : 515));
    assert.equal(computeTerrainSlopeDeg(up, CENTER.x, CENTER.y), 61.9);
    const down = surfaceMask((x) => (x < 300 ? 515 : 485));
    assert.equal(computeTerrainSlopeDeg(down, CENTER.x, CENTER.y), -61.9);
  });

  it("borda sem chão do lado direito usa os pés como referência", () => {
    const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
    for (let x = 0; x < 305; x++) for (let y = 500; y < WORLD_HEIGHT; y++) mask[y * WORLD_WIDTH + x] = 1;
    // Lado esquerdo tem chão em 500; o direito é abismo, então vale o pé em 499: atan2(-1, 16) ≈ -3,6°.
    assert.equal(computeTerrainSlopeDeg(mask, CENTER.x, CENTER.y), -3.6);
  });

  it("sem chão nenhum na janela devolve 0", () => {
    assert.equal(computeTerrainSlopeDeg(new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT), CENTER.x, CENTER.y), 0);
  });

  it("a janela desloca pela inclinação no sentido em que o personagem olha", () => {
    // Olhando morro acima a janela sobe (35°..85°); morro abaixo, desce (-5°..45°).
    assert.deepEqual(getAimAngleBounds("right", -20), { min: 35, max: 85 });
    assert.deepEqual(getAimAngleBounds("right", 20), { min: -5, max: 45 });
    assert.deepEqual(getAimAngleBounds("left", 20), { min: 35, max: 85 });
  });

  it("a janela nunca passa dos limites globais [-45, 130] e o deslocamento para em ±65°", () => {
    assert.deepEqual(getAimAngleBounds("right", 45), { min: -30, max: 20 });
    assert.deepEqual(getAimAngleBounds("right", -45), { min: 60, max: 110 });
    // Inclinação máxima: a janela chega a [80, 130], com tiro de costas.
    assert.deepEqual(getAimAngleBounds("right", -65), { min: 80, max: 130 });
    assert.deepEqual(getAimAngleBounds("right", 65), { min: -45, max: 5 });
  });

  it("a janela tem sempre 50° de largura (min < max) em qualquer inclinação", () => {
    for (const facing of ["left", "right"] as const) {
      for (let slope = -MAX_TERRAIN_SLOPE_DEG; slope <= MAX_TERRAIN_SLOPE_DEG; slope += 1) {
        const b = getAimAngleBounds(facing, slope);
        assert.ok(b.min < b.max, `min < max falhou em ${facing} ${slope}°`);
        assert.equal(b.max - b.min, 50, `largura errada em ${facing} ${slope}°`);
        assert.ok(b.min >= -45 && b.max <= 130, `janela fora dos limites globais em ${facing} ${slope}°`);
      }
    }
  });

  it("clampAimToBounds prende o ângulo ao cone nos dois sentidos", () => {
    const b = getAimAngleBounds("right", 20);
    assert.equal(clampAimToBounds(200, b), b.max);
    assert.equal(clampAimToBounds(-200, b), b.min);
    assert.equal(clampAimToBounds(10, b), 10);
  });
});

/** Anda `calls` vezes na direção dada, parando se bloquear ou cair. */
function walk(mask: Uint8Array, from: { x: number; y: number }, direction: Facing, calls: number) {
  let { x, y } = from;
  let steps = 0;
  let fellOut = false;
  for (let i = 0; i < calls; i++) {
    const s = stepPlayerHorizontal(mask, x, y, direction);
    if (!s.moved) break;
    x = s.x;
    y = s.y;
    steps++;
    if (s.fellOut) {
      fellOut = true;
      break;
    }
  }
  return { x, y, steps, fellOut };
}

/** Assenta o personagem em x a partir do alto, como faz ao nascer ou cair. */
function settledAt(mask: Uint8Array, x: number): { x: number; y: number } {
  const y = settlePlayerY(mask, x, 0);
  if (y === null) throw new Error(`sem chão em x=${x}`);
  return { x, y };
}

describe("movimento suave sobre o relevo", () => {
  it("vale côncavo: anda livremente para a esquerda e para a direita", () => {
    // Fundo em x = 300; os lados sobem 0,6 px por px (cerca de 31°).
    const mask = surfaceMask((x) => Math.max(0, 500 - Math.round(0.6 * Math.abs(x - 300))));
    const start = settledAt(mask, 300);

    const right = walk(mask, start, "right", 10);
    assert.equal(right.steps, 10, "devia andar 10 passos para a direita");
    assert.equal(right.fellOut, false);

    const left = walk(mask, start, "left", 10);
    assert.equal(left.steps, 10, "devia andar 10 passos para a esquerda");
    assert.equal(left.fellOut, false);
  });

  it("vale real do mapa meadow: anda nos dois sentidos sem travar", () => {
    const mask = generateTerrainMask("meadow");
    // Procura um fundo de vale suave: os pontos a 14 px dos dois lados estão 2 a 8 px mais altos.
    let spot: number | null = null;
    for (let x = 120; x < WORLD_WIDTH - 120 && spot === null; x++) {
      const s = findSurfaceY(mask, x, 0);
      const l = findSurfaceY(mask, x - 14, 0);
      const r = findSurfaceY(mask, x + 14, 0);
      if (s === null || l === null || r === null) continue;
      if (l - s >= -8 && l - s <= -2 && r - s >= -8 && r - s <= -2) spot = x;
    }
    assert.ok(spot !== null, "meadow deveria ter um vale suave para o teste");

    const start = settledAt(mask, spot);
    assert.equal(walk(mask, start, "right", 8).steps, 8, "travou indo para a direita");
    assert.equal(walk(mask, start, "left", 8).steps, 8, "travou indo para a esquerda");
  });

  it("sobe uma rampa suave de cerca de 30°", () => {
    // Plano até x = 300, depois sobe 0,6 px por px para a direita.
    const mask = surfaceMask((x) => (x < 300 ? 500 : Math.round(500 - 0.6 * (x - 300))));
    const start = settledAt(mask, 300);

    const up = walk(mask, start, "right", 10);
    assert.equal(up.steps, 10, "travou na rampa");
    assert.ok(up.y < start.y, "devia ter subido");
  });

  it("desce uma rampa suave sem cair", () => {
    const mask = surfaceMask((x) => (x < 300 ? 500 : Math.round(500 + 0.6 * (x - 300))));
    const start = settledAt(mask, 300);

    const down = walk(mask, start, "right", 10);
    assert.equal(down.steps, 10);
    assert.equal(down.fellOut, false);
    assert.ok(down.y > start.y, "devia ter descido");
  });

  it("parede alta (60 px) bloqueia sem atravessar", () => {
    const mask = surfaceMask(() => 500);
    for (let y = 440; y < 500; y++) for (let x = 304; x < WORLD_WIDTH; x++) mask[y * WORLD_WIDTH + x] = 1;
    // Posição explícita no chão, longe o bastante da parede para o corpo não começar sobreposto.
    const start = { x: 270, y: 481 };

    const res = walk(mask, start, "right", 10);
    // Colisão pelos pés: o corpo pode encostar até ~12 px dentro da parede, mas não a atravessa.
    assert.ok(res.x < 304, `atravessou a parede: x=${res.x}`);
    assert.ok(res.x >= start.x, "devia ter andado até a parede");
  });

  it("teto baixo bloqueia a caminhada", () => {
    const mask = surfaceMask(() => 500);
    // Teto logo acima da cabeça (linhas 455 a 470), à frente do personagem.
    for (let y = 455; y <= 470; y++) for (let x = 304; x < 400; x++) mask[y * WORLD_WIDTH + x] = 1;
    const start = { x: 270, y: 481 };

    // O teto começa em x = 304; a cabeça encosta nele antes disso e o personagem para.
    const res = walk(mask, start, "right", 10);
    assert.ok(res.x < 304, `passou sob o teto: x=${res.x}`);
  });

  it("sair da borda de uma ilha continua caindo no abismo", () => {
    const mask = surfaceMask(() => 500);
    for (let y = 0; y < WORLD_HEIGHT; y++) for (let x = 304; x < WORLD_WIDTH; x++) mask[y * WORLD_WIDTH + x] = 0;
    const start = settledAt(mask, 300);

    const res = walk(mask, start, "right", 10);
    assert.equal(res.fellOut, true, "devia cair no abismo");
  });
});

describe("regressão: caminhada travada para a frente", () => {
  it("rampa de 45° (1 px por px) sobe sem travar", () => {
    const mask = surfaceMask((x) => (x < 300 ? 500 : Math.round(500 - (x - 300))));
    const start = settledAt(mask, 300);

    const up = walk(mask, start, "right", 40);
    assert.equal(up.steps, 40, `travou na rampa de 45° em x=${up.x}`);
    assert.ok(up.y < start.y - 30, "devia ter subido bastante");
  });

  it("parede de 30 px bloqueia sem ser escalada nem atravessada", () => {
    const mask = surfaceMask(() => 500);
    // Parede de 30 px: topo em y = 469, base no chão (500). Mais alta que o degrau de 12 px.
    fill(mask, 469, 499, 304, WORLD_WIDTH);
    const start = { x: 270, y: 481 };

    const res = walk(mask, start, "right", 50);
    assert.ok(res.x < 304, `atravessou a parede: x=${res.x}`);
    assert.ok(res.x >= start.x, "devia ter andado até a parede");
    assert.equal(res.y, start.y, "não devia ter escalado a parede");
  });

  it("vale real do meadow: anda do início ao fim da arena nos dois sentidos", () => {
    const mask = generateTerrainMask("meadow");
    const start = settledAt(mask, 120);

    const right = walk(mask, start, "right", 2000);
    assert.equal(right.fellOut, false);
    assert.ok(right.x >= 1450, `travou indo para a direita em x=${right.x}`);

    const left = walk(mask, { x: right.x, y: right.y }, "left", 2000);
    assert.equal(left.fellOut, false);
    assert.ok(left.x <= 150, `travou indo para a esquerda em x=${left.x}`);
  });
});
