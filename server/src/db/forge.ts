import { randomInt, randomUUID } from "node:crypto";
import {
  EQUIPMENT_CATALOG,
  EQUIPMENT_IDS,
  EQUIPMENT_SLOTS,
  MAX_FORGE,
  MATERIALS,
  RECYCLE,
  STONES,
  quote,
  type Bundle,
  type Copy,
  isEquipmentId,
  requiredLevel,
  levelProgress,
  shopPrice,
  CHEST_GOLD,
  type ChestRewardData,
  type EquippedLoadout,
  type ForgeRequest,
  type ForgeResult,
  type ForgeState,
  type InventoryCounts,
  type Material,
  type UpdateEquipmentRequest,
} from "@ddtank/shared";
export class ForgeError extends Error {}
export type Reward = ChestRewardData;
export function initialForge(counts: InventoryCounts = {}, equipped: EquippedLoadout = {}): ForgeState {
  const copies: Copy[] = [];
  const worn: ForgeState["worn"] = {};
  for (const itemId of EQUIPMENT_IDS) {
    const slot = EQUIPMENT_CATALOG[itemId].slot;
    for (let i = 0; i < (counts[itemId] ?? 0); i++) {
      const uid = itemId + "-" + i;
      copies.push({ uid, itemId, level: 0, attempts: 0, failures: 0 });
      if (!i && equipped[slot] === itemId) worn[slot] = uid;
    }
  }
  return { copies, worn, gold: 0, materials: {}, opened: 0 };
}
export function quantities(state: ForgeState) {
  const counts: InventoryCounts = {};
  for (const c of state.copies) counts[c.itemId] = (counts[c.itemId] ?? 0) + 1;
  return counts;
}
export function loadout(state: ForgeState, experience = 0) {
  const gear: EquippedLoadout = {};
  for (const slot of EQUIPMENT_SLOTS) {
    const uid = state.worn[slot];
    if (!uid) continue;
    const c = state.copies.find((x) => x.uid === uid);
    if (!c || requiredLevel(c.itemId) > levelProgress(experience).level) continue;
    gear[slot] = c.itemId;
    if (c.level) (gear.levels ??= {})[slot] = c.level;
  }
  return gear;
}
function checkLevel(itemId: Copy["itemId"], experience: number) {
  const required = requiredLevel(itemId);
  if (levelProgress(experience).level < required) throw new ForgeError("Esta arma exige nível " + required + ".");
}
export function equip(state: ForgeState, { slot, itemId, uid }: UpdateEquipmentRequest, experience = 0) {
  if (!itemId) {
    delete state.worn[slot];
    return;
  }
  const c = state.copies.find((x) => x.itemId === itemId && (uid === undefined || uid === x.uid));
  if (!c || EQUIPMENT_CATALOG[c.itemId].slot !== slot) throw new ForgeError("Este item ainda não está na sua mochila.");
  checkLevel(itemId, experience);
  state.worn[slot] = c.uid;
}
function credit(state: ForgeState, bundle: Bundle) {
  state.gold += bundle.gold;
  for (const [key, n] of Object.entries(bundle.materials)) {
    const material = key as Material;
    state.materials[material] = (state.materials[material] ?? 0) + n;
  }
}
export function grantChest(state: ForgeState, victory: boolean): Reward {
  const bonus = ++state.opened % 5 === 0;
  const bundle: Reward["bundle"] = {
    gold: victory ? CHEST_GOLD.win : CHEST_GOLD.participation,
    materials: { stone1: 2 },
  };
  const tier = randomInt(100);
  bundle.materials[tier < 48 ? "stone2" : tier < 78 ? "stone3" : tier < 94 ? "stone4" : "stone5"] = 1;
  if (bonus) bundle.materials.stone5 = (bundle.materials.stone5 ?? 0) + 1;
  credit(state, bundle);
  return { bundle, victory, bonus };
}

export function purchase(state: ForgeState, id: unknown, serial: unknown, experience = 0) {
  if (!isEquipmentId(id) && id !== "luck" && id !== "protection") throw new ForgeError("Produto inválido.");
  if (serial !== (state.purchases ?? 0))
    throw new ForgeError("A loja foi atualizada. Confira o saldo antes de comprar novamente.");
  if (isEquipmentId(id)) checkLevel(id, experience);
  const price = shopPrice(id);
  if (state.gold < price) throw new ForgeError("Moedas insuficientes.");
  state.gold -= price;
  state.purchases = (state.purchases ?? 0) + 1;
  if (isEquipmentId(id)) state.copies.push({ uid: randomUUID(), itemId: id, level: 0, failures: 0, attempts: 0 });
  else state.materials[id] = (state.materials[id] ?? 0) + 1;
}
export function recycle(state: ForgeState, uid: unknown) {
  const c = state.copies.find((x) => x.uid === uid);
  if (
    !c ||
    c.level ||
    Object.values(state.worn).includes(c.uid) ||
    !state.copies.some((other) => other !== c && other.itemId === c.itemId)
  )
    throw new ForgeError("Escolha uma cópia repetida +0 que não esteja equipada.");
  state.copies.splice(state.copies.indexOf(c), 1);
  credit(state, RECYCLE);
  // One bonus roll keeps every material obtainable through recycling.
  const extra = MATERIALS[randomInt(MATERIALS.length)];
  state.materials[extra] = (state.materials[extra] ?? 0) + 1;
}
export function strengthen(state: ForgeState, req: ForgeRequest, roll = () => randomInt(100)): ForgeResult {
  const c = state.copies.find((x) => x.uid === req.uid);
  if (!c || c.attempts !== req.attempts) throw new ForgeError("Peça indisponível ou alterada. Atualize a mochila.");
  if (c.level >= MAX_FORGE) throw new ForgeError("Nível máximo atingido.");
  if (
    !Array.isArray(req.stones) ||
    req.stones.length < 1 ||
    req.stones.length > 3 ||
    !req.stones.every((s) => STONES.includes(s)) ||
    typeof req.luck !== "boolean" ||
    typeof req.protection !== "boolean"
  )
    throw new ForgeError("Selecione de uma a três pedras válidas.");
  const { chance, risk, gold, drop } = quote(c, req);
  if (req.protection && !risk) throw new ForgeError("Não há risco de perder nível.");
  if (req.luck && quote(c, { ...req, luck: false }).chance === 100) throw new ForgeError("A chance já é de 100%.");
  if (state.gold < gold) throw new ForgeError("Ouro insuficiente.");
  const cost: Material[] = [...req.stones];
  if (req.luck) cost.push("luck");
  if (req.protection) cost.push("protection");
  for (const m of new Set(cost))
    if ((state.materials[m] ?? 0) < cost.filter((x) => x === m).length)
      throw new ForgeError("Materiais insuficientes.");
  for (const m of cost) state.materials[m]!--;
  state.gold -= gold;
  const before = c.level,
    success = roll() < chance;
  c.attempts++;
  if (success) {
    c.level++;
    c.failures = 0;
  } else {
    c.failures++;
    if (drop && roll() < drop) c.level--;
  }
  return { success, before, after: c.level, chance };
}
