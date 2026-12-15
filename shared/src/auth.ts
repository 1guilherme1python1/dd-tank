import type { GameMode, MapId, TeamColor } from "./room.js";
import type { AvatarId } from "./avatars.js";

// ---------------------------------------------------------------------------
// Regras de conta (o servidor valida; o cliente usa os mesmos valores para mostrar erros cedo).
// ---------------------------------------------------------------------------

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 16;
/** Login: letras, números, '.', '_' e '-'. Comparado sem diferenciar maiúsculas. */
export const USERNAME_PATTERN = /^[a-zA-Z0-9._-]+$/;

export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_MAX_LENGTH = 128;

/** Validade da sessão de login. */
export const SESSION_TTL_DAYS = 7;

/** Quantas partidas o histórico e o ranking mostram. */
export const HISTORY_PAGE_SIZE = 20;
export const LEADERBOARD_SIZE = 20;

// ---------------------------------------------------------------------------
// Contas e estatísticas
// ---------------------------------------------------------------------------

/** Conta pública. Nunca inclui password_hash nem o token da sessão. */
export interface AuthUser {
  id: string;
  /** Sempre minúsculo: é a chave única de login. */
  username: string;
  displayName: string;
  /** Sprite escolhido no cadastro ou no perfil. */
  avatarId: AvatarId;
  /** ISO 8601. */
  createdAt: string;
  /** XP total acumulado. Começa em 0. */
  xp: number;
  /** Nível derivado do XP (computeLevelProgress). Começa em 1. */
  level: number;
}

export interface PlayerProfileStats {
  userId: string;
  username: string;
  displayName: string;
  /** XP total acumulado e nível da conta. */
  xp: number;
  level: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  /** Porcentagem 0 a 100, com uma casa decimal. */
  winRate: number;
  totalKills: number;
  totalDamage: number;
  mvpCount: number;
  /** Porcentagem 0 a 100: tiros que acertaram sobre tiros disparados. */
  accuracy: number;
}

export type MatchWinnerType = "TEAM" | "PLAYER" | "DRAW";
export type MatchOutcome = "WIN" | "LOSS" | "DRAW";

export interface MatchHistoryParticipant {
  userId: string;
  nickname: string;
  team: TeamColor | null;
  outcome: MatchOutcome;
  damageDealt: number;
  kills: number;
  isMvp: boolean;
  /** XP ganho nesta partida. */
  xpEarned: number;
}

export interface MatchHistoryEntry {
  id: string;
  mapId: MapId;
  mode: GameMode;
  winnerType: MatchWinnerType;
  winnerTeam: TeamColor | null;
  /** "Equipe Vermelha", "Equipe Azul", o apelido do vencedor ou "Empate". */
  winnerLabel: string;
  mvpName: string | null;
  turnsCount: number;
  /** ISO 8601. */
  finishedAt: string;
  participants: MatchHistoryParticipant[];
}

// ---------------------------------------------------------------------------
// REST (/api/auth/*, /api/leaderboard, /api/matches/history)
// ---------------------------------------------------------------------------

export interface RegisterRequest {
  username: string;
  displayName: string;
  password: string;
  /** Opcional no servidor; se enviado, tem que ser igual a password. */
  confirmPassword?: string;
  /** Opcional; sem ele o servidor usa o avatar padrão. */
  avatarId?: AvatarId;
}

/** PATCH /api/auth/avatar. */
export interface UpdateAvatarRequest {
  avatarId: AvatarId;
}

export interface UpdateAvatarResponse {
  user: AuthUser;
}

export interface LoginRequest {
  username: string;
  password: string;
}

/** Resposta de register e login. O token vai só nesta resposta; o servidor guarda apenas o hash. */
export interface AuthSessionResponse {
  token: string;
  user: AuthUser;
}

export interface MeResponse {
  user: AuthUser;
  stats: PlayerProfileStats;
}

export interface LeaderboardResponse {
  players: PlayerProfileStats[];
}

export interface MatchHistoryResponse {
  matches: MatchHistoryEntry[];
}

/** Corpo de erro de todas as rotas /api/auth/* e de /api/*. */
export interface ApiErrorResponse {
  error: string;
}
