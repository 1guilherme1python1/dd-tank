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
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const REQUIRED_VARS = ["PORT", "ADMIN_PASSWORD", "MAX_PLAYERS"] as const;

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
  };
}
