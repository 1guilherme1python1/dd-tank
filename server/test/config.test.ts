import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ConfigError, describeDatabaseUrl, loadConfig } from "../src/config.js";

const BASE_ENV = {
  PORT: "3000",
  MAX_PLAYERS: "4",
  DATABASE_URL: "postgres://ddtank_user:senha-do-banco@postgres:5432/ddtank",
};

describe("config: DATABASE_URL", () => {
  it("aceita postgres:// e postgresql://", () => {
    assert.equal(loadConfig({ ...BASE_ENV }).databaseUrl, BASE_ENV.DATABASE_URL);
    const alt = loadConfig({ ...BASE_ENV, DATABASE_URL: "postgresql://u:p@host/db" });
    assert.equal(alt.databaseUrl, "postgresql://u:p@host/db");
  });

  it("é obrigatória; a mensagem de erro não repete nenhum valor", () => {
    const env: Record<string, string> = { ...BASE_ENV };
    delete env.DATABASE_URL;
    assert.throws(
      () => loadConfig(env),
      (err: unknown) => err instanceof ConfigError && /DATABASE_URL/.test(err.message),
    );
  });

  it("URL inválida ou de outro protocolo é recusada sem vazar a senha", () => {
    const wrongScheme = "mysql://ddtank_user:senha-do-banco@postgres:5432/ddtank";
    const broken = "postgres://ddtank_user:senha-do-banco@:5432";
    for (const value of [wrongScheme, broken, "não é uma url senha-do-banco"]) {
      assert.throws(
        () => loadConfig({ ...BASE_ENV, DATABASE_URL: value }),
        (err: unknown) => {
          assert.ok(err instanceof ConfigError);
          assert.equal(err.message.includes("senha-do-banco"), false, "mensagem não repete a URL");
          return true;
        },
      );
    }
  });
});

describe("config: senha de admin removida", () => {
  it("ADMIN_PASSWORD no ambiente é ignorada sem falhar e não vira configuração", () => {
    const config = loadConfig({ ...BASE_ENV, ADMIN_PASSWORD: "qualquer-coisa" }) as unknown as Record<string, unknown>;
    assert.equal("adminPassword" in config, false);
  });
});

describe("config: descrição segura do banco para logs", () => {
  it("mostra só host, porta e banco; nunca usuário nem senha", () => {
    const text = describeDatabaseUrl(BASE_ENV.DATABASE_URL);
    assert.equal(text, "postgres:5432/ddtank");
    assert.equal(text.includes("senha-do-banco"), false);
    assert.equal(text.includes("ddtank_user"), false);
  });

  it("URL ilegível vira rótulo fixo", () => {
    assert.equal(describeDatabaseUrl("lixo senha-do-banco"), "<URL inválida>");
  });
});
