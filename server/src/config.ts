import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

// Carrega o .env da raiz do monorepo (src/config.ts ou dist/config.js -> ../../.env).
// Dentro do Docker não há .env na imagem: as variáveis vêm do env_file do compose,
// e dotenv não sobrescreve variáveis já definidas no ambiente.
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../.env"), quiet: true });

export interface AppConfig {
  port: number;
  adminPassword: string;
  maxPlayers: number;
  nodeEnv: string;
  /** ATENÇÃO: contém a senha do banco. Use describeDatabaseUrl() para logar. */
  databaseUrl: string;
}

/**
 * Versão segura para log: só host, porta e nome do banco. Usuário e senha nunca aparecem.
 * Se a URL não puder ser lida, devolve um rótulo fixo (nunca o texto original).
 */
export function describeDatabaseUrl(databaseUrl: string): string {
  try {
    const url = new URL(databaseUrl);
    const port = url.port ? `:${url.port}` : "";
    return `${url.hostname}${port}/${url.pathname.replace(/^\//, "")}`;
  } catch {
    return "<URL inválida>";
  }
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const REQUIRED_VARS = ["PORT", "ADMIN_PASSWORD", "MAX_PLAYERS", "DATABASE_URL"] as const;

/** Aceita só URLs postgres:// ou postgresql:// com host. A mensagem de erro não repete o valor. */
function parseDatabaseUrl(raw: string): string {
  const value = raw.trim();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError("DATABASE_URL inválida: use o formato postgres://usuario:senha@host:porta/banco.");
  }
  if ((url.protocol !== "postgres:" && url.protocol !== "postgresql:") || !url.hostname) {
    throw new ConfigError("DATABASE_URL inválida: use o formato postgres://usuario:senha@host:porta/banco.");
  }
  return value;
}

function parseBoundedInteger(name: string, raw: string, min: number, max: number): number {
  if (!/^\d+$/.test(raw.trim())) {
    throw new ConfigError(`${name} deve ser um inteiro entre ${min} e ${max}.`);
  }
  const value = Number(raw.trim());
  if (value < min || value > max) {
    throw new ConfigError(`${name} deve ser um inteiro entre ${min} e ${max}.`);
  }
  return value;
}

/**
 * Valida as variáveis de ambiente e devolve a configuração tipada.
 * ATENÇÃO: o retorno contém ADMIN_PASSWORD. Nunca logue este objeto inteiro.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const missing = REQUIRED_VARS.filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new ConfigError(
      `Variáveis obrigatórias ausentes ou vazias: ${missing.join(", ")}. ` +
        "Copie .env.example para .env ou defina-as no ambiente.",
    );
  }

  return {
    port: parseBoundedInteger("PORT", env.PORT as string, 1, 65535),
    adminPassword: (env.ADMIN_PASSWORD as string).trim(),
    maxPlayers: parseBoundedInteger("MAX_PLAYERS", env.MAX_PLAYERS as string, 1, 16),
    nodeEnv: env.NODE_ENV?.trim() || "development",
    databaseUrl: parseDatabaseUrl(env.DATABASE_URL as string),
  };
}
