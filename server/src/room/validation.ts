import {
  AVAILABLE_MAPS,
  GAME_MODES,
  NICKNAME_MAX_LENGTH,
  NICKNAME_MIN_LENGTH,
  TURN_TIME_OPTIONS,
  type GameMode,
  type MatchConfig,
  type TurnTimeSeconds,
} from "@ddtank/shared";

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

const NICKNAME_CHARS = /^[\p{L}\p{N} _.-]+$/u;

export function validateNickname(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string") return { ok: false, error: "Apelido inválido." };

  const nickname = raw.trim();
  const length = [...nickname].length;
  if (length < NICKNAME_MIN_LENGTH || length > NICKNAME_MAX_LENGTH) {
    return {
      ok: false,
      error: `O apelido deve ter entre ${NICKNAME_MIN_LENGTH} e ${NICKNAME_MAX_LENGTH} caracteres.`,
    };
  }
  if (!NICKNAME_CHARS.test(nickname)) {
    return { ok: false, error: "Use apenas letras, números, espaços, '_', '.' ou '-'." };
  }
  return { ok: true, value: nickname };
}

/** Valida um patch de configuração. Campos desconhecidos são ignorados. */
export function validateConfigPatch(patch: unknown): ValidationResult<Partial<MatchConfig>> {
  if (typeof patch !== "object" || patch === null) {
    return { ok: false, error: "Configuração inválida." };
  }
  const input = patch as Record<string, unknown>;
  const value: Partial<MatchConfig> = {};

  if ("mode" in input) {
    if (!GAME_MODES.includes(input.mode as GameMode)) return { ok: false, error: "Modo inválido." };
    value.mode = input.mode as GameMode;
  }
  if ("mapId" in input) {
    if (!AVAILABLE_MAPS.some((m) => m.id === input.mapId)) return { ok: false, error: "Mapa inválido." };
    value.mapId = input.mapId as MatchConfig["mapId"];
  }
  if ("turnTimeSeconds" in input) {
    if (!TURN_TIME_OPTIONS.includes(input.turnTimeSeconds as TurnTimeSeconds)) {
      return { ok: false, error: "Tempo de turno inválido." };
    }
    value.turnTimeSeconds = input.turnTimeSeconds as TurnTimeSeconds;
  }
  if ("windEnabled" in input) {
    if (typeof input.windEnabled !== "boolean") return { ok: false, error: "Valor de vento inválido." };
    value.windEnabled = input.windEnabled;
  }
  if ("friendlyFire" in input) {
    if (typeof input.friendlyFire !== "boolean") return { ok: false, error: "Valor de fogo amigo inválido." };
    value.friendlyFire = input.friendlyFire;
  }

  return { ok: true, value };
}
