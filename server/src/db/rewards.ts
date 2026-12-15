import { randomInt } from "node:crypto";
import { EQUIPMENT_IDS, type EquipmentId, type InventoryCounts } from "@ddtank/shared";

export function drawReward(owned: InventoryCounts): EquipmentId {
  const missing = EQUIPMENT_IDS.filter((id) => !owned[id]);
  const pool = missing.length ? missing : EQUIPMENT_IDS;
  return pool[randomInt(pool.length)];
}
