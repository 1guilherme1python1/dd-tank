import type { Reward } from "./forge.js";
import type {
  ForgeState,
  AuthUser,
  AvatarId,
  EquippedLoadout,
  LootState,
  GameMode,
  MapId,
  MatchHistoryEntry,
  MatchOutcome,
  MatchWinnerType,
  PlayerProfileStats,
  TeamColor,
} from "@ddtank/shared";

/** Usuário com o hash da senha. Só o repositório e o serviço de contas enxergam este tipo. */
export interface UserRecord extends AuthUser {
  passwordHash: string;
}

export interface SessionRecord {
  /** SHA-256 (hex) do token. O token em si nunca é guardado. */
  tokenHash: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
}

export interface MatchParticipantRecord {
  userId: string;
  nickname: string;
  team: TeamColor | null;
  outcome: MatchOutcome;
  damageDealt: number;
  kills: number;
  shotsFired: number;
  shotsHit: number;
  itemsUsed: number;
  survived: boolean;
  isMvp: boolean;
}

/** Partida finalizada pronta para gravar em uma única transação. */
export interface MatchRecord {
  /** Gerado pelo servidor ao iniciar a partida. Chave primária: gravar duas vezes não duplica. */
  id: string;
  mapId: MapId;
  mode: GameMode;
  winnerType: MatchWinnerType;
  winnerTeam: TeamColor | null;
  winnerUserId: string | null;
  mvpUserId: string | null;
  turnsCount: number;
  /** ISO 8601. */
  finishedAt: string;
  participants: MatchParticipantRecord[];
}

/** Contagens de um jogador, vindas do banco ou da memória. Viram PlayerProfileStats. */
export interface PlayerTotals {
  userId: string;
  username: string;
  displayName: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  totalKills: number;
  totalDamage: number;
  mvpCount: number;
  shotsFired: number;
  shotsHit: number;
}

export class UsernameTakenError extends Error {
  constructor() {
    super("Este usuário já existe.");
    this.name = "UsernameTakenError";
  }
}

/**
 * Interface assíncrona do armazenamento. Duas implementações: PostgresRepository (produção) e
 * InMemoryRepository (testes unitários, que rodam dentro do docker build sem banco).
 */
export interface AppRepository {
  /** SELECT 1. Lança erro se o banco não responder. */
  ping(): Promise<void>;
  /** Lança UsernameTakenError se o username (já em minúsculo) existir. */
  createUser(user: UserRecord): Promise<void>;
  findUserByUsername(username: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<AuthUser | null>;
  /** Troca o avatar da conta. Lança se o usuário não existir. */
  updateUserAvatar(userId: string, avatarId: AvatarId): Promise<void>;
  /** Carrega os equipamentos vestidos pela conta (ou o loadout padrão inicial). */
  getUserEquipment(userId: string): Promise<EquippedLoadout>;
  getForge(userId: string): Promise<ForgeState>;
  changeForge<T>(userId: string, change: (state: ForgeState) => T): Promise<T>;
  claimChest(userId: string, matchId: string): Promise<Reward | null>;
  pendingChests(userId: string): Promise<string[]>;
  getLoot(userId: string): Promise<LootState>;
  createSession(session: SessionRecord): Promise<void>;
  /** Usuário da sessão, só se a sessão existir e não tiver expirado em `now`. */
  findSessionUser(tokenHash: string, now: Date): Promise<AuthUser | null>;
  deleteSession(tokenHash: string): Promise<void>;
  /** Grava partida e participantes numa transação. false se essa partida já estava gravada. */
  saveMatch(record: MatchRecord): Promise<boolean>;
  profileStats(userId: string): Promise<PlayerProfileStats | null>;
  leaderboard(limit: number): Promise<PlayerProfileStats[]>;
  /** Partidas mais recentes primeiro. Com userId, só as partidas em que essa conta jogou. */
  matchHistory(limit: number, userId?: string): Promise<MatchHistoryEntry[]>;
  close(): Promise<void>;
}
