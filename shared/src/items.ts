/**
 * Habilidades fixas de combate (barra lateral, teclas 1–8). Sem estoque: valem em todos os turnos,
 * cada uma uma vez por turno, limitadas só pela energia e pelo delay que somam ao jogador.
 */
export const COMBAT_ITEM_IDS = [
  "attack_plus_2",
  "trident_x3",
  "attack_plus_1",
  "power_50",
  "power_40",
  "power_30",
  "power_20",
  "power_10",
] as const;
export type CombatItemId = (typeof COMBAT_ITEM_IDS)[number];

/** Itens táticos (barra inferior, teclas Z X C V): têm carga por partida. */
export const TACTICAL_ITEM_IDS = ["teleport", "heal", "ice", "invisible"] as const;
export type TacticalItemId = (typeof TACTICAL_ITEM_IDS)[number];

export const ITEM_IDS = [...COMBAT_ITEM_IDS, ...TACTICAL_ITEM_IDS] as const;
export type ItemId = CombatItemId | TacticalItemId;

/** Modificadores táticos: ficam armados para o próximo tiro e a carga é gasta ao atirar. */
export type ModifierItemId = "teleport" | "ice";
export const MODIFIER_ITEM_IDS: readonly ModifierItemId[] = ["teleport", "ice"];

export interface ItemInfo {
  id: ItemId;
  name: string;
  description: string;
  kind: "combat" | "modifier" | "instant";
}

export const ITEM_CATALOG: Record<ItemId, ItemInfo> = {
  attack_plus_2: {
    id: "attack_plus_2",
    name: "Ataque +2",
    description: "+2 disparos extras em sequência (3 tiros). Cada tiro sai com dano ×0,60.",
    kind: "combat",
  },
  trident_x3: {
    id: "trident_x3",
    name: "Tridente (x3)",
    description: "Cada disparo vira 3 projéteis em leque (-4°, 0°, +4°). Cada projétil sai com dano ×0,55.",
    kind: "combat",
  },
  attack_plus_1: {
    id: "attack_plus_1",
    name: "Ataque +1",
    description: "+1 disparo extra em sequência (2 tiros). Cada tiro sai com dano ×0,80.",
    kind: "combat",
  },
  power_50: { id: "power_50", name: "Power +50%", description: "+50% de dano nos disparos do turno.", kind: "combat" },
  power_40: { id: "power_40", name: "Power +40%", description: "+40% de dano nos disparos do turno.", kind: "combat" },
  power_30: { id: "power_30", name: "Power +30%", description: "+30% de dano nos disparos do turno.", kind: "combat" },
  power_20: { id: "power_20", name: "Power +20%", description: "+20% de dano nos disparos do turno.", kind: "combat" },
  power_10: { id: "power_10", name: "Power +10%", description: "+10% de dano nos disparos do turno.", kind: "combat" },
  teleport: {
    id: "teleport",
    name: "Avião",
    description: "Um avião de papel que não causa dano e leva você ao ponto de impacto.",
    kind: "modifier",
  },
  heal: {
    id: "heal",
    name: "Kit Médico",
    description: "Recupera 75 HP. Não encerra o turno.",
    kind: "instant",
  },
  ice: {
    id: "ice",
    name: "Gelo",
    description: "Um cristal de gelo sem dano. Congela os inimigos perto do impacto por 1 turno.",
    kind: "modifier",
  },
  invisible: {
    id: "invisible",
    name: "Invisibilidade",
    description: "Fica invisível para os inimigos por 2 turnos. Não encerra o turno.",
    kind: "instant",
  },
};

/** Cargas de cada item tático no início da partida. */
export const DEFAULT_ITEM_CHARGES: Record<TacticalItemId, number> = {
  teleport: 1,
  heal: 1,
  ice: 1,
  invisible: 1,
};

/** Bônus de Power de cada habilidade, em porcentagem. Os bônus de Power somam entre si. */
export const COMBAT_POWER_PERCENT: Partial<Record<CombatItemId, number>> = {
  power_50: 50,
  power_40: 40,
  power_30: 30,
  power_20: 20,
  power_10: 10,
};

/** Fator de dano por projétil para compensar tiros múltiplos (evita hit-kill). */
export const COMBAT_BALANCE = {
  attackPlus2: 0.6,
  attackPlus1: 0.8,
  trident: 0.55,
} as const;

/** Ângulo (graus) de cada projétil do Tridente, em relação à mira. */
export const TRIDENT_ANGLES = [-4, 0, 4] as const;

export const HEAL_AMOUNT = 75;
/** Bônus de dano do POWER armado (tiro de potência), em porcentagem. Soma com os bônus de Power. */
export const POWER_SHOT_BONUS_PERCENT = 80;
export const MULTI_SHOT_DELAY_MS = 350;
/** Raio (px) em volta do impacto do Gelo em que os inimigos ficam congelados. */
export const ICE_FREEZE_RADIUS = 55;
/** Turnos que o Gelo faz o alvo perder. Qualquer dano > 0 quebra o gelo antes. */
export const ICE_FROZEN_TURNS = 2;
/** Turnos de invisibilidade após usar o item. */
export const INVISIBLE_TURNS = 2;

export function isItemId(value: unknown): value is ItemId {
  return typeof value === "string" && (ITEM_IDS as readonly string[]).includes(value);
}

export function isCombatItem(id: ItemId): id is CombatItemId {
  return ITEM_CATALOG[id].kind === "combat";
}

export function isTacticalItem(id: ItemId): id is TacticalItemId {
  return !isCombatItem(id);
}

export function isModifierItem(id: ItemId): id is ModifierItemId {
  return ITEM_CATALOG[id].kind === "modifier";
}

/** Arma ou desarma um modificador: Avião e Gelo são exclusivos entre si. */
export function toggleArmedItem(armed: readonly ItemId[], item: ModifierItemId): ItemId[] {
  if (armed.includes(item)) return armed.filter((id) => id !== item);
  return [item];
}

/** Número de disparos em sequência: 1 base, +2 (Ataque +2) e +1 (Ataque +1) se somam. */
export function combatShotCount(combat: readonly CombatItemId[]): number {
  let shots = 1;
  if (combat.includes("attack_plus_2")) shots += 2;
  if (combat.includes("attack_plus_1")) shots += 1;
  return shots;
}

/** Soma dos bônus de Power ativados no turno, em porcentagem. */
export function combatPowerPercent(combat: readonly CombatItemId[]): number {
  return combat.reduce((sum, id) => sum + (COMBAT_POWER_PERCENT[id] ?? 0), 0);
}

/**
 * Multiplicador de dano de cada projétil. Todos os bônus de dano são somados sobre 1.0 (aditivo):
 * Power das habilidades e o bônus do POWER armado. Só depois aplica os fatores de compensação dos
 * tiros múltiplos, que reduzem o dano por projétil. Ex.: +50% e +20% = 1 + 0.5 + 0.2 = 1.7.
 */
export function combatDamageMultiplier(combat: readonly CombatItemId[], powerShot = false): number {
  let balance = 1;
  if (combat.includes("attack_plus_2")) balance *= COMBAT_BALANCE.attackPlus2;
  if (combat.includes("attack_plus_1")) balance *= COMBAT_BALANCE.attackPlus1;
  if (combat.includes("trident_x3")) balance *= COMBAT_BALANCE.trident;
  const bonusPercent = combatPowerPercent(combat) + (powerShot ? POWER_SHOT_BONUS_PERCENT : 0);
  return (1 + bonusPercent / 100) * balance;
}

/** Cargas novas de um jogador (cópia, para não compartilhar o objeto padrão). */
export function createItemCharges(): Record<TacticalItemId, number> {
  return { ...DEFAULT_ITEM_CHARGES };
}
