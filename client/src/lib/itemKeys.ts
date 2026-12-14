import type { ItemId } from "@ddtank/shared";

/** Tecla de atalho de cada item durante o próprio turno. */
export const ITEM_KEYS: Record<ItemId, string> = {
  double_shot: "1",
  damage_boost: "2",
  teleport: "3",
  heal: "4",
};

/** Item associado à tecla pressionada, ou null. */
export function itemForKey(key: string): ItemId | null {
  return (Object.keys(ITEM_KEYS) as ItemId[]).find((id) => ITEM_KEYS[id] === key) ?? null;
}
