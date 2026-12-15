import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import express from "express";
import { AccountService } from "../src/auth/accounts.js";
import { FailureRateLimiter } from "../src/auth/rateLimiter.js";
import { InMemoryRepository } from "../src/db/inMemoryRepository.js";
import { createApiRouter } from "../src/http/apiRoutes.js";

/** Sobe a API num porta livre, com repositório em memória. */
async function startApi(loginMaxFailures = 5) {
  const repo = new InMemoryRepository();
  const accounts = new AccountService({
    repo,
    loginLimiter: new FailureRateLimiter({ maxFailures: loginMaxFailures, windowMs: 60_000 }),
  });
  const app = express();
  app.use("/api", createApiRouter({ accounts, repo }));
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}/api`;
  return { repo, base, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

const json = async (res: Response) => ({ status: res.status, body: res.status === 204 ? null : await res.json() });

const post = (url: string, body: unknown, token?: string) =>
  fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const get = (url: string, token?: string) =>
  fetch(url, { headers: token ? { authorization: `Bearer ${token}` } : {} });

describe("API de autenticação", () => {
  let api: Awaited<ReturnType<typeof startApi>>;
  before(async () => {
    api = await startApi(100);
  });
  after(async () => {
    await api.close();
  });

  it("register: 201 com token e usuário, sem password_hash", async () => {
    const { status, body } = await json(
      await post(`${api.base}/auth/register`, { username: "Ana", displayName: "Ana", password: "segredo1" }),
    );
    assert.equal(status, 201);
    assert.equal(typeof body.token, "string");
    assert.equal(body.user.username, "ana");
    assert.equal(JSON.stringify(body).includes("scrypt$"), false);
    assert.equal(JSON.stringify(body).includes("passwordHash"), false);
  });

  it("register: duplicado (sem diferenciar maiúsculas) dá 409 e validação dá 400", async () => {
    const dup = await json(await post(`${api.base}/auth/register`, { username: "ANA", displayName: "Outra", password: "segredo1" }));
    assert.equal(dup.status, 409);
    assert.equal(typeof dup.body.error, "string");

    const bad = await json(await post(`${api.base}/auth/register`, { username: "x", displayName: "Bia", password: "segredo1" }));
    assert.equal(bad.status, 400);
  });

  it("JSON inválido vira 400 com mensagem genérica", async () => {
    const { status, body } = await json(await post(`${api.base}/auth/login`, "{nao-json"));
    assert.equal(status, 400);
    assert.match(body.error, /inválido/);
  });

  it("login certo devolve token; errado devolve 401", async () => {
    const ok = await json(await post(`${api.base}/auth/login`, { username: "ana", password: "segredo1" }));
    assert.equal(ok.status, 200);
    const bad = await json(await post(`${api.base}/auth/login`, { username: "ana", password: "errada" }));
    assert.equal(bad.status, 401);
  });

  it("me: 401 sem token; com token devolve usuário e estatísticas", async () => {
    const none = await get(`${api.base}/auth/me`);
    assert.equal(none.status, 401);

    const { body: login } = await json(await post(`${api.base}/auth/login`, { username: "ana", password: "segredo1" }));
    const me = await json(await get(`${api.base}/auth/me`, login.token));
    assert.equal(me.status, 200);
    assert.equal(me.body.user.username, "ana");
    assert.equal(me.body.stats.matchesPlayed, 0);
  });

  it("logout: 204 e o token deixa de funcionar", async () => {
    const { body: login } = await json(await post(`${api.base}/auth/login`, { username: "ana", password: "segredo1" }));
    const out = await post(`${api.base}/auth/logout`, {}, login.token);
    assert.equal(out.status, 204);
    const me = await get(`${api.base}/auth/me`, login.token);
    assert.equal(me.status, 401);
  });

  it("leaderboard e histórico são públicos; histórico 'mine' exige login", async () => {
    const board = await json(await get(`${api.base}/leaderboard`));
    assert.equal(board.status, 200);
    assert.deepEqual(board.body.players, []);

    const history = await json(await get(`${api.base}/matches/history`));
    assert.equal(history.status, 200);
    assert.deepEqual(history.body.matches, []);

    const mine = await get(`${api.base}/matches/history?mine=true`);
    assert.equal(mine.status, 401);
  });

  it("nenhuma resposta de erro vaza detalhes internos", async () => {
    const res = await get(`${api.base}/auth/me`, "token-qualquer");
    const text = await res.text();
    assert.equal(text.includes("stack"), false);
    assert.equal(text.includes("scrypt"), false);
  });
});

describe("API: limite de tentativas de login", () => {
  it("após as falhas permitidas, responde 429", async () => {
    const api = await startApi(3);
    try {
      await post(`${api.base}/auth/register`, { username: "bia", displayName: "Bia", password: "segredo1" });
      for (let i = 0; i < 3; i++) {
        await post(`${api.base}/auth/login`, { username: "bia", password: "errada" });
      }
      const blocked = await post(`${api.base}/auth/login`, { username: "bia", password: "segredo1" });
      assert.equal(blocked.status, 429);
    } finally {
      await api.close();
    }
  });
});
