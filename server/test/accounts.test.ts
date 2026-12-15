import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AccountService, hashPassword, validatePassword, validateUsername, verifyPassword } from "../src/auth/accounts.js";
import { FailureRateLimiter } from "../src/auth/rateLimiter.js";
import { InMemoryRepository } from "../src/db/inMemoryRepository.js";

function setup() {
  let now = new Date("2026-06-01T12:00:00Z");
  const repo = new InMemoryRepository();
  const accounts = new AccountService({
    repo,
    loginLimiter: new FailureRateLimiter({ maxFailures: 5, windowMs: 60_000 }),
    now: () => now,
  });
  return {
    repo,
    accounts,
    advanceDays(days: number) {
      now = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    },
  };
}

const ANA = { username: "Ana.Silva", displayName: "Ana", password: "segredo1" };

describe("senha (scrypt)", () => {
  it("confere a senha certa e recusa a errada", async () => {
    const stored = await hashPassword("segredo1");
    assert.equal(stored.startsWith("scrypt$"), true);
    assert.equal(await verifyPassword("segredo1", stored), true);
    assert.equal(await verifyPassword("segredo2", stored), false);
  });

  it("dois hashes da mesma senha são diferentes (salt aleatório)", async () => {
    assert.notEqual(await hashPassword("segredo1"), await hashPassword("segredo1"));
  });

  it("formato inválido devolve falso sem lançar", async () => {
    assert.equal(await verifyPassword("x", "lixo"), false);
    assert.equal(await verifyPassword("x", "scrypt$zz$zz"), false);
  });
});

describe("validação de cadastro", () => {
  it("usuário: 3 a 16 caracteres de letras, números, '.', '_' e '-', em minúsculo", () => {
    assert.deepEqual(validateUsername("Ana.Silva_1"), { ok: true, value: "ana.silva_1" });
    assert.equal(validateUsername("ab").ok, false);
    assert.equal(validateUsername("a".repeat(17)).ok, false);
    assert.equal(validateUsername("ana silva").ok, false);
    assert.equal(validateUsername("joão").ok, false);
    assert.equal(validateUsername(42).ok, false);
  });

  it("senha: pelo menos 6 caracteres", () => {
    assert.equal(validatePassword("12345").ok, false);
    assert.equal(validatePassword("123456").ok, true);
  });
});

describe("cadastro e login", () => {
  it("cadastra, devolve token e usuário, e guarda só o hash", async () => {
    const { accounts, repo } = setup();
    const res = await accounts.register(ANA);
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.value.user.username, "ana.silva");
    assert.equal(res.value.user.displayName, "Ana");
    assert.equal(JSON.stringify(res.value.user).includes("scrypt$"), false, "resposta não traz o hash");

    const stored = await repo.findUserByUsername("ana.silva");
    assert.ok(stored);
    assert.notEqual(stored.passwordHash, "segredo1");
    assert.equal(stored.passwordHash.startsWith("scrypt$"), true);
  });

  it("username duplicado é recusado sem diferenciar maiúsculas (409)", async () => {
    const { accounts } = setup();
    assert.equal((await accounts.register(ANA)).ok, true);
    const again = await accounts.register({ ...ANA, username: "ANA.SILVA", displayName: "Outra" });
    assert.equal(again.ok, false);
    if (!again.ok) assert.equal(again.status, 409);
  });

  it("valida apelido e senha no cadastro (400)", async () => {
    const { accounts } = setup();
    const badName = await accounts.register({ ...ANA, username: "ana2", displayName: "<x>" });
    assert.equal(badName.ok, false);
    if (!badName.ok) assert.equal(badName.status, 400);
    const shortPass = await accounts.register({ ...ANA, username: "ana3", password: "123" });
    assert.equal(shortPass.ok, false);
    if (!shortPass.ok) assert.equal(shortPass.status, 400);
  });

  it("login aceita o usuário em qualquer caixa e recusa senha errada com a mesma mensagem de usuário inexistente", async () => {
    const { accounts } = setup();
    await accounts.register(ANA);

    const ok = await accounts.login({ username: "ANA.silva", password: "segredo1" }, "ip-1");
    assert.equal(ok.ok, true);

    const wrongPass = await accounts.login({ username: "ana.silva", password: "errada" }, "ip-2");
    const noUser = await accounts.login({ username: "ninguem", password: "errada" }, "ip-3");
    assert.equal(wrongPass.ok, false);
    assert.equal(noUser.ok, false);
    if (!wrongPass.ok && !noUser.ok) {
      assert.equal(wrongPass.error, noUser.error, "não revela quais contas existem");
      assert.equal(wrongPass.status, 401);
    }
  });

  it("depois de 5 falhas o IP fica bloqueado (429), mesmo com a senha certa", async () => {
    const { accounts } = setup();
    await accounts.register(ANA);
    for (let i = 0; i < 5; i++) {
      await accounts.login({ username: "ana.silva", password: "errada" }, "ip-bruto");
    }
    const blocked = await accounts.login({ username: "ana.silva", password: "segredo1" }, "ip-bruto");
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.equal(blocked.status, 429);

    const otherIp = await accounts.login({ username: "ana.silva", password: "segredo1" }, "ip-outro");
    assert.equal(otherIp.ok, true, "o bloqueio é por IP");
  });
});

describe("sessão", () => {
  it("token válido autentica; logout revoga; expira após 7 dias", async () => {
    const { accounts, advanceDays } = setup();
    const session = await accounts.register(ANA);
    assert.equal(session.ok, true);
    if (!session.ok) return;
    const token = session.value.token;

    assert.equal((await accounts.authenticate(token))?.username, "ana.silva");
    assert.equal(await accounts.authenticate("token-falso"), null);
    assert.equal(await accounts.authenticate(null), null);

    await accounts.logout(token);
    assert.equal(await accounts.authenticate(token), null, "logout revoga a sessão");

    const again = await accounts.login({ username: "ana.silva", password: "segredo1" }, "ip-x");
    assert.equal(again.ok, true);
    if (!again.ok) return;
    advanceDays(8);
    assert.equal(await accounts.authenticate(again.value.token), null, "sessão expira em 7 dias");
  });

  it("o banco guarda o hash do token, nunca o token", async () => {
    const { accounts, repo } = setup();
    const session = await accounts.register(ANA);
    assert.equal(session.ok, true);
    if (!session.ok) return;
    const { createHash } = await import("node:crypto");
    const now = new Date("2026-06-01T12:00:00Z"); // mesmo relógio fixo do setup()
    const hash = createHash("sha256").update(session.value.token, "utf8").digest("hex");
    assert.ok(await repo.findSessionUser(hash, now), "o hash do token encontra a sessão");
    assert.equal(await repo.findSessionUser(session.value.token, now), null, "o token em si não encontra");
  });
});
