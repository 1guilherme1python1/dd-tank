/** Personagens disponíveis no cadastro e no perfil. */
export const AVATAR_IDS = ["red", "blue", "pink", "street", "neko", "cool", "pirate"] as const;
export type BaseAvatarId = (typeof AVATAR_IDS)[number];
type Index4 = 0 | 1 | 2 | 3;
export type PirateId = "pirate" | `pirate-${Index4 | 4}${Index4}${Index4 | 4 | 5}${0 | 1}${0 | 1}`;
export type AvatarId = BaseAvatarId | PirateId;

export interface PirateLook {
  outfit: number;
  style: number;
  tone: number;
  hat: boolean;
  effects: boolean;
}

export const PIRATE_DEFAULT: PirateLook = { outfit: 2, style: 0, tone: 0, hat: true, effects: true };

// Armadura, penteado, cor, chapéu e efeitos. O código viaja com o avatar da conta.
export function isPirate(value: unknown): value is PirateId {
  return typeof value === "string" && /^pirate(?:-[0-4][0-3][0-5][01][01])?$/.test(value);
}

export function pirateLook(id: PirateId): PirateLook {
  if (id === "pirate") return { ...PIRATE_DEFAULT };
  const [outfit, style, tone, hat, effects] = id.slice(7).split("").map(Number);
  return { outfit, style, tone, hat: !!hat, effects: !!effects };
}

export function pirateId(look: PirateLook): PirateId {
  const { outfit, style, tone, hat, effects } = look;
  const id = `pirate-${outfit}${style}${tone}${+hat}${+effects}`;
  return isPirate(id) && id !== "pirate-20011" ? id : "pirate";
}

export const DEFAULT_AVATAR_ID: BaseAvatarId = "red";

export interface AvatarOption {
  id: BaseAvatarId;
  label: string;
  look: PirateLook;
}

/** Catálogo na ordem em que aparece no seletor. */
export const AVATAR_OPTIONS: readonly AvatarOption[] = [
  { id: "pirate", label: "Pirata", look: PIRATE_DEFAULT },
  { id: "red", label: "Rubro", look: { outfit: 1, style: 0, tone: 0, hat: false, effects: true } },
  { id: "blue", label: "Polar", look: { outfit: 2, style: 1, tone: 3, hat: false, effects: true } },
  { id: "pink", label: "Aurora", look: { outfit: 2, style: 2, tone: 4, hat: false, effects: true } },
  { id: "street", label: "Fênix", look: { outfit: 1, style: 1, tone: 2, hat: true, effects: true } },
  { id: "neko", label: "Bosque", look: { outfit: 3, style: 3, tone: 1, hat: false, effects: true } },
  { id: "cool", label: "Luar", look: { outfit: 3, style: 0, tone: 5, hat: true, effects: true } },
];

export function baseLook(id: AvatarId): PirateLook {
  if (isPirate(id)) return pirateLook(id);
  return { ...(AVATAR_OPTIONS.find((option) => option.id === id)?.look ?? PIRATE_DEFAULT) };
}

export function isAvatarId(value: unknown): value is AvatarId {
  return isPirate(value) || (typeof value === "string" && (AVATAR_IDS as readonly string[]).includes(value));
}

/** Avatar válido ou o padrão: para dados antigos sem o campo. */
export function avatarOrDefault(value: unknown): AvatarId {
  return isAvatarId(value) ? value : DEFAULT_AVATAR_ID;
}
