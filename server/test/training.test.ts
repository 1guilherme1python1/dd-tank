import { directionForKey } from "../../client/src/lib/directionKeys.js";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AVAILABLE_MAPS, generateTerrainMask, MAX_POWER, MIN_POWER, type MapId } from "@ddtank/shared";
import { CharacterMotion } from "../../client/src/lib/characterMotion.js";
import { walkTraining, trainingField, trainingShot, trainingState } from "../../client/src/lib/training.js";

function practice(mapId: MapId) {
  const mask = generateTerrainMask(mapId);
  const field = trainingField(mapId, mask);
  const state = trainingState(
    field,
    mapId,
    {
      id: "solo",
      username: "solo",
      avatarId: "red",
      displayName: "Solo",
      createdAt: new Date(0).toISOString(),
    },
    {},
    0,
  );
  assert.equal(state.players.length, 1);
  return { mask, field, player: state.players[0] };
}

describe("Treinamento solo", () => {
  it("usa as quatro setas e WASD do combate nas mesmas direções", () => {
    for (const [arrow, letter, direction] of [
      ["ArrowLeft", "A", "left"],
      ["ArrowRight", "D", "right"],
      ["ArrowUp", "W", "up"],
      ["ArrowDown", "S", "down"],
    ]) {
      assert.equal(directionForKey(arrow), direction);
      assert.equal(directionForKey(letter), direction);
    }
    assert.equal(directionForKey("Escape"), undefined);
  });

  for (const { id } of AVAILABLE_MAPS) {
    it(id + " permite acertar todos os alvos nas três condições de vento", () => {
      const { mask, field, player } = practice(id);
      for (const wind of [-2, 0, 2]) {
        const missing = new Set(field.targets);
        for (let angle = field.bounds.min; angle <= field.bounds.max && missing.size; angle++) {
          for (let power = MIN_POWER; power <= MAX_POWER; power++) {
            const { hit } = trainingShot(mask, { ...player, aimAngle: angle }, field.targets, power, wind);
            if (hit) missing.delete(hit);
          }
        }
        assert.equal(missing.size, 0, "Vento " + wind);
      }
    });
  }

  it("anda nos dois sentidos sem trocar os alvos ou sair da área de treino", () => {
    for (const { id } of AVAILABLE_MAPS) {
      const { field, mask } = practice(id);
      let moved = field;
      for (let i = 0; i < 140; i++) moved = walkTraining(mask, moved, "left");
      assert.equal(moved.facing, "left");
      assert.ok(moved.x >= 80 && moved.x < field.x);
      for (let i = 0; i < 140; i++) moved = walkTraining(mask, moved, "right");
      assert.equal(moved.facing, "right");
      assert.ok(moved.x > field.x && moved.x <= field.targets[0].x - 80);
      assert.equal(moved.targets, field.targets);
    }
  });

  it("suaviza os passos e encerra a caminhada no início do voo ou em um salto de posição", () => {
    const { player } = practice("meadow");
    const motion = new CharacterMotion();
    motion.sample(player, 100, true, false);
    const next = { ...player, x: player.x + 4 };
    const pose = motion.sample(next, 145, true, false);
    assert.ok(pose.x > player.x && pose.x < next.x && pose.walk > 0);
    assert.ok(motion.sample(next, 195, true, true).brace > 0);
    const fired = motion.sample(next, 210, false, false);
    assert.equal(fired.walk, 0);
    assert.equal(fired.x, next.x);
    assert.equal(motion.sample({ ...player, x: 600 }, 240, true, false).walk, 0);
  });

  it("sincroniza o rastejo com a distância e levanta ao carregar ou parar", () => {
    const { player } = practice("meadow");
    for (const dir of [-1, 1]) {
      const motion = new CharacterMotion();
      motion.sample(player, 100, true, false);
      const at = (i: number) => ({ ...player, x: player.x + dir * i * 4 });
      for (let i = 1; i <= 10; i++) motion.sample(at(i), 100 + i * 50, true, false);
      const crawling = motion.sample(at(10), 670, true, false);
      assert.ok(crawling.walk > 0.95);
      assert.ok(Math.abs(crawling.step - 2 * Math.PI) < 0.04);
      const aiming = motion.sample(at(10), 810, true, true);
      assert.ok(aiming.walk < 0.02 && aiming.brace > 0.7);
      assert.ok(motion.sample(at(10), 960, true, false).walk < 0.01);
    }
  });

  it("acompanha a distância na rampa sem avançar o ciclo em queda vertical", () => {
    const { player } = practice("meadow");
    const motion = new CharacterMotion();
    motion.sample(player, 100, true, false);
    const slope = motion.sample({ ...player, x: player.x + 4, y: player.y - 3 }, 150, true, false);
    const distance = Math.hypot(slope.x - player.x, slope.y - player.y);
    assert.ok(Math.abs(slope.step - distance * 2 * Math.PI / 40) < 1e-8);
    const falling = new CharacterMotion();
    falling.sample(player, 100, true, false);
    assert.equal(falling.sample({ ...player, y: player.y + 20 }, 150, true, false).step, 0);
  });

  it("interrompe o voo no acerto e deixa passar pelo alvo já marcado", () => {
    const { mask, field, player } = practice("meadow");
    const before = mask.slice();
    const first = trainingShot(mask, player, field.targets, 58, 0);
    assert.equal(first.hit, field.targets[0]);
    const repeat = trainingShot(mask, player, field.targets.slice(1), 58, 0);
    assert.notEqual(repeat.hit, first.hit);
    assert.ok(first.projectile.flightDurationMs < repeat.projectile.flightDurationMs);
    const miss = trainingShot(mask, player, field.targets, MIN_POWER, 0);
    assert.equal(miss.hit, undefined);
    assert.equal(miss.projectile.crater, null);
    assert.deepEqual(mask, before);
  });
});
