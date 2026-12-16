import type { BackpackResponse, EquipmentId, EquipmentSlot, EquipmentStats, EquippedLoadout } from "./backpack.js";
export const STONES = ["stone1", "stone2", "stone3", "stone4", "stone5"] as const;
export type Stone = (typeof STONES)[number];
export const MATERIALS = [...STONES, "luck", "protection", "transfer"] as const;
export type Material = (typeof MATERIALS)[number];
export const MATERIAL_NAMES: Record<Material, string> = {
  stone1: "Pedra de Fortalecimento I",
  stone2: "Pedra de Fortalecimento II",
  stone3: "Pedra de Fortalecimento III",
  stone4: "Pedra de Fortalecimento IV",
  stone5: "Pedra de Fortalecimento V",
  luck: "Amuleto da Sorte",
  protection: "Amuleto de Proteção",
  transfer: "Pedra de Transferência",
};
export const STONE_POWER = { stone1: 1, stone2: 3, stone3: 6, stone4: 10, stone5: 15 };
export const BONUS = [0, 3, 6, 9, 12, 15, 19, 23, 27, 32, 38, 45, 55];
export const MAX_FORGE = 12;
export const CHANCE = [100, 100, 90, 80, 70, 60, 45, 35, 25, 15, 10, 5];
export const GLOW = [
  "",
  "",
  "",
  "#fff4db",
  "#ffffff",
  "#62ff92",
  "#55dfff",
  "#317aff",
  "#bf75ff",
  "#e343ff",
  "#ffce33",
  "#ff3838",
  "#ff7618",
];
export interface Copy {
  uid: string;
  itemId: EquipmentId;
  level: number;
  failures: number;
  attempts: number;
}
export interface Bundle {
  gold: number;
  materials: Partial<Record<Material, number>>;
}
export interface ForgeState extends Bundle {
  pveCleared?: number;
  copies: Copy[];
  worn: Partial<Record<EquipmentSlot, string>>;
  opened: number;
  purchases?: number;
}
export interface ForgeRequest {
  uid: string;
  attempts: number;
  stones: Stone[];
  luck: boolean;
  protection: boolean;
}
export interface ForgeResult {
  success: boolean;
  before: number;
  after: number;
  chance: number;
}
export interface ForgeResponse extends ForgeResult {
  backpack: BackpackResponse;
}
export const RECYCLE: Bundle = { gold: 150, materials: { stone2: 2, stone3: 1 } };
export function quote(copy: Copy, req: Pick<ForgeRequest, "stones" | "luck" | "protection">) {
  const base = CHANCE[copy.level] ?? 0;
  const boost = Math.max(0, req.stones.reduce((v, s) => v + STONE_POWER[s], 0) - 1);
  const pity = Math.min(100, copy.failures * 5);
  const chance = Math.min(100, base + boost + pity + (req.luck ? 10 : 0));
  const risk = copy.level >= 5 && chance < 100;
  return {
    chance,
    risk,
    base,
    pity,
    boost,
    gold: 50 * (copy.level + 1),
    drop: risk && !req.protection ? (copy.level >= 9 ? 50 : 25) : 0,
  };
}
export function boosted(stats: EquipmentStats, level = 0): EquipmentStats {
  const result = { ...stats };
  for (const key of Object.keys(result) as (keyof EquipmentStats)[])
    result[key] = (stats[key] * (100 + (BONUS[level] ?? 0))) / 100;
  return result;
}
export function previewGear(gear: EquippedLoadout, slot: EquipmentSlot, copy: Copy): EquippedLoadout {
  return { ...gear, [slot]: copy.itemId, levels: { ...gear.levels, [slot]: copy.level } };
}
export function glowLevel(gear?: EquippedLoadout) {
  return Math.max(0, ...Object.values(gear?.levels ?? {}));
}
