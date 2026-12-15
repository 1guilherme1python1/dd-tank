import type { ItemId } from "@ddtank/shared";

/**
 * Tecla de atalho de cada item durante o próprio turno.
 * 1–8: habilidades de combate (barra lateral). Z X C V: itens táticos (barra inferior).
 */
export const ITEM_KEYS: Record<ItemId, string> = {
  attack_plus_2: "1",
  trident_x3: "2",
  attack_plus_1: "3",
  power_50: "4",
  power_40: "5",
  power_30: "6",
  power_20: "7",
  power_10: "8",
  teleport: "z",
  heal: "x",
  ice: "c",
  invisible: "v",
};

/** Item associado à tecla pressionada, ou null. */
export function itemForKey(key: string): ItemId | null {
  return (Object.keys(ITEM_KEYS) as ItemId[]).find((id) => ITEM_KEYS[id] === key) ?? null;
}
