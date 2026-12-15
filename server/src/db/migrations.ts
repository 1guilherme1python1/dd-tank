import type pg from "pg";

/**
 * Schema do banco. Tudo com IF NOT EXISTS: rodar de novo não muda nada.
 * Os CHECKs espelham os tipos de shared/auth.ts e a regra de usuário em minúsculo.
 */
export const MIGRATION_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY,
     username TEXT NOT NULL UNIQUE CHECK (username = lower(username)),
     display_name TEXT NOT NULL,
     password_hash TEXT NOT NULL,
     created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,
  // Avatar escolhido no cadastro. Idempotente: contas antigas ganham 'red'.
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_id TEXT NOT NULL DEFAULT 'red'`,
  `CREATE TABLE IF NOT EXISTS auth_sessions (
     token_hash TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     expires_at TIMESTAMPTZ NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS auth_sessions_user_id_idx ON auth_sessions (user_id)`,
  `CREATE INDEX IF NOT EXISTS auth_sessions_expires_at_idx ON auth_sessions (expires_at)`,
  `CREATE TABLE IF NOT EXISTS matches (
     id TEXT PRIMARY KEY,
     map_id TEXT NOT NULL,
     mode TEXT NOT NULL CHECK (mode IN ('2v2', 'ffa')),
     winner_type TEXT NOT NULL CHECK (winner_type IN ('TEAM', 'PLAYER', 'DRAW')),
     winner_team TEXT NULL,
     winner_user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
     mvp_user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
     turns_count INTEGER NOT NULL,
     finished_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,
  `CREATE TABLE IF NOT EXISTS match_participants (
     id BIGSERIAL PRIMARY KEY,
     match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     nickname TEXT NOT NULL,
     team TEXT NULL,
     outcome TEXT NOT NULL CHECK (outcome IN ('WIN', 'LOSS', 'DRAW')),
     damage_dealt INTEGER NOT NULL,
     kills INTEGER NOT NULL,
     shots_fired INTEGER NOT NULL,
     shots_hit INTEGER NOT NULL,
     items_used INTEGER NOT NULL,
     survived BOOLEAN NOT NULL,
     is_mvp BOOLEAN NOT NULL,
     UNIQUE (match_id, user_id)
   )`,
  `CREATE INDEX IF NOT EXISTS match_participants_match_id_idx ON match_participants (match_id)`,
  `CREATE INDEX IF NOT EXISTS match_participants_user_id_idx ON match_participants (user_id)`,
  // Níveis e XP. Contas e partidas antigas ficam com level 1 e XP 0 (os DEFAULTs) sem reescrever nada.
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS xp INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS level INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE match_participants ADD COLUMN IF NOT EXISTS xp_earned INTEGER NOT NULL DEFAULT 0`,
];

/** Chave fixa do advisory lock: duas instâncias subindo juntas não rodam o schema ao mesmo tempo. */
const MIGRATION_LOCK_KEY = "ddtank-schema";

/** Cria/atualiza o schema dentro de uma transação. Idempotente. */
export async function runMigrations(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [MIGRATION_LOCK_KEY]);
    for (const statement of MIGRATION_STATEMENTS) {
      await client.query(statement);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
