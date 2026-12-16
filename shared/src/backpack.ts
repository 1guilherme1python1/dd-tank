import { DEFAULT_MAX_HP, MAX_MOVE_ENERGY } from "./match.js";
import { boosted, glowLevel, GLOW, type ForgeState, type Stone } from "./forge.js";
import { baseLook, type AvatarId } from "./avatars.js";

/** Slots de equipamento ao redor do personagem na Mochila (layout clássico do DDTank). */
export const EQUIPMENT_SLOTS = ["hat", "glasses", "hair", "clothing", "weapon", "offhand", "ring", "wings"] as const;
export type EquipmentSlot = (typeof EQUIPMENT_SLOTS)[number];

/** Coluna esquerda (visual/proteção) e coluna direita (combate/acessórios) ao lado do personagem. */
export const LEFT_EQUIPMENT_SLOTS: readonly EquipmentSlot[] = ["hat", "glasses", "hair", "clothing"];
export const RIGHT_EQUIPMENT_SLOTS: readonly EquipmentSlot[] = ["weapon", "offhand", "ring", "wings"];

export const EQUIPMENT_SLOT_LABEL: Record<EquipmentSlot, string> = {
  hat: "Chapéu",
  glasses: "Óculos",
  hair: "Cabelo",
  clothing: "Armadura",
  weapon: "Arma",
  offhand: "Auxiliar",
  ring: "Anel",
  wings: "Asas",
};

export const RARITIES = ["common", "rare", "epic", "legendary"] as const;
export type ItemRarity = (typeof RARITIES)[number];
export const WEAPON_TIERS = {
  common: { level: 1, price: 4_200 },
  rare: { level: 15, price: 24_000 },
  epic: { level: 35, price: 80_000 },
  legendary: { level: 55, price: 360_000 },
} as const;

export const RARITY_LABEL: Record<ItemRarity, string> = {
  common: "Comum",
  rare: "Raro",
  epic: "Épico",
  legendary: "Lendário",
};

export interface EquipmentStats {
  attack: number;
  defense: number;
  agility: number;
  luck: number;
  hp: number;
}

export interface CharacterStats extends EquipmentStats {
  /** Força de Combate (FC), calculada a partir dos atributos totais. */
  power: number;
}

export interface EquipmentItem {
  id: EquipmentId;
  name: string;
  slot: EquipmentSlot;
  rarity: ItemRarity;
  description: string;
  stats: EquipmentStats;
  family?: WeaponFamily;
  armor?: 1 | 2 | 3 | 4;
  /** Ícone de reserva (usado em slots sem PNG próprio, como anéis e amuletos). */
  icon: string;
}

// Each row follows RARITIES. Original IDs stay at their original tier for existing inventories.
export const WEAPON_VARIANTS = {
  cannon_classic: ["cannon_classic", "cannon_classic_rare", "cannon_classic_epic", "cannon_classic_legendary"],
  plunger_fun: ["plunger_fun_common", "plunger_fun", "plunger_fun_epic", "plunger_fun_legendary"],
  boomerang_gold: ["boomerang_gold_common", "boomerang_gold_rare", "boomerang_gold", "boomerang_gold_legendary"],
  bazooka_dragon: ["bazooka_dragon_common", "bazooka_dragon_rare", "bazooka_dragon_epic", "bazooka_dragon"],
  weapon_pearl: ["weapon_pearl_common", "weapon_pearl_rare", "weapon_pearl", "weapon_pearl_legendary"],
} as const;
export type WeaponFamily = keyof typeof WEAPON_VARIANTS;
const WEAPON_IDS = Object.values(WEAPON_VARIANTS).flat();
type WeaponId = (typeof WEAPON_IDS)[number];
const OTHER_IDS = [
  "hat_aviator",
  "hat_pirate",
  "hat_crown",
  "glasses_tactical",
  "glasses_star",
  "hair_spiky",
  "hair_flame",
  "cloth_uniform",
  "cloth_pilot",
  "cloth_neko",
  "cloth_knight",
  "offhand_shield",
  "offhand_angel",
  "ring_ruby",
  "ring_romance",
  "wings_angel",
  "hat_moon",
  "glasses_tide",
  "hair_aurora",
  "cloth_eclipse",
  "offhand_compass",
  "ring_jade",
  "wings_phoenix",
  "wings_moth",
  "hat_lotus",
  "glasses_sunset",
  "hair_sakura",
  "cloth_koi",
  "offhand_lantern",
  "ring_frost",
  "wings_bamboo",
] as const;
export const EQUIPMENT_IDS = [...WEAPON_IDS, ...OTHER_IDS] as const;
export type EquipmentId = (typeof EQUIPMENT_IDS)[number];

// Ordem dos valores no catálogo: ataque, defesa, agilidade, sorte e vida (custa dois pontos).
function attributes(attack: number, defense: number, agility: number, luck: number, hp: number): EquipmentStats {
  return { attack, defense, agility, luck, hp };
}

const weaponModels: Record<
  WeaponFamily,
  Pick<EquipmentItem, "name" | "description" | "icon"> & { stats: Record<ItemRarity, EquipmentStats> }
> = {
  cannon_classic: {
    name: "Canhão Clássico",
    description: "Artilharia confiável de ferro fundido. Equilibrada para qualquer ângulo.",
    icon: "💣",
    stats: {
      common: attributes(4, 2, 0, 0, 0),
      rare: attributes(7, 3, 0, 0, 0),
      epic: attributes(11, 5, 0, 0, 0),
      legendary: attributes(16, 8, 0, 0, 0),
    },
  },
  plunger_fun: {
    name: "Desentupidor Real",
    description: "Clássico imprevisível das arenas. Alto índice de sorte nos disparos.",
    icon: "🪠",
    stats: {
      common: attributes(2, 0, 0, 4, 0),
      rare: attributes(4, 0, 0, 6, 0),
      epic: attributes(7, 0, 0, 9, 0),
      legendary: attributes(10, 0, 0, 14, 0),
    },
  },
  boomerang_gold: {
    name: "Bumerangue Dourado",
    description: "Leve e veloz, corta o vento com precisão cirúrgica.",
    icon: "🪃",
    stats: {
      common: attributes(2, 0, 4, 0, 0),
      rare: attributes(4, 0, 6, 0, 0),
      epic: attributes(7, 0, 8, 1, 0),
      legendary: attributes(11, 0, 10, 3, 0),
    },
  },
  bazooka_dragon: {
    name: "Bazuca Dragão",
    description: "Forjada em chamas antigas. Combina ataque e sorte.",
    icon: "🐉",
    stats: {
      common: attributes(3, 1, 0, 2, 0),
      rare: attributes(6, 1, 0, 3, 0),
      epic: attributes(10, 1, 0, 5, 0),
      legendary: attributes(15, 2, 0, 7, 0),
    },
  },
  weapon_pearl: {
    name: "Pérola das Fontes",
    description: "Uma concha encantada que guarda a luz das águas termais.",
    icon: "🐚",
    stats: {
      common: attributes(1, 2, 0, 1, 1),
      rare: attributes(3, 3, 0, 2, 1),
      epic: attributes(5, 4, 0, 3, 2),
      legendary: attributes(8, 5, 0, 5, 3),
    },
  },
};
function weaponCatalog() {
  const result = {} as Record<WeaponId, EquipmentItem>;
  for (const family of Object.keys(WEAPON_VARIANTS) as WeaponFamily[]) {
    const model = weaponModels[family];
    RARITIES.forEach((rarity, rank) => {
      const id = WEAPON_VARIANTS[family][rank];
      const stats = model.stats[rarity];
      result[id] = { ...model, id, slot: "weapon", rarity, stats, family };
    });
  }
  return result;
}
export function requiredLevel(id: EquipmentId) {
  const item = EQUIPMENT_CATALOG[id];
  return item.slot === "weapon" ? WEAPON_TIERS[item.rarity].level : 1;
}

export const EQUIPMENT_CATALOG: Record<EquipmentId, EquipmentItem> = {
  ...weaponCatalog(),
  hat_aviator: {
    id: "hat_aviator",
    name: "Capacete Aviador",
    slot: "hat",
    rarity: "common",
    description: "Proteção leve de couro usada pelos recrutas da praça.",
    stats: attributes(0, 2, 4, 0, 0),
    icon: "🪖",
  },
  hat_pirate: {
    id: "hat_pirate",
    name: "Chapéu Pirata",
    slot: "hat",
    rarity: "rare",
    description: "Um tricórnio que combina ataque, energia e vida.",
    stats: attributes(2, 2, 4, 0, 1),
    icon: "🏴‍☠️",
  },
  hat_crown: {
    id: "hat_crown",
    name: "Coroa de Ouro",
    slot: "hat",
    rarity: "legendary",
    description: "Símbolo dos campeões do coliseu. Eleva todos os atributos.",
    stats: attributes(3, 8, 6, 3, 2),
    icon: "👑",
  },
  glasses_tactical: {
    id: "glasses_tactical",
    name: "Óculos Táticos",
    slot: "glasses",
    rarity: "rare",
    description: "Lentes graduadas para calcular o vento e a curva do projétil.",
    stats: attributes(4, 0, 2, 4, 0),
    icon: "🥽",
  },
  glasses_star: {
    id: "glasses_star",
    name: "Óculos Estrela",
    slot: "glasses",
    rarity: "epic",
    description: "Brilho inconfundível no campo de batalha com reflexos afiados.",
    stats: attributes(7, 0, 2, 7, 0),
    icon: "🕶️",
  },
  hair_spiky: {
    id: "hair_spiky",
    name: "Topete Rebelde",
    slot: "hair",
    rarity: "common",
    description: "Estilo clássico dos artilheiros veteranos.",
    stats: attributes(1, 0, 4, 1, 0),
    icon: "💇",
  },
  hair_flame: {
    id: "hair_flame",
    name: "Cabelo Chama",
    slot: "hair",
    rarity: "epic",
    description: "Penteado ardente que irradia energia a cada turno.",
    stats: attributes(3, 0, 8, 5, 0),
    icon: "🔥",
  },
  cloth_uniform: {
    id: "cloth_uniform",
    name: "Armadura Dragão",
    slot: "clothing",
    rarity: "common",
    description: "Placas rubras, detalhes dourados e uma capa de brasas.",
    stats: attributes(1, 3, 0, 0, 1),
    armor: 1,
    icon: "🦺",
  },
  cloth_pilot: {
    id: "cloth_pilot",
    name: "Armadura Glacial",
    slot: "clothing",
    rarity: "rare",
    description: "Cristais de gelo e placas de prata com reflexos azuis.",
    stats: attributes(0, 4, 2, 0, 2),
    armor: 2,
    icon: "🧥",
  },
  cloth_neko: {
    id: "cloth_neko",
    name: "Armadura Jade",
    slot: "clothing",
    rarity: "epic",
    description: "Folhas de jade sobrepostas e uma capa esmeralda.",
    stats: attributes(0, 5, 4, 3, 2),
    armor: 3,
    icon: "🎀",
  },
  cloth_knight: {
    id: "cloth_knight",
    name: "Armadura Real",
    slot: "clothing",
    rarity: "epic",
    description: "Ouro, ametistas e uma capa violeta da guarda real.",
    stats: attributes(2, 8, 0, 0, 3),
    armor: 4,
    icon: "🛡️",
  },
  offhand_shield: {
    id: "offhand_shield",
    name: "Escudo de Bronze",
    slot: "offhand",
    rarity: "rare",
    description: "Escudo compacto que absorve impacto direto.",
    stats: attributes(0, 6, 0, 0, 2),
    icon: "🛡️",
  },
  offhand_angel: {
    id: "offhand_angel",
    name: "Anjo da Guarda",
    slot: "offhand",
    rarity: "legendary",
    description: "Um amuleto alado que protege e fortalece o portador.",
    stats: attributes(0, 9, 0, 3, 6),
    icon: "👼",
  },
  ring_ruby: {
    id: "ring_ruby",
    name: "Anel de Rubi",
    slot: "ring",
    rarity: "rare",
    description: "Gema flamejante que amplifica a potência dos ataques.",
    stats: attributes(6, 0, 0, 4, 0),
    icon: "💍",
  },
  ring_romance: {
    id: "ring_romance",
    name: "Anel do Romance",
    slot: "ring",
    rarity: "epic",
    description: "Um coração de cristal que favorece a sorte e a vida.",
    stats: attributes(4, 0, 0, 8, 2),
    icon: "💎",
  },
  wings_angel: {
    id: "wings_angel",
    name: "Asas Celestiais",
    slot: "wings",
    rarity: "legendary",
    description: "Asas luminosas que concedem agilidade e presença imponente.",
    stats: attributes(1, 1, 12, 0, 5),
    icon: "🪽",
  },
  hat_moon: {
    id: "hat_moon",
    name: "Diadema Lunar",
    slot: "hat",
    rarity: "epic",
    description: "Uma lua de prata protege o portador e favorece acertos críticos.",
    stats: attributes(0, 5, 4, 5, 1),
    icon: "🌙",
  },
  glasses_tide: {
    id: "glasses_tide",
    name: "Lentes da Maré",
    slot: "glasses",
    rarity: "common",
    description: "Cristais do mar que protegem os olhos e favorecem a defesa.",
    stats: attributes(2, 2, 0, 2, 0),
    icon: "🫧",
  },
  hair_aurora: {
    id: "hair_aurora",
    name: "Cabelo Aurora",
    slot: "hair",
    rarity: "rare",
    description: "Mechas turquesa que dão energia para se mover e usar habilidades.",
    stats: attributes(1, 0, 6, 3, 0),
    icon: "🌌",
  },
  cloth_eclipse: {
    id: "cloth_eclipse",
    name: "Armadura Eclipse",
    slot: "clothing",
    rarity: "legendary",
    description: "Aço escuro e um sol de cobre. Combina ataque e resistência.",
    stats: attributes(6, 10, 0, 2, 3),
    armor: 2,
    icon: "🌘",
  },
  offhand_compass: {
    id: "offhand_compass",
    name: "Bússola do Corsário",
    slot: "offhand",
    rarity: "epic",
    description: "A agulha de ouro aponta para a sorte e os acertos críticos.",
    stats: attributes(0, 5, 0, 5, 3),
    icon: "🧭",
  },
  ring_jade: {
    id: "ring_jade",
    name: "Anel de Jade",
    slot: "ring",
    rarity: "common",
    description: "Uma serpente de jade que reforça a defesa e a vida.",
    stats: attributes(1, 1, 0, 2, 1),
    icon: "🐍",
  },
  wings_phoenix: {
    id: "wings_phoenix",
    name: "Asas de Fênix",
    slot: "wings",
    rarity: "epic",
    description: "Penas de fogo para quem prefere investir em ataque.",
    stats: attributes(5, 0, 6, 1, 2),
    icon: "🔥",
  },
  wings_moth: {
    id: "wings_moth",
    name: "Asas do Luar",
    slot: "wings",
    rarity: "rare",
    description: "Asas de mariposa que dão energia e aumentam a vida.",
    stats: attributes(0, 0, 6, 0, 2),
    icon: "🦋",
  },
  hat_lotus: {
    id: "hat_lotus",
    name: "Tiara de Lótus",
    slot: "hat",
    rarity: "epic",
    description: "Pétalas de quartzo rosa sobre uma faixa de ouro branco.",
    stats: attributes(0, 6, 6, 0, 2),
    icon: "🪷",
  },
  glasses_sunset: {
    id: "glasses_sunset",
    name: "Óculos do Poente",
    slot: "glasses",
    rarity: "rare",
    description: "Lentes facetadas com as cores do céu ao entardecer.",
    stats: attributes(3, 1, 0, 6, 0),
    icon: "🔶",
  },
  hair_sakura: {
    id: "hair_sakura",
    name: "Cabelo Cerejeira",
    slot: "hair",
    rarity: "common",
    description: "Mechas cor de cereja enfeitadas com flores da serra.",
    stats: attributes(0, 1, 2, 3, 0),
    icon: "🌸",
  },
  cloth_koi: {
    id: "cloth_koi",
    name: "Armadura Koi",
    slot: "clothing",
    rarity: "legendary",
    description: "Escamas de coral e esmalte azul das fontes termais.",
    stats: attributes(2, 8, 4, 2, 4),
    icon: "🎏",
    armor: 3,
  },
  offhand_lantern: {
    id: "offhand_lantern",
    name: "Lanterna do Vale",
    slot: "offhand",
    rarity: "rare",
    description: "Uma pequena lanterna de seda que ilumina as trilhas do vale.",
    stats: attributes(0, 3, 2, 1, 2),
    icon: "🏮",
  },
  ring_frost: {
    id: "ring_frost",
    name: "Anel de Cristal",
    slot: "ring",
    rarity: "epic",
    description: "Uma estrela de gelo lapidada nas montanhas.",
    stats: attributes(7, 2, 2, 5, 0),
    icon: "❄️",
  },
  wings_bamboo: {
    id: "wings_bamboo",
    name: "Asas de Bambu",
    slot: "wings",
    rarity: "legendary",
    description: "Folhas de jade com nervuras de ouro, leves como a brisa.",
    stats: attributes(0, 2, 10, 4, 4),
    icon: "🍃",
  },
};

/** Mapa de equipamentos vestindo o personagem (chave = slot). */
export type EquippedLoadout = Partial<Record<EquipmentSlot, EquipmentId>> & {
  levels?: Partial<Record<EquipmentSlot, number>>;
};

/** Os itens modificam apenas suas próprias camadas. Retirá-los restaura o visual do perfil. */
export function characterLook(avatar: AvatarId, equipped: EquippedLoadout = {}) {
  const look = baseLook(avatar);
  // O perfil define só a aparência natural. As peças vêm da mochila.
  look.outfit = 0;
  look.hat = false;
  if (look.style === 1) look.style = 0;
  const armor = equipped.clothing && EQUIPMENT_CATALOG[equipped.clothing].armor;
  if (armor) look.outfit = armor;
  if (equipped.hat) look.hat = true;
  if (equipped.hair === "hair_spiky") {
    look.style = 1;
    look.tone = 0;
  }
  if (equipped.hair === "hair_flame") {
    look.style = 1;
    look.tone = 2;
  }
  if (equipped.hair === "hair_sakura") look.style = 3;
  if (equipped.hair === "hair_aurora") {
    look.style = 2;
    look.tone = 3;
  }
  const weapon = equipped.weapon && EQUIPMENT_CATALOG[equipped.weapon];
  return {
    ...look,
    weaponRarity: weapon?.rarity ?? "common",
    gear: weapon?.family ? { ...equipped, weapon: weapon.family } : { ...equipped },
    glow: GLOW[glowLevel(equipped)],
    forgeLevel: glowLevel(equipped),
  };
}

/** Sem equipamentos, vale o visual selecionado no perfil. */
export const DEFAULT_EQUIPPED_LOADOUT: EquippedLoadout = {};

export type InventoryCounts = Partial<Record<EquipmentId, number>>;
export interface LootState {
  quantities: InventoryCounts;
  chests: string[];
}
export interface ChestRewardData {
  bundle: { gold: number; materials: Partial<Record<Stone, number>> };
  victory: boolean;
  bonus: boolean;
}
export interface ChestResponse extends ChestRewardData {
  backpack: BackpackResponse;
}
export const CHEST_GOLD = { win: 500, participation: 300 };
export const SHOP_PRICES: Record<ItemRarity, number> = {
  common: 4_200,
  rare: 24_000,
  epic: 60_000,
  legendary: 120_000,
};
export const AMULET_PRICES = { luck: 1_400, protection: 2_800 };
export type ProductId = EquipmentId | keyof typeof AMULET_PRICES;
export function shopPrice(id: ProductId) {
  if (!isEquipmentId(id)) return AMULET_PRICES[id];
  const item = EQUIPMENT_CATALOG[id];
  return item.slot === "weapon" ? WEAPON_TIERS[item.rarity].price : SHOP_PRICES[item.rarity];
}

/** Capacidade visual da grade da mochila (6 colunas × 4 linhas = 24 slots). */
export const BACKPACK_GRID_SLOTS = 24;

export const BASE_CHARACTER_STATS: EquipmentStats = {
  attack: 50,
  defense: 40,
  agility: 35,
  luck: 30,
  hp: DEFAULT_MAX_HP,
};

export function isEquipmentSlot(value: unknown): value is EquipmentSlot {
  return typeof value === "string" && (EQUIPMENT_SLOTS as readonly string[]).includes(value);
}

export function isEquipmentId(value: unknown): value is EquipmentId {
  return typeof value === "string" && (EQUIPMENT_IDS as readonly string[]).includes(value);
}

/** Sanitiza um objeto vindo do banco/JSON, mantendo só pares (slot, item) válidos e coerentes. */
export function sanitizeEquippedLoadout(raw: unknown): EquippedLoadout {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_EQUIPPED_LOADOUT };
  }
  const source = raw as Record<string, unknown>;
  const out: EquippedLoadout = {};
  for (const slot of EQUIPMENT_SLOTS) {
    const candidate = source[slot];
    if (isEquipmentId(candidate) && EQUIPMENT_CATALOG[candidate].slot === slot) {
      out[slot] = candidate;
    }
  }
  return out;
}

/** Calcula os atributos finais e a Força de Combate (FC) do personagem com o loadout equipado. */
export function computeCharacterStats(equipped: EquippedLoadout): CharacterStats {
  let attack = BASE_CHARACTER_STATS.attack;
  let defense = BASE_CHARACTER_STATS.defense;
  let agility = BASE_CHARACTER_STATS.agility;
  let luck = BASE_CHARACTER_STATS.luck;
  let hp = BASE_CHARACTER_STATS.hp;

  for (const slot of EQUIPMENT_SLOTS) {
    const itemId = equipped[slot];
    if (!itemId) continue;
    const item = EQUIPMENT_CATALOG[itemId];
    if (!item || item.slot !== slot) continue;
    const stats = boosted(item.stats, equipped.levels?.[slot]);
    attack += stats.attack;
    defense += stats.defense;
    agility += stats.agility;
    luck += stats.luck;
    hp += stats.hp;
  }

  // Um ponto de vida vale dois de atributo. Mantém a FC inicial das contas.
  const base = BASE_CHARACTER_STATS;
  const points =
    attack - base.attack + defense - base.defense + agility - base.agility + luck - base.luck + 2 * (hp - base.hp);
  const power = 633 + Math.round(4 * points);
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    attack: round(attack),
    defense: round(defense),
    agility: round(agility),
    luck: round(luck),
    hp: Math.min(Math.round(hp), Math.floor(DEFAULT_MAX_HP * 1.5)),
    power,
  };
}

/** Os atributos iniciais já estão incorporados nas regras básicas da arena. */
export const CRITICAL_BONUS = 0.2;
export function combatBonuses(stats: CharacterStats) {
  const base = BASE_CHARACTER_STATS;
  // Percentuais com duas casas, inclusive quando há bônus fracionários do ferreiro.
  const percent = (points: number, rate: number, limit: number) =>
    Math.min(limit, Math.round(points * rate * 100) / 100);
  return {
    attackPercent: percent(stats.attack - base.attack, 0.4, 35),
    defensePercent: percent(stats.defense - base.defense, 0.3, 30),
    extraEnergy: Math.min(Math.floor(MAX_MOVE_ENERGY * 0.25), Math.floor((stats.agility - base.agility) / 2)),
    criticalPercent: percent(stats.luck - base.luck, 0.6, 45),
  };
}

// ---------------------------------------------------------------------------
// REST (/api/backpack)
// ---------------------------------------------------------------------------

export interface BackpackResponse extends LootState {
  forge: ForgeState;
  experience: number;
  equipped: EquippedLoadout;
  inventory: EquipmentId[];
  stats: CharacterStats;
}

export interface UpdateEquipmentRequest {
  uid?: string;
  slot: EquipmentSlot;
  /** ID do item para equipar, ou null para desequipar o slot. */
  itemId: EquipmentId | null;
}
