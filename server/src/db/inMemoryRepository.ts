import {
  DEFAULT_EQUIPPED_LOADOUT,
  type AuthUser,
  type AvatarId,
  type EquippedLoadout,
  type EquipmentId,
  type LootState,
  type InventoryCounts,
  type MatchHistoryEntry,
  type PlayerProfileStats,
} from "@ddtank/shared";
import { compareLeaderboard, toHistoryEntry, toProfileStats } from "./derive.js";
import { drawReward } from "./rewards.js";
import {
  UsernameTakenError,
  type AppRepository,
  type MatchRecord,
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
});

/**
 * Mesma interface do PostgresRepository, guardada em memória. Usada pelos testes unitários,
 * que rodam no docker build antes de existir qualquer banco.
 */
export class InMemoryRepository implements AppRepository {
  private readonly users = new Map<string, UserRecord>();
  private readonly usernames = new Map<string, string>();
  private readonly inventory = new Map<string, InventoryCounts>();
  private readonly chests = new Map<string, Map<string, EquipmentId | null>>();
  private readonly equipment = new Map<string, EquippedLoadout>();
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

  async getUserEquipment(userId: string): Promise<EquippedLoadout> {
    if (!this.users.has(userId)) throw new Error("Usuário não encontrado.");
    const saved = this.equipment.get(userId);
    return saved ? { ...saved } : { ...DEFAULT_EQUIPPED_LOADOUT };
  }

  async updateUserEquipment(userId: string, equipped: EquippedLoadout): Promise<void> {
    if (!this.users.has(userId)) throw new Error("Usuário não encontrado.");
    this.equipment.set(userId, { ...equipped });
  }

  async getLoot(userId: string): Promise<LootState> {
    const chests = Array.from(this.chests.get(userId) ?? [])
      .filter(([, item]) => item === null)
      .map(([id]) => id);
    return { quantities: { ...this.inventory.get(userId) }, chests };
  }

  async openChest(userId: string, matchId: string): Promise<EquipmentId | null> {
    const chests = this.chests.get(userId);
    if (!chests?.has(matchId)) return null;
    const previous = chests.get(matchId);
    if (previous) return previous;
    const items = this.inventory.get(userId) ?? {};
    const item = drawReward(items);
    items[item] = (items[item] ?? 0) + 1;
    this.inventory.set(userId, items);
    chests.set(matchId, item);
    return item;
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

  async saveMatch(record: MatchRecord): Promise<boolean> {
    if (this.matches.has(record.id)) return false;
    this.matches.set(record.id, structuredClone(record));
    for (const { userId } of record.participants) {
      const chests = this.chests.get(userId) ?? new Map<string, EquipmentId | null>();
      chests.set(record.id, null);
      this.chests.set(userId, chests);
    }
    return true;
  }

  private totalsFor(userId: string): PlayerTotals | null {
    const user = this.users.get(userId);
    if (!user) return null;
    const totals: PlayerTotals = {
      userId,
      username: user.username,
      displayName: user.displayName,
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
