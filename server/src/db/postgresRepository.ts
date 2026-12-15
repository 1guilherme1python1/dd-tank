import type pg from "pg";
import {
  avatarOrDefault,
  isEquipmentId,
  sanitizeEquippedLoadout,
  type AuthUser,
  type AvatarId,
  type EquippedLoadout,
  type EquipmentId,
  type LootState,
  type InventoryCounts,
  type MatchHistoryEntry,
  type PlayerProfileStats,
} from "@ddtank/shared";
import { toHistoryEntry, toProfileStats } from "./derive.js";
import { drawReward } from "./rewards.js";
import {
  UsernameTakenError,
  type AppRepository,
  type MatchParticipantRecord,
  type MatchRecord,
  type PlayerTotals,
  type SessionRecord,
  type UserRecord,
} from "./types.js";

/** SQLSTATE de violação de UNIQUE. */
const UNIQUE_VIOLATION = "23505";

/** Colunas de totais por jogador, usadas por profileStats e leaderboard. */
const TOTALS_SELECT = `
  u.id AS user_id,
  u.username,
  u.display_name,
  COUNT(p.id)::int AS matches_played,
  COUNT(p.id) FILTER (WHERE p.outcome = 'WIN')::int AS wins,
  COUNT(p.id) FILTER (WHERE p.outcome = 'LOSS')::int AS losses,
  COUNT(p.id) FILTER (WHERE p.outcome = 'DRAW')::int AS draws,
  COALESCE(SUM(p.kills), 0)::int AS total_kills,
  COALESCE(SUM(p.damage_dealt), 0)::int AS total_damage,
  COUNT(p.id) FILTER (WHERE p.is_mvp)::int AS mvp_count,
  COALESCE(SUM(p.shots_fired), 0)::int AS shots_fired,
  COALESCE(SUM(p.shots_hit), 0)::int AS shots_hit`;

interface TotalsRow {
  user_id: string;
  username: string;
  display_name: string;
  matches_played: number;
  wins: number;
  losses: number;
  draws: number;
  total_kills: number;
  total_damage: number;
  mvp_count: number;
  shots_fired: number;
  shots_hit: number;
}

const toTotals = (r: TotalsRow): PlayerTotals => ({
  userId: r.user_id,
  username: r.username,
  displayName: r.display_name,
  matchesPlayed: r.matches_played,
  wins: r.wins,
  losses: r.losses,
  draws: r.draws,
  totalKills: r.total_kills,
  totalDamage: r.total_damage,
  mvpCount: r.mvp_count,
  shotsFired: r.shots_fired,
  shotsHit: r.shots_hit,
});

const iso = (value: Date | string): string => new Date(value).toISOString();

/** Implementação de produção: pg.Pool, queries parametrizadas ($1, $2...) e transações explícitas. */
export class PostgresRepository implements AppRepository {
  constructor(private readonly pool: pg.Pool) {}

  async ping(): Promise<void> {
    await this.pool.query("SELECT 1");
  }

  async createUser(user: UserRecord): Promise<void> {
    try {
      await this.pool.query(
        `INSERT INTO users (id, username, display_name, password_hash, avatar_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [user.id, user.username, user.displayName, user.passwordHash, user.avatarId, user.createdAt],
      );
    } catch (err) {
      if (isUniqueViolation(err)) throw new UsernameTakenError();
      throw err;
    }
  }

  async findUserByUsername(username: string): Promise<UserRecord | null> {
    const { rows } = await this.pool.query(
      `SELECT id, username, display_name, password_hash, avatar_id, created_at FROM users WHERE username = $1`,
      [username.toLowerCase()],
    );
    const r = rows[0];
    if (!r) return null;
    return {
      id: r.id,
      username: r.username,
      displayName: r.display_name,
      avatarId: avatarOrDefault(r.avatar_id),
      passwordHash: r.password_hash,
      createdAt: iso(r.created_at),
    };
  }

  async findUserById(id: string): Promise<AuthUser | null> {
    const { rows } = await this.pool.query(
      `SELECT id, username, display_name, avatar_id, created_at FROM users WHERE id = $1`,
      [id],
    );
    return rows[0] ? toAuthUser(rows[0]) : null;
  }

  async updateUserAvatar(userId: string, avatarId: AvatarId): Promise<void> {
    const { rowCount } = await this.pool.query(`UPDATE users SET avatar_id = $2 WHERE id = $1`, [userId, avatarId]);
    if (!rowCount) throw new Error("Usuário não encontrado.");
  }

  async getUserEquipment(userId: string): Promise<EquippedLoadout> {
    const { rows } = await this.pool.query(`SELECT equipment_json FROM users WHERE id = $1`, [userId]);
    if (!rows[0]) throw new Error("Usuário não encontrado.");
    return sanitizeEquippedLoadout(rows[0].equipment_json);
  }

  async updateUserEquipment(userId: string, equipped: EquippedLoadout): Promise<void> {
    const { rowCount } = await this.pool.query(`UPDATE users SET equipment_json = $2::jsonb WHERE id = $1`, [
      userId,
      JSON.stringify(equipped),
    ]);
    if (!rowCount) throw new Error("Usuário não encontrado.");
  }

  private async owned(userId: string, db: pg.Pool | pg.PoolClient): Promise<InventoryCounts> {
    const { rows } = await db.query("SELECT item_id, quantity FROM user_inventory WHERE user_id=$1", [userId]);
    const counts: InventoryCounts = {};
    for (const { item_id, quantity } of rows) if (isEquipmentId(item_id)) counts[item_id] = quantity;
    return counts;
  }

  async getLoot(userId: string): Promise<LootState> {
    const { rows } = await this.pool.query(
      "SELECT match_id FROM match_chests WHERE user_id=$1 AND reward_id IS NULL ORDER BY match_id",
      [userId],
    );
    return { quantities: await this.owned(userId, this.pool), chests: rows.map((row) => row.match_id) };
  }

  async openChest(userId: string, matchId: string): Promise<EquipmentId | null> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Serializa aberturas de baús distintos da mesma conta, inclusive em duas abas.
      await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [userId]);
      const keys = [userId, matchId];
      const { rows } = await client.query(
        "SELECT reward_id FROM match_chests WHERE user_id=$1 AND match_id=$2 FOR UPDATE",
        keys,
      );
      if (!rows.length) {
        await client.query("ROLLBACK");
        return null;
      }
      let item: EquipmentId = rows[0].reward_id;
      if (!item) {
        item = drawReward(await this.owned(userId, client));
        await client.query(
          `INSERT INTO user_inventory(user_id,item_id) VALUES($1,$2)
          ON CONFLICT(user_id,item_id) DO UPDATE SET quantity=user_inventory.quantity+1`,
          [userId, item],
        );
        await client.query("UPDATE match_chests SET reward_id=$3 WHERE user_id=$1 AND match_id=$2", [...keys, item]);
      }
      await client.query("COMMIT");
      return item;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async createSession(session: SessionRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO auth_sessions (token_hash, user_id, created_at, expires_at) VALUES ($1, $2, $3, $4)`,
      [session.tokenHash, session.userId, session.createdAt, session.expiresAt],
    );
  }

  async findSessionUser(tokenHash: string, now: Date): Promise<AuthUser | null> {
    const { rows } = await this.pool.query(
      `SELECT u.id, u.username, u.display_name, u.avatar_id, u.created_at
         FROM auth_sessions s
         JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = $1 AND s.expires_at > $2`,
      [tokenHash, now],
    );
    return rows[0] ? toAuthUser(rows[0]) : null;
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.pool.query(`DELETE FROM auth_sessions WHERE token_hash = $1`, [tokenHash]);
  }

  /**
   * Partida e participantes numa única transação. Se a partida já existir (mesmo id), nada é gravado
   * e devolve false: o fim de partida nunca duplica linhas.
   */
  async saveMatch(record: MatchRecord): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const inserted = await client.query(
        `INSERT INTO matches
           (id, map_id, mode, winner_type, winner_team, winner_user_id, mvp_user_id, turns_count, finished_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO NOTHING
         RETURNING id`,
        [
          record.id,
          record.mapId,
          record.mode,
          record.winnerType,
          record.winnerTeam,
          record.winnerUserId,
          record.mvpUserId,
          record.turnsCount,
          record.finishedAt,
        ],
      );
      if (inserted.rowCount === 0) {
        await client.query("ROLLBACK");
        return false;
      }
      for (const p of record.participants) {
        await client.query(
          `INSERT INTO match_participants
             (match_id, user_id, nickname, team, outcome, damage_dealt, kills, shots_fired, shots_hit,
              items_used, survived, is_mvp)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            record.id,
            p.userId,
            p.nickname,
            p.team,
            p.outcome,
            p.damageDealt,
            p.kills,
            p.shotsFired,
            p.shotsHit,
            p.itemsUsed,
            p.survived,
            p.isMvp,
          ],
        );
        await client.query("INSERT INTO match_chests (user_id,match_id) VALUES ($1,$2)", [p.userId, record.id]);
      }
      await client.query("COMMIT");
      return true;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async profileStats(userId: string): Promise<PlayerProfileStats | null> {
    const { rows } = await this.pool.query(
      `SELECT ${TOTALS_SELECT}
         FROM users u
         LEFT JOIN match_participants p ON p.user_id = u.id
        WHERE u.id = $1
        GROUP BY u.id`,
      [userId],
    );
    return rows[0] ? toProfileStats(toTotals(rows[0])) : null;
  }

  async leaderboard(limit: number): Promise<PlayerProfileStats[]> {
    const { rows } = await this.pool.query(
      `SELECT ${TOTALS_SELECT}
         FROM users u
         JOIN match_participants p ON p.user_id = u.id
        GROUP BY u.id
        ORDER BY wins DESC, total_kills DESC, total_damage DESC, u.id ASC
        LIMIT $1`,
      [limit],
    );
    return rows.map((r) => toProfileStats(toTotals(r)));
  }

  async matchHistory(limit: number, userId?: string): Promise<MatchHistoryEntry[]> {
    const { rows: matchRows } = await this.pool.query(
      `SELECT id, map_id, mode, winner_type, winner_team, winner_user_id, mvp_user_id, turns_count, finished_at
         FROM matches m
        WHERE $2::text IS NULL
           OR EXISTS (SELECT 1 FROM match_participants mp WHERE mp.match_id = m.id AND mp.user_id = $2)
        ORDER BY finished_at DESC, id DESC
        LIMIT $1`,
      [limit, userId ?? null],
    );
    if (matchRows.length === 0) return [];

    const ids = matchRows.map((r) => r.id as string);
    const { rows: partRows } = await this.pool.query(
      `SELECT match_id, user_id, nickname, team, outcome, damage_dealt, kills, shots_fired, shots_hit,
              items_used, survived, is_mvp
         FROM match_participants
        WHERE match_id = ANY($1::text[])
        ORDER BY id`,
      [ids],
    );

    const participantsByMatch = new Map<string, MatchParticipantRecord[]>();
    for (const r of partRows) {
      const list = participantsByMatch.get(r.match_id) ?? [];
      list.push({
        userId: r.user_id,
        nickname: r.nickname,
        team: r.team,
        outcome: r.outcome,
        damageDealt: r.damage_dealt,
        kills: r.kills,
        shotsFired: r.shots_fired,
        shotsHit: r.shots_hit,
        itemsUsed: r.items_used,
        survived: r.survived,
        isMvp: r.is_mvp,
      });
      participantsByMatch.set(r.match_id, list);
    }

    return matchRows.map((r) =>
      toHistoryEntry({
        id: r.id,
        mapId: r.map_id,
        mode: r.mode,
        winnerType: r.winner_type,
        winnerTeam: r.winner_team,
        winnerUserId: r.winner_user_id,
        mvpUserId: r.mvp_user_id,
        turnsCount: r.turns_count,
        finishedAt: iso(r.finished_at),
        participants: participantsByMatch.get(r.id) ?? [],
      }),
    );
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

function toAuthUser(r: {
  id: string;
  username: string;
  display_name: string;
  avatar_id: string;
  created_at: Date | string;
}): AuthUser {
  return {
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    avatarId: avatarOrDefault(r.avatar_id),
    createdAt: iso(r.created_at),
  };
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === UNIQUE_VIOLATION;
}
