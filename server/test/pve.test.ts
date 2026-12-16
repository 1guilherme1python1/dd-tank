import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MONSTERS,
  computeCharacterStats,
  pveDamage,
  pveComboMultiplier,
  MAX_DIRECT_DAMAGE,
  HEAL_AMOUNT,
  calculateBlastDamages,
  EXPEDITIONS,
  EXPLOSION_SETTLE_MS,
  generateTerrainMask,
  carveCrater,
  type Player,
} from "@ddtank/shared";
import { MatchManager } from "../src/match/MatchManager.js";
import { canEnter, clearExpedition, expeditionRoom, rivalPlay } from "../src/match/pve.js";
import { initialForge } from "../src/db/forge.js";
import { FakeClock } from "./fakeClock.js";

const hero: Player = {
  id: "hero",
  nickname: "Pirata",
  team: "RED",
  avatarId: "pirate",
  connected: true,
  isReady: true,
  isAdmin: false,
};
function setup(stage: number) {
  const clock = new FakeClock();
  const match = new MatchManager({ clock, random: () => 0.5 });
  const room = expeditionRoom(hero, stage);
  const mask = generateTerrainMask(room.config.mapId);
  let ms = 0;
  match.onEvent((event) => {
    if (event.type !== "shotFired") return;
    ms = event.payload.totalDurationMs + EXPLOSION_SETTLE_MS;
    for (const projectile of event.payload.projectiles) if (projectile.crater) carveCrater(mask, projectile.crater);
  });
  assert.ok(match.start(room).ok);
  return { match, clock, mask, resolve: () => clock.advance(ms) };
}

describe("Expedição solo", () => {
  it("calcula dano direto com os atributos dos dois lados e aplica a fúria uma vez", () => {
    const player = computeCharacterStats({});
    const monsters = Object.values(MONSTERS);
    assert.deepEqual(
      monsters.map((m) => pveDamage(player.attack, m.defense)),
      [16, 15, 14, 13],
    );
    assert.deepEqual(
      monsters.map((m) => pveDamage(m.attack, player.defense)),
      [8, 10, 9, 12],
    );
    assert.equal(
      pveDamage(MONSTERS.kraken.attack, player.defense, MAX_DIRECT_DAMAGE, pveComboMultiplier(["power_20"])),
      15,
    );
    assert.ok(pveDamage(player.attack, MONSTERS.bud.defense, 10) < pveDamage(player.attack, MONSTERS.bud.defense));
  });
  it("fortalecer aumenta o dano causado e reduz o recebido", () => {
    const base = computeCharacterStats({});
    const gear = { weapon: "cannon_classic_legendary", clothing: "cloth_eclipse" } as const;
    const equipped = computeCharacterStats(gear);
    const forged = computeCharacterStats({ ...gear, levels: { weapon: 12, clothing: 12 } });
    const { attack, defense } = MONSTERS.kraken;
    const dealt = [base, equipped, forged].map((p) => pveDamage(p.attack, defense));
    const taken = [base, equipped, forged].map((p) => pveDamage(attack, p.defense));
    assert.ok(dealt[0] < dealt[1] && dealt[1] < dealt[2]);
    assert.ok(taken[0] > taken[1] && taken[1] > taken[2]);
  });
  it("reduz o acúmulo dos bônus respeitando a quantidade de projéteis", () => {
    assert.equal(pveComboMultiplier([]), 1);
    assert.equal(pveComboMultiplier(["power_50"]), 1.5);
    const combo = pveComboMultiplier(["attack_plus_2", "power_50"]);
    assert.ok(3 * combo > 1.5 && 3 * combo < 2);
    assert.ok(9 * pveComboMultiplier(["attack_plus_2", "trident_x3"]) < 2);
  });
  it("inclui o corpo elevado do kraken e mantém o tamanho normal do jogador", () => {
    const body = { playerId: "target", x: 300, y: 300, alive: true, team: "BLUE" as const };
    const hit = (monster?: "kraken") =>
      calculateBlastDamages(
        { x: 300, y: 242 },
        [{ ...body, monster }],
        { playerId: "hero", team: "RED" },
        "2v2",
        false,
      )[0].amount;
    assert.equal(hit("kraken"), 38);
    assert.ok(hit() < hit("kraken"));
  });
  it("impede pular fases e entrega uma única recompensa por vitória inédita", () => {
    const state = initialForge({ cloth_neko: 1 }, { clothing: "cloth_neko" });
    state.copies[0].level = 7;
    for (const stage of [-1, 0.5, 1, 2, 3, NaN]) assert.equal(canEnter(stage), false);
    assert.throws(() => clearExpedition(state, 1));
    assert.equal(state.gold, 0);
    for (const stage of [0, 1, 2]) {
      assert.equal(clearExpedition(state, stage), "cleared");
      assert.equal(clearExpedition(state, stage), "repeat");
    }
    assert.equal(state.gold, 1100);
    assert.deepEqual(state.materials, { stone1: 1, stone2: 1, stone3: 1 });
    assert.equal(state.opened, 0);
    assert.equal(state.copies[0].level, 7);
    assert.equal(state.pveCleared, 3);
    assert.equal(canEnter(3, 3), false);
  });

  it("mantém os combates independentes e devolve a vez depois dos dois rivais", () => {
    const { match, clock } = setup(1);
    const other = setup(0).match;
    assert.ok(match.toggleOrUseItem(hero.id, "attack_plus_2").ok);
    assert.ok(match.toggleOrUseItem(hero.id, "power_50").ok);
    assert.ok(match.passTurn(hero.id).ok);
    assert.equal(match.getState()?.activePlayerId, "rival-0");
    assert.equal(match.passTurn(hero.id).ok, false);
    assert.ok(match.passTurn("rival-0").ok);
    assert.equal(match.getState()?.activePlayerId, "rival-1");
    assert.ok(match.passTurn("rival-1").ok);
    assert.equal(match.getState()?.activePlayerId, hero.id);
    assert.equal(other.getState()?.turnNumber, 1);
    match.reset();
    assert.equal(clock.pending, 0);
    other.reset();
  });

  for (const [stage, quest] of EXPEDITIONS.entries()) {
    it(quest.title + " pode ser concluída por uma conta nova", () => {
      const { match, resolve, mask, clock } = setup(stage);
      const initial = match.getState()!;
      assert.equal(initial.activePlayerId, hero.id);
      assert.equal(initial.players[0].monster, undefined);
      assert.deepEqual(
        initial.players.slice(1).map((p) => p.monster),
        quest.enemies,
      );
      assert.ok(initial.players.slice(1).every((p) => Object.keys(p.equipped ?? {}).length === 0));
      assert.equal(initial.turnEndsAt - initial.serverTime, 30000);
      assert.deepEqual(
        initial.players.slice(1).map((p) => p.hp),
        quest.enemies.map((e) => MONSTERS[e].hp),
      );
      for (let turn = 0; turn < 24; turn++) {
        const state = match.getState()!;
        if (state.winner) break;
        const id = state.activePlayerId!;
        const actor = state.players.find((p) => p.playerId === id)!;
        const target = state.players.find((p) => p.team !== actor.team && p.alive)!;
        const play = rivalPlay(
          { ...state, players: [target, ...state.players.filter((p) => p !== target)] },
          mask,
          stage,
          () => 0.5,
        );
        if (id === hero.id) {
          if (actor.hp <= actor.maxHp - HEAL_AMOUNT && actor.items.heal)
            assert.ok(match.toggleOrUseItem(id, "heal").ok);
          else assert.ok(match.toggleOrUseItem(id, "attack_plus_2").ok);
          assert.ok(match.toggleOrUseItem(id, "power_50").ok);
        } else if (quest.boss && actor.hp <= actor.maxHp / 2) {
          assert.ok(match.toggleOrUseItem(id, "power_20").ok);
        }
        assert.ok(match.fire(id, play).ok);
        resolve();
      }
      assert.deepEqual(match.getState()?.winner, { type: "TEAM", team: "RED" });
      assert.equal(clock.pending, 0);
    });
  }
});
