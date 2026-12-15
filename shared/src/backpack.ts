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

export type ItemRarity = "common" | "rare" | "epic" | "legendary";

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
  armor?: 1 | 2 | 3 | 4;
  /** Ícone de reserva (usado em slots sem PNG próprio, como anéis e amuletos). */
  icon: string;
}

export const EQUIPMENT_IDS = [
  "cannon_classic",
  "plunger_fun",
  "boomerang_gold",
  "bazooka_dragon",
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
  "weapon_pearl",
  "offhand_lantern",
  "ring_frost",
  "wings_bamboo",
] as const;
export type EquipmentId = (typeof EQUIPMENT_IDS)[number];

// Sorteio reproduzível por peça. A loja, o servidor e as cópias já obtidas
// usam o mesmo resultado, independentemente da sessão e da ordem do catálogo.
function rollStats(id: EquipmentId, rarity: ItemRarity): EquipmentStats {
  let seed = 2;
  for (const ch of id) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  const stats = { attack: 0, defense: 0, agility: 0, luck: 0, hp: 0 };
  const caps = { attack: 3, defense: 3, agility: 2, luck: 2, hp: 1 };
  const keys = Object.keys(stats) as (keyof EquipmentStats)[];
  let points = { common: 6, rare: 7, epic: 8, legendary: 9 }[rarity];
  while (points > 0) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const available = keys.filter(k => stats[k] < caps[k] && (points >= 2 || (k !== "agility" && k !== "hp")));
    const key = available[Math.floor((seed / 4294967296) * available.length)];
    stats[key] += key === "agility" ? 2 : 1;
    points -= key === "agility" || key === "hp" ? 2 : 1;
  }
  return stats;
}

export const EQUIPMENT_CATALOG: Record<EquipmentId, EquipmentItem> = {
  cannon_classic: {
    id: "cannon_classic",
    name: "Canhão Clássico",
    slot: "weapon",
    rarity: "common",
    description: "Artilharia confiável de ferro fundido. Equilibrada para qualquer ângulo.",
    stats: { attack: 4, defense: 2, agility: 0, luck: 0, hp: 0 },
    icon: "💣",
  },
  plunger_fun: {
    id: "plunger_fun",
    name: "Desentupidor Real",
    slot: "weapon",
    rarity: "rare",
    description: "Clássico imprevisível das arenas. Alto índice de sorte nos disparos.",
    stats: { attack: 3, defense: 0, agility: 0, luck: 4, hp: 0 },
    icon: "🪠",
  },
  boomerang_gold: {
    id: "boomerang_gold",
    name: "Bumerangue Dourado",
    slot: "weapon",
    rarity: "epic",
    description: "Leve e veloz, corta o vento com precisão cirúrgica.",
    stats: { attack: 4, defense: 0, agility: 4, luck: 0, hp: 0 },
    icon: "🪃",
  },
  bazooka_dragon: {
    id: "bazooka_dragon",
    name: "Bazuca Dragão",
    slot: "weapon",
    rarity: "legendary",
    description: "Forjada em chamas antigas. Poder de fogo lendário para abalar o terreno.",
    stats: { attack: 6, defense: 1, agility: 0, luck: 2, hp: 0 },
    icon: "🐉",
  },
  hat_aviator: {
    id: "hat_aviator",
    name: "Capacete Aviador",
    slot: "hat",
    rarity: "common",
    description: "Proteção leve de couro usada pelos recrutas da praça.",
    stats: { attack: 0, defense: 2, agility: 4, luck: 0, hp: 0 },
    icon: "🪖",
  },
  hat_pirate: {
    id: "hat_pirate",
    name: "Chapéu Pirata",
    slot: "hat",
    rarity: "rare",
    description: "Um tricórnio que combina ataque, energia e vida.",
    stats: { attack: 3, defense: 0, agility: 2, luck: 0, hp: 1 },
    icon: "🏴‍☠️",
  },
  hat_crown: {
    id: "hat_crown",
    name: "Coroa de Ouro",
    slot: "hat",
    rarity: "legendary",
    description: "Símbolo dos campeões do coliseu. Eleva todos os atributos.",
    stats: { attack: 1, defense: 2, agility: 2, luck: 2, hp: 1 },
    icon: "👑",
  },
  glasses_tactical: {
    id: "glasses_tactical",
    name: "Óculos Táticos",
    slot: "glasses",
    rarity: "rare",
    description: "Lentes graduadas para calcular o vento e a curva do projétil.",
    stats: { attack: 2, defense: 0, agility: 2, luck: 3, hp: 0 },
    icon: "🥽",
  },
  glasses_star: {
    id: "glasses_star",
    name: "Óculos Estrela",
    slot: "glasses",
    rarity: "epic",
    description: "Brilho inconfundível no campo de batalha com reflexos afiados.",
    stats: { attack: 3, defense: 1, agility: 4, luck: 0, hp: 0 },
    icon: "🕶️",
  },
  hair_spiky: {
    id: "hair_spiky",
    name: "Topete Rebelde",
    slot: "hair",
    rarity: "common",
    description: "Estilo clássico dos artilheiros veteranos.",
    stats: { attack: 1, defense: 0, agility: 4, luck: 1, hp: 0 },
    icon: "💇",
  },
  hair_flame: {
    id: "hair_flame",
    name: "Cabelo Chama",
    slot: "hair",
    rarity: "epic",
    description: "Penteado ardente que irradia energia a cada turno.",
    stats: { attack: 3, defense: 1, agility: 2, luck: 2, hp: 0 },
    icon: "🔥",
  },
  cloth_uniform: {
    id: "cloth_uniform",
    name: "Armadura Dragão",
    slot: "clothing",
    rarity: "common",
    description: "Placas rubras, detalhes dourados e uma capa de brasas.",
    stats: { attack: 1, defense: 1, agility: 0, luck: 2, hp: 1 },
    armor: 1,
    icon: "🦺",
  },
  cloth_pilot: {
    id: "cloth_pilot",
    name: "Armadura Glacial",
    slot: "clothing",
    rarity: "rare",
    description: "Cristais de gelo e placas de prata com reflexos azuis.",
    stats: { attack: 0, defense: 3, agility: 2, luck: 0, hp: 1 },
    armor: 2,
    icon: "🧥",
  },
  cloth_neko: {
    id: "cloth_neko",
    name: "Armadura Jade",
    slot: "clothing",
    rarity: "epic",
    description: "Folhas de jade sobrepostas e uma capa esmeralda.",
    stats: { attack: 0, defense: 1, agility: 2, luck: 3, hp: 1 },
    armor: 3,
    icon: "🎀",
  },
  cloth_knight: {
    id: "cloth_knight",
    name: "Armadura Real",
    slot: "clothing",
    rarity: "epic",
    description: "Ouro, ametistas e uma capa violeta da guarda real.",
    stats: { attack: 0, defense: 3, agility: 0, luck: 1, hp: 2 },
    armor: 4,
    icon: "🛡️",
  },
  offhand_shield: {
    id: "offhand_shield",
    name: "Escudo de Bronze",
    slot: "offhand",
    rarity: "rare",
    description: "Escudo compacto que absorve impacto direto.",
    stats: { attack: 0, defense: 3, agility: 0, luck: 0, hp: 2 },
    icon: "🛡️",
  },
  offhand_angel: {
    id: "offhand_angel",
    name: "Anjo da Guarda",
    slot: "offhand",
    rarity: "legendary",
    description: "Um amuleto alado que protege e fortalece o portador.",
    stats: { attack: 0, defense: 2, agility: 0, luck: 3, hp: 2 },
    icon: "👼",
  },
  ring_ruby: {
    id: "ring_ruby",
    name: "Anel de Rubi",
    slot: "ring",
    rarity: "rare",
    description: "Gema flamejante que amplifica a potência dos ataques.",
    stats: { attack: 4, defense: 0, agility: 2, luck: 1, hp: 0 },
    icon: "💍",
  },
  ring_romance: {
    id: "ring_romance",
    name: "Anel do Romance",
    slot: "ring",
    rarity: "epic",
    description: "Um coração de cristal que favorece a sorte e a vida.",
    stats: { attack: 2, defense: 1, agility: 0, luck: 3, hp: 1 },
    icon: "💎",
  },
  wings_angel: {
    id: "wings_angel",
    name: "Asas Celestiais",
    slot: "wings",
    rarity: "legendary",
    description: "Asas luminosas que concedem agilidade e presença imponente.",
    stats: { attack: 1, defense: 1, agility: 4, luck: 1, hp: 1 },
    icon: "🪽",
  },
  hat_moon: {
    id: "hat_moon",
    name: "Diadema Lunar",
    slot: "hat",
    rarity: "epic",
    description: "Uma lua de prata protege o portador e favorece acertos críticos.",
    stats: { attack: 0, defense: 2, agility: 0, luck: 4, hp: 1 },
    icon: "🌙",
  },
  glasses_tide: {
    id: "glasses_tide",
    name: "Lentes da Maré",
    slot: "glasses",
    rarity: "common",
    description: "Cristais do mar que protegem os olhos e favorecem a defesa.",
    stats: { attack: 0, defense: 4, agility: 0, luck: 2, hp: 0 },
    icon: "🫧",
  },
  hair_aurora: {
    id: "hair_aurora",
    name: "Cabelo Aurora",
    slot: "hair",
    rarity: "rare",
    description: "Mechas turquesa que dão energia para se mover e usar habilidades.",
    stats: { attack: 1, defense: 0, agility: 6, luck: 0, hp: 0 },
    icon: "🌌",
  },
  cloth_eclipse: {
    id: "cloth_eclipse",
    name: "Armadura Eclipse",
    slot: "clothing",
    rarity: "legendary",
    description: "Aço escuro e um sol de cobre. Combina ataque e resistência.",
    stats: { attack: 4, defense: 2, agility: 0, luck: 1, hp: 1 },
    armor: 2,
    icon: "🌘",
  },
  offhand_compass: {
    id: "offhand_compass",
    name: "Bússola do Corsário",
    slot: "offhand",
    rarity: "epic",
    description: "A agulha de ouro aponta para a sorte e os acertos críticos.",
    stats: { attack: 1, defense: 0, agility: 2, luck: 5, hp: 0 },
    icon: "🧭",
  },
  ring_jade: {
    id: "ring_jade",
    name: "Anel de Jade",
    slot: "ring",
    rarity: "common",
    description: "Uma serpente de jade que reforça a defesa e a vida.",
    stats: { attack: 0, defense: 2, agility: 0, luck: 0, hp: 2 },
    icon: "🐍",
  },
  wings_phoenix: {
    id: "wings_phoenix",
    name: "Asas de Fênix",
    slot: "wings",
    rarity: "epic",
    description: "Penas de fogo para quem prefere investir em ataque.",
    stats: { attack: 5, defense: 1, agility: 0, luck: 2, hp: 0 },
    icon: "🔥",
  },
  wings_moth: {
    id: "wings_moth",
    name: "Asas do Luar",
    slot: "wings",
    rarity: "rare",
    description: "Asas de mariposa que dão energia e aumentam a vida.",
    stats: { attack: 0, defense: 1, agility: 2, luck: 0, hp: 2 },
    icon: "🦋",
  },
  hat_lotus: {
    id: "hat_lotus",
    name: "Tiara de Lótus",
    slot: "hat",
    rarity: "epic",
    description: "Pétalas de quartzo rosa sobre uma faixa de ouro branco.",
    stats: rollStats("hat_lotus", "epic"),
    icon: "🪷",
  },
  glasses_sunset: {
    id: "glasses_sunset",
    name: "Óculos do Poente",
    slot: "glasses",
    rarity: "rare",
    description: "Lentes facetadas com as cores do céu ao entardecer.",
    stats: rollStats("glasses_sunset", "rare"),
    icon: "🔶",
  },
  hair_sakura: {
    id: "hair_sakura",
    name: "Cabelo Cerejeira",
    slot: "hair",
    rarity: "common",
    description: "Mechas cor de cereja enfeitadas com flores da serra.",
    stats: rollStats("hair_sakura", "common"),
    icon: "🌸",
  },
  cloth_koi: {
    id: "cloth_koi",
    name: "Armadura Koi",
    slot: "clothing",
    rarity: "legendary",
    description: "Escamas de coral e esmalte azul das fontes termais.",
    stats: rollStats("cloth_koi", "legendary"),
    icon: "🎏",
    armor: 3,
  },
  weapon_pearl: {
    id: "weapon_pearl",
    name: "Pérola das Fontes",
    slot: "weapon",
    rarity: "epic",
    description: "Uma concha encantada que guarda a luz das águas termais.",
    stats: rollStats("weapon_pearl", "epic"),
    icon: "🐚",
  },
  offhand_lantern: {
    id: "offhand_lantern",
    name: "Lanterna do Vale",
    slot: "offhand",
    rarity: "rare",
    description: "Uma pequena lanterna de seda que ilumina as trilhas do vale.",
    stats: rollStats("offhand_lantern", "rare"),
    icon: "🏮",
  },
  ring_frost: {
    id: "ring_frost",
    name: "Anel de Cristal",
    slot: "ring",
    rarity: "epic",
    description: "Uma estrela de gelo lapidada nas montanhas.",
    stats: rollStats("ring_frost", "epic"),
    icon: "❄️",
  },
  wings_bamboo: {
    id: "wings_bamboo",
    name: "Asas de Bambu",
    slot: "wings",
    rarity: "legendary",
    description: "Folhas de jade com nervuras de ouro, leves como a brisa.",
    stats: rollStats("wings_bamboo", "legendary"),
    icon: "🍃",
  },
};

/** Mapa de equipamentos vestindo o personagem (chave = slot). */
export type EquippedLoadout = Partial<Record<EquipmentSlot, EquipmentId>>;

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
  return { ...look, gear: { ...equipped } };
}

/** Sem equipamentos, vale o visual selecionado no perfil. */
export const DEFAULT_EQUIPPED_LOADOUT: EquippedLoadout = {};

export type InventoryCounts = Partial<Record<EquipmentId, number>>;
export interface LootState {
  quantities: InventoryCounts;
  chests: string[];
}
export interface ChestResponse {
  itemId: EquipmentId;
  backpack: BackpackResponse;
}

/** Capacidade visual da grade da mochila (6 colunas × 4 linhas = 24 slots). */
export const BACKPACK_GRID_SLOTS = 24;

export const BASE_CHARACTER_STATS: EquipmentStats = {
  attack: 50,
  defense: 40,
  agility: 35,
  luck: 30,
  hp: 100,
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
    attack += item.stats.attack;
    defense += item.stats.defense;
    agility += item.stats.agility;
    luck += item.stats.luck;
    hp += item.stats.hp;
  }

  // Um ponto de vida vale dois de atributo. Mantém a FC inicial das contas.
  const base = BASE_CHARACTER_STATS;
  const points =
    attack - base.attack + defense - base.defense + agility - base.agility + luck - base.luck + 2 * (hp - base.hp);
  const power = 633 + 4 * points;
  return { attack, defense, agility, luck, hp, power };
}

/** Os atributos iniciais já estão incorporados nas regras básicas da arena. */
export const CRITICAL_BONUS = 0.2;
export function combatBonuses(stats: CharacterStats) {
  const base = BASE_CHARACTER_STATS;
  return {
    attackPercent: (stats.attack - base.attack) / 2.5,
    defensePercent: (stats.defense - base.defense) / 2.5,
    extraEnergy: Math.floor((stats.agility - base.agility) / 2),
    criticalPercent: (stats.luck - base.luck) * 2,
  };
}

// ---------------------------------------------------------------------------
// REST (/api/backpack)
// ---------------------------------------------------------------------------

export interface BackpackResponse extends LootState {
  experience: number;
  equipped: EquippedLoadout;
  inventory: EquipmentId[];
  stats: CharacterStats;
}

export interface UpdateEquipmentRequest {
  slot: EquipmentSlot;
  /** ID do item para equipar, ou null para desequipar o slot. */
  itemId: EquipmentId | null;
}
