import { MAX_DIRECT_DAMAGE } from "./physics.js";
import { combatDamageMultiplier, combatShotCount, TRIDENT_ANGLES, type CombatItemId } from "./items.js";

import type { Stone } from "./forge.js";
import type { MapId } from "./room.js";

export const MONSTERS = {
  bud: { name: "Gominha", hp: 55, attack: 15, defense: 44, criticalPercent: 6 },
  ember: { name: "Brasa", hp: 42, attack: 20, defense: 50, criticalPercent: 3 },
  frost: { name: "Geada", hp: 42, attack: 17, defense: 58, criticalPercent: 3 },
  kraken: { name: "Kraken Abissal", hp: 135, attack: 28, defense: 70, criticalPercent: 11.01 },
} as const;
/** A defesa reduz o dano proporcionalmente. Só arredondamos após queda por distância e bônus. */
export function pveDamage(attack: number, defense: number, impact = MAX_DIRECT_DAMAGE, bonus = 1): number {
  const direct = (30 * attack) / (attack + defense);
  return Math.round(direct * (impact / MAX_DIRECT_DAMAGE) * bonus);
}

/** Até +50% mantém o bônus integral. Acima disso, só um quarto do excedente soma ao combo. */
export function pveComboMultiplier(combat: readonly CombatItemId[]): number {
  const count = combatShotCount(combat) * (combat.includes("trident_x3") ? TRIDENT_ANGLES.length : 1);
  const total = combatDamageMultiplier(combat) * count;
  return (Math.min(total, 1.5) + Math.max(0, total - 1.5) * 0.25) / count;
}

export type MonsterId = keyof typeof MONSTERS;
export interface Expedition {
  title: string;
  map: MapId;
  objective: string;
  enemies: MonsterId[];
  gold: number;
  stone: Stone;
  wind: boolean;
  boss?: boolean;
}

// O índice da fase também é a quantidade de vitórias necessárias para entrar.
export const EXPEDITIONS: readonly Expedition[] = [
  {
    title: "Passo das Folhas",
    map: "meadow",
    wind: false,
    objective: "Derrote a gosma do vale. Cuidado com as sementes mágicas!",
    enemies: ["bud"],
    gold: 250,
    stone: "stone1",
  },
  {
    title: "Gêmeos do Cânion",
    map: "canyon",
    wind: true,
    objective: "Enfrente os morcegos de fogo e gelo. Cada um tem seu próprio turno.",
    enemies: ["ember", "frost"],
    gold: 350,
    stone: "stone2",
  },
  {
    title: "Coroa da Maré",
    map: "islands",
    wind: true,
    boss: true,
    objective: "Vença o kraken. Com metade da vida, ele entra em fúria e causa 20% a mais de dano.",
    enemies: ["kraken"],
    gold: 500,
    stone: "stone3",
  },
];
export type ExpeditionResult = "cleared" | "repeat" | "failed" | "error";
