import type { EquipmentItem, ItemRarity } from "@ddtank/shared";

export type CategoryFilter = "all" | "weapon" | "clothing" | "head" | "accessory";

export const CATEGORY_TABS: ReadonlyArray<{ id: CategoryFilter; label: string }> = [
  { id: "all", label: "Todos" },
  { id: "weapon", label: "Armas" },
  { id: "clothing", label: "Armaduras" },
  { id: "head", label: "Cabeça" },
  { id: "accessory", label: "Acessórios" },
];

export const RARITY_BORDER: Record<ItemRarity, string> = {
  common: "border-[#9a7b56] bg-[radial-gradient(ellipse_at_50%_40%,#855534,#341c0f_80%)]",
  rare: "border-sky-400 bg-[radial-gradient(ellipse_at_50%_42%,#196a99,#061c34_77%)] shadow-[inset_0_0_10px_rgba(56,189,248,0.28)]",
  epic: "border-purple-400 bg-[radial-gradient(ellipse_at_50%_42%,#803bbc,#260b43_77%)] shadow-[inset_0_0_10px_rgba(192,132,252,0.32)]",
  legendary:
    "border-amber-300 bg-[radial-gradient(ellipse_at_50%_42%,#b5660f,#391805_77%)] shadow-[inset_0_0_12px_rgba(251,191,36,0.45)]",
};

export const RARITY_TEXT: Record<ItemRarity, string> = {
  common: "text-amber-100",
  rare: "text-sky-300",
  epic: "text-purple-300",
  legendary: "text-amber-300",
};

export function matchesCategory(item: EquipmentItem, filter: CategoryFilter): boolean {
  if (filter === "all") return true;
  if (filter === "weapon") return item.slot === "weapon";
  if (filter === "clothing") return item.slot === "clothing";
  if (filter === "head") return item.slot === "hat" || item.slot === "glasses" || item.slot === "hair";
  return item.slot === "offhand" || item.slot === "ring" || item.slot === "wings";
}
