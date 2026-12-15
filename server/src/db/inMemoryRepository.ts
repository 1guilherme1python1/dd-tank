import {
  computeLevelProgress,
  type AuthUser,
  type AvatarId,
  type MatchHistoryEntry,
  type MatchProgressEntry,
  type PlayerProfileStats,
} from "@ddtank/shared";
import { compareLeaderboard, toHistoryEntry, toProfileStats } from "./derive.js";
import {
  UsernameTakenError,
  type AppRepository,
  type MatchRecord,
  type MatchSaveResult,
  type PlayerTotals,
  type SessionRecord,
  type UserRecord,
} from "./types.js";

const toAuthUser = (u: UserRecord): AuthUser => ({
  id: u.id,
  username: u.username,
  displayName: u.displayName,
  avatarId: u.avatarId,
  createdAt: u.createdAt,
  xp: u.xp,
  level: u.level,
});

/**
 * Mesma interface do PostgresRepository, guardada em memória. Usada pelos testes unitários,
 * que rodam no docker build antes de existir qualquer banco.
 */
export class InMemoryRepository implements AppRepository {
  private readonly users = new Map<string, UserRecord>();
  private readonly usernames = new Map<string, string>();
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly matches = new Map<string, MatchRecord>();

  async ping(): Promise<void> {}

  async createUser(user: UserRecord): Promise<void> {
    const key = user.username.toLowerCase();
    if (this.usernames.has(key)) throw new UsernameTakenError();
    this.users.set(user.id, { ...user });
    this.usernames.set(key, user.id);
  }

  async findUserByUsername(username: string): Promise<UserRecord | null> {
    const id = this.usernames.get(username.toLowerCase());
    const user = id ? this.users.get(id) : undefined;
    return user ? { ...user } : null;
  }

  async findUserById(id: string): Promise<AuthUser | null> {
    const user = this.users.get(id);
    return user ? toAuthUser(user) : null;
  }

  async updateUserAvatar(userId: string, avatarId: AvatarId): Promise<void> {
    const user = this.users.get(userId);
    if (!user) throw new Error("Usuário não encontrado.");
    user.avatarId = avatarId;
  }

  async createSession(session: SessionRecord): Promise<void> {
    this.sessions.set(session.tokenHash, { ...session });
  }

  async findSessionUser(tokenHash: string, now: Date): Promise<AuthUser | null> {
    const session = this.sessions.get(tokenHash);
    if (!session || session.expiresAt.getTime() <= now.getTime()) return null;
    const user = this.users.get(session.userId);
    return user ? toAuthUser(user) : null;
  }

  async deleteSession(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }

  async saveMatch(record: MatchRecord): Promise<MatchSaveResult> {
    if (this.matches.has(record.id)) return { saved: false };
    this.matches.set(record.id, structuredClone(record));
    const progression: MatchProgressEntry[] = [];
    for (const p of record.participants) {
      const user = this.users.get(p.userId);
      if (!user) throw new Error(`Usuário ${p.userId} não encontrado ao somar XP.`);
      const previousXp = user.xp;
      user.xp = previousXp + p.xpEarned;
      const previousLevel = computeLevelProgress(previousXp).level;
      user.level = computeLevelProgress(user.xp).level;
      progression.push({
        playerId: p.userId,
        xpEarned: p.xpEarned,
        previousXp,
        newXp: user.xp,
        previousLevel,
        newLevel: user.level,
      });
    }
    return { saved: true, progression };
  }

  private totalsFor(userId: string): PlayerTotals | null {
    const user = this.users.get(userId);
    if (!user) return null;
    const totals: PlayerTotals = {
      userId,
      username: user.username,
      displayName: user.displayName,
      xp: user.xp,
      level: user.level,
      matchesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      totalKills: 0,
      totalDamage: 0,
      mvpCount: 0,
      shotsFired: 0,
      shotsHit: 0,
    };
    for (const match of this.matches.values()) {
      for (const p of match.participants) {
        if (p.userId !== userId) continue;
        totals.matchesPlayed++;
        if (p.outcome === "WIN") totals.wins++;
        else if (p.outcome === "LOSS") totals.losses++;
        else totals.draws++;
        totals.totalKills += p.kills;
        totals.totalDamage += p.damageDealt;
        totals.shotsFired += p.shotsFired;
        totals.shotsHit += p.shotsHit;
        if (p.isMvp) totals.mvpCount++;
      }
    }
    return totals;
  }

  async profileStats(userId: string): Promise<PlayerProfileStats | null> {
    const totals = this.totalsFor(userId);
    return totals ? toProfileStats(totals) : null;
  }

  async leaderboard(limit: number): Promise<PlayerProfileStats[]> {
    const played: PlayerProfileStats[] = [];
    for (const userId of this.users.keys()) {
      const totals = this.totalsFor(userId);
      if (totals && totals.matchesPlayed > 0) played.push(toProfileStats(totals));
    }
    return played.sort(compareLeaderboard).slice(0, limit);
  }

  async matchHistory(limit: number, userId?: string): Promise<MatchHistoryEntry[]> {
    return [...this.matches.values()]
      .filter((m) => userId === undefined || m.participants.some((p) => p.userId === userId))
      .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt) || b.id.localeCompare(a.id))
      .slice(0, limit)
      .map(toHistoryEntry);
  }

  async close(): Promise<void> {}
}
