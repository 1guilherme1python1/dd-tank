/** Avatares de personagem: os 6 sprites que o jogador pode escolher no cadastro e trocar no perfil. */
export const AVATAR_IDS = ["red", "blue", "pink", "street", "neko", "cool"] as const;
export type AvatarId = (typeof AVATAR_IDS)[number];

export const DEFAULT_AVATAR_ID: AvatarId = "red";

export interface AvatarOption {
  id: AvatarId;
  label: string;
  /** Nome do arquivo em client/public/assets/. */
  file: string;
}

/** Catálogo na ordem em que aparece no seletor (grade 3×2). */
export const AVATAR_OPTIONS: readonly AvatarOption[] = [
  { id: "red", label: "Artilheiro Rubro", file: "gunner-red.png" },
  { id: "blue", label: "Piloto Azul", file: "gunner-blue.png" },
  { id: "pink", label: "Piloto Rosa", file: "avatar-pink.png" },
  { id: "street", label: "Street Rubro", file: "avatar-street.png" },
  { id: "neko", label: "Neko Academia", file: "avatar-neko.png" },
  { id: "cool", label: "Viper Urbano", file: "avatar-cool.png" },
];

export function isAvatarId(value: unknown): value is AvatarId {
  return typeof value === "string" && (AVATAR_IDS as readonly string[]).includes(value);
}

/** Avatar válido ou o padrão: para dados antigos sem o campo. */
export function avatarOrDefault(value: unknown): AvatarId {
  return isAvatarId(value) ? value : DEFAULT_AVATAR_ID;
}
