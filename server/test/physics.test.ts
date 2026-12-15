import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DAMAGE_RADIUS,
  MAX_DIRECT_DAMAGE,
  MIN_SPLASH_DAMAGE,
  PLAYER_RADIUS,
  PROJECTILE_RADIUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  calculateBlastDamages,
  powerToSpeed,
  simulateShot,
  type ShotBody,
} from "@ddtank/shared";

const empty = () => new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
const shooter = (x: number, y: number) => ({ playerId: "shooter", x, y, facing: "right" as const });

describe("física do projétil", () => {
  it("potência mapeia linearmente para a velocidade de saída", () => {
    assert.equal(powerToSpeed(1), 100);
    assert.equal(powerToSpeed(100), 980);
    assert.equal(powerToSpeed(0), 100, "abaixo do mínimo é limitado");
  });

  it("tiro de força 5 é curto: cai perto do atirador, longe do meio da arena", () => {
    // Terreno plano em y=700; o atirador fica em y=600 (pés em 618). Ângulo 45° (alcance máximo para a força).
    const mask = empty();
    for (let y = 700; y < WORLD_HEIGHT; y++) for (let x = 0; x < WORLD_WIDTH; x++) mask[y * WORLD_WIDTH + x] = 1;
    const sim = simulateShot({ mask, shooter: shooter(200, 600), players: [], angle: 45, power: 5, wind: 0 });
    assert.equal(sim.impact.type, "TERRAIN");
    assert.ok(sim.impact.x - 200 < 180, `impacto a ${sim.impact.x - 200} px, esperado < 180`);
  });

  it("tiro de força 100 continua cruzando a arena", () => {
    const mask = empty();
    for (let y = 700; y < WORLD_HEIGHT; y++) for (let x = 0; x < WORLD_WIDTH; x++) mask[y * WORLD_WIDTH + x] = 1;
    const sim = simulateShot({ mask, shooter: shooter(100, 600), players: [], angle: 45, power: 100, wind: 0 });
    // Sai pela lateral ou cai muito à frente: passa de 1000 px do atirador.
    const reach = sim.impact.x - 100;
    assert.ok(reach > 1000, `alcance de ${reach} px, esperado > 1000`);
  });

  it("descreve um arco: sobe, atinge o topo e desce", () => {
    const sim = simulateShot({
      mask: empty(),
      shooter: shooter(200, 600),
      players: [],
      angle: 45,
      power: 60,
      wind: 0,
    });
    const ys = sim.trajectory.map((p) => p.y);
    const apex = ys.indexOf(Math.min(...ys));
    assert.ok(apex > 0 && apex < ys.length - 1, "o ponto mais alto fica no meio do voo");
    assert.equal(sim.impact.type, "OUT_OF_BOUNDS");
  });

  it("vento positivo empurra o tiro para a direita e vento negativo para a esquerda", () => {
    const base = { mask: empty(), shooter: shooter(200, 600), players: [] as ShotBody[], angle: 45, power: 60 };
    const right = simulateShot({ ...base, wind: 5 }).impact.x;
    const none = simulateShot({ ...base, wind: 0 }).impact.x;
    const left = simulateShot({ ...base, wind: -5 }).impact.x;
    assert.ok(right > none && none > left, `esperado right > none > left, veio ${right} ${none} ${left}`);
  });

  it("tiro alto sai pelo topo aberto e volta a bater no terreno", () => {
    const mask = empty();
    for (let y = 700; y < WORLD_HEIGHT; y++) for (let x = 0; x < WORLD_WIDTH; x++) mask[y * WORLD_WIDTH + x] = 1;
    const sim = simulateShot({
      mask,
      shooter: shooter(300, 650),
      players: [],
      angle: 85,
      power: 100,
      wind: 0,
    });
    assert.ok(Math.min(...sim.trajectory.map((p) => p.y)) < 0, "o projétil passa acima do topo");
    assert.equal(sim.impact.type, "TERRAIN");
    assert.ok(sim.impact.y >= 700, "cai de volta sobre o chão");
  });

  it("sai pela lateral direita como OUT_OF_BOUNDS", () => {
    const sim = simulateShot({
      mask: empty(),
      shooter: shooter(1500, 300),
      players: [],
      angle: 10,
      power: 100,
      wind: 0,
    });
    assert.equal(sim.impact.type, "OUT_OF_BOUNDS");
    assert.ok(sim.impact.x > WORLD_WIDTH);
  });

  it("acerta um jogador no caminho (colisão direta)", () => {
    const base = { mask: empty(), shooter: shooter(200, 600), angle: 0, power: 50, wind: 0 };
    const free = simulateShot({ ...base, players: [] });
    const point = free.trajectory.reduce((best, p) => (Math.abs(p.x - 600) < Math.abs(best.x - 600) ? p : best));

    const target: ShotBody = { playerId: "target", x: 600, y: point.y, alive: true };
    const sim = simulateShot({ ...base, players: [target] });
    assert.equal(sim.impact.type, "PLAYER");
    assert.ok(Math.abs(sim.impact.x - 600) < 30);
  });

  it("não se acerta no frame 0: a carência do atirador evita a auto-colisão de largada", () => {
    const self: ShotBody = { playerId: "shooter", x: 200, y: 600, alive: true };
    const sim = simulateShot({ mask: empty(), shooter: shooter(200, 600), players: [self], angle: 0, power: 50, wind: 0 });
    assert.notEqual(sim.impact.type, "PLAYER");
    assert.ok(PLAYER_RADIUS + PROJECTILE_RADIUS > 0);
  });
});

describe("dano da explosão", () => {
  const impact = { x: 500, y: 500 };
  const body = (playerId: string, x: number, team: "RED" | "BLUE" | null = null, alive = true): ShotBody & {
    team: "RED" | "BLUE" | null;
  } => ({ playerId, x, y: 500, alive, team });

  it("dano máximo no centro, mínimo na borda, nada fora do raio", () => {
    const shooterRef = { playerId: "shooter", team: null };
    const hits = calculateBlastDamages(
      impact,
      [body("centro", 500), body("borda", 500 + PLAYER_RADIUS + DAMAGE_RADIUS), body("longe", 800)],
      shooterRef,
      "ffa",
      false,
    );
    assert.deepEqual(hits, [
      { playerId: "centro", amount: MAX_DIRECT_DAMAGE },
      { playerId: "borda", amount: MIN_SPLASH_DAMAGE },
    ]);
  });

  it("2v2 sem fogo amigo: companheiro não sofre dano, o próprio atirador sofre", () => {
    const shooterRef = { playerId: "shooter", team: "RED" as const };
    const players = [body("shooter", 500, "RED"), body("mate", 500, "RED"), body("enemy", 500, "BLUE")];
    const hits = calculateBlastDamages(impact, players, shooterRef, "2v2", false);
    assert.deepEqual(
      hits.map((h) => h.playerId),
      ["shooter", "enemy"],
    );
  });

  it("2v2 com fogo amigo ligado: companheiro também sofre", () => {
    const shooterRef = { playerId: "shooter", team: "RED" as const };
    const hits = calculateBlastDamages(impact, [body("shooter", 500, "RED"), body("mate", 500, "RED")], shooterRef, "2v2", true);
    assert.deepEqual(hits, [
      { playerId: "shooter", amount: MAX_DIRECT_DAMAGE },
      { playerId: "mate", amount: MAX_DIRECT_DAMAGE },
    ]);
  });

  it("jogadores mortos não recebem dano", () => {
    const hits = calculateBlastDamages(impact, [body("morto", 500, null, false)], { playerId: "x", team: null }, "ffa", false);
    assert.deepEqual(hits, []);
  });
});
