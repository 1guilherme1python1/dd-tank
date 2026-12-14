/** Itens clássicos do DDTank. Cargas são por partida; o uso vale para um turno. */
export const ITEM_IDS = ["double_shot", "damage_boost", "teleport", "heal"] as const;
export type ItemId = (typeof ITEM_IDS)[number];

/** Modificadores: ficam armados para o próximo tiro e são consumidos ao atirar. */
export type ModifierItemId = "double_shot" | "damage_boost" | "teleport";
export const MODIFIER_ITEM_IDS: readonly ModifierItemId[] = ["double_shot", "damage_boost", "teleport"];

export interface ItemInfo {
  id: ItemId;
  name: string;
  description: string;
  kind: "modifier" | "instant";
}

export const ITEM_CATALOG: Record<ItemId, ItemInfo> = {
  double_shot: {
    id: "double_shot",
    name: "+1 Tiro",
    description: "Dispara 2 projéteis seguidos no mesmo turno.",
    kind: "modifier",
  },
  damage_boost: {
    id: "damage_boost",
    name: "+50% Dano",
    description: "Multiplica o dano do tiro deste turno por 1,5.",
    kind: "modifier",
  },
  teleport: {
    id: "teleport",
    name: "Avião",
    description: "Um avião de papel que não causa dano e leva você ao ponto de impacto.",
    kind: "modifier",
  },
  heal: {
    id: "heal",
    name: "Kit Médico",
    description: "Recupera 30 HP. Não encerra o turno.",
    kind: "instant",
  },
};

/** Cargas de cada item no início da partida. */
export const DEFAULT_ITEM_CHARGES: Record<ItemId, number> = {
  double_shot: 2,
  damage_boost: 2,
  teleport: 1,
  heal: 1,
};

export const DAMAGE_BOOST_MULTIPLIER = 1.5;
export const HEAL_AMOUNT = 30;
export const MULTI_SHOT_DELAY_MS = 350;
/** Quantidade de projéteis com +1 Tiro. */
export const MULTI_SHOT_COUNT = 2;

export function isItemId(value: unknown): value is ItemId {
  return typeof value === "string" && (ITEM_IDS as readonly string[]).includes(value);
}

export function isModifierItem(id: ItemId): id is ModifierItemId {
  return ITEM_CATALOG[id].kind === "modifier";
}

/**
 * Arma ou desarma um modificador, respeitando a exclusividade:
 * o Avião não combina com os outros dois, e armar um deles desarma o Avião.
 */
export function toggleArmedItem(armed: readonly ItemId[], item: ModifierItemId): ItemId[] {
  if (armed.includes(item)) return armed.filter((id) => id !== item);
  if (item === "teleport") return ["teleport"];
  return [...armed.filter((id) => id !== "teleport"), item];
}

/** Cargas novas de um jogador (cópia, para não compartilhar o objeto padrão). */
export function createItemCharges(): Record<ItemId, number> {
  return { ...DEFAULT_ITEM_CHARGES };
}
