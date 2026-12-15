import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import express from "express";
import { AVATAR_IDS, AVATAR_OPTIONS, DEFAULT_AVATAR_ID, type AuthUser, type MatchPlayerState } from "@ddtank/shared";
import { AccountService } from "../src/auth/accounts.js";
import { FailureRateLimiter, AdminAuth } from "../src/auth/adminAuth.js";
import { InMemoryRepository } from "../src/db/inMemoryRepository.js";
import { MIGRATION_STATEMENTS } from "../src/db/migrations.js";
import { createApiRouter } from "../src/http/apiRoutes.js";
import { MatchManager } from "../src/match/MatchManager.js";
import { RoomManager } from "../src/room/RoomManager.js";
import { FakeClock } from "./fakeClock.js";

const PASSWORD = "s3cret";
const noopScheduler = { setTimeout: () => 0, clearTimeout: () => {} };

function makeAccounts() {
  const repo = new InMemoryRepository();
  const accounts = new AccountService({
    repo,
    loginLimiter: new FailureRateLimiter({ maxFailures: 5, windowMs: 60_000 }),
  });
  return { repo, accounts };
}

const ANA = { username: "ana.silva", displayName: "Ana", password: "segredo1" };

describe("avatares: catálogo", () => {
  it("tem os 6 avatares, com arquivo e nome, e o padrão é o vermelho", () => {
    assert.deepEqual([...AVATAR_IDS], ["red", "blue", "pink", "street", "neko", "cool"]);
    assert.equal(AVATAR_OPTIONS.length, 6);
    assert.equal(DEFAULT_AVATAR_ID, "red");
    assert.equal(AVATAR_OPTIONS.find((o) => o.id === "neko")?.file, "avatar-neko.png");
  });

  it("a migração adiciona avatar_id com padrão 'red' de forma idempotente", () => {
    const alter = MIGRATION_STATEMENTS.find((s) => s.includes("avatar_id"));
    assert.ok(alter);
    assert.match(alter, /ADD COLUMN IF NOT EXISTS avatar_id TEXT NOT NULL DEFAULT 'red'/);
  });
});

describe("cadastro: avatar e confirmação de senha", () => {
  it("aceita um avatar válido e grava no usuário", async () => {
    const { accounts } = makeAccounts();
    const r = await accounts.register({ ...ANA, avatarId: "neko" });
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.value.user.avatarId, "neko");
  });

  it("sem avatar informado, usa o padrão 'red'", async () => {
    const { accounts } = makeAccounts();
    const r = await accounts.register(ANA);
    assert.ok(r.ok);
    if (r.ok) assert.equal(r.value.user.avatarId, "red");
  });

  it("recusa avatar fora do catálogo com 400", async () => {
    const { accounts } = makeAccounts();
    const r = await accounts.register({ ...ANA, avatarId: "dragon" });
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.status, 400);
      assert.match(r.error, /Avatar inválido/);
    }
  });

  it("recusa confirmação diferente da senha com 400 e a mensagem exata", async () => {
    const { accounts } = makeAccounts();
    const r = await accounts.register({ ...ANA, confirmPassword: "segredo2" });
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.status, 400);
      assert.equal(r.error, "As senhas não coincidem.");
    }
  });

  it("aceita confirmação igual, e também a ausência de confirmação", async () => {
    const { accounts } = makeAccounts();
    assert.equal((await accounts.register({ ...ANA, confirmPassword: ANA.password })).ok, true);
    const other = await accounts.register({ username: "bia.lima", displayName: "Bia", password: "segredo1" });
    assert.equal(other.ok, true);
  });
});

describe("troca de avatar (serviço)", () => {
  it("troca o avatar da conta dona do token e devolve o usuário novo", async () => {
    const { accounts, repo } = makeAccounts();
    const session = must(await accounts.register({ ...ANA, avatarId: "red" }));
    const r = await accounts.setAvatar(session.token, { avatarId: "cool" });
    assert.ok(r.ok);
    if (r.ok) assert.equal(r.value.avatarId, "cool");
    assert.equal((await repo.findUserById(session.user.id))?.avatarId, "cool");
  });

  it("recusa avatar inválido, avatar ausente e token inválido", async () => {
    const { accounts } = makeAccounts();
    const session = must(await accounts.register(ANA));
    const bad = await accounts.setAvatar(session.token, { avatarId: "dragon" });
    assert.equal(bad.ok, false);
    if (!bad.ok) assert.equal(bad.status, 400);
    const missing = await accounts.setAvatar(session.token, {});
    assert.equal(missing.ok, false);
    if (!missing.ok) assert.equal(missing.status, 400);
    const anon = await accounts.setAvatar("token-que-nao-existe", { avatarId: "pink" });
    assert.equal(anon.ok, false);
    if (!anon.ok) assert.equal(anon.status, 401);
  });
});

/** Sobe a API num porta livre, com repositório em memória. */
async function startApi() {
  const { repo, accounts } = makeAccounts();
  const app = express();
  app.use("/api", createApiRouter({ accounts, repo }));
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${port}/api`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe("API: cadastro e PATCH /auth/avatar", () => {
  let api: Awaited<ReturnType<typeof startApi>>;
  before(async () => {
    api = await startApi();
  });
  after(async () => {
    await api.close();
  });

  it("register com senhas diferentes responde 400 com a mensagem", async () => {
    const res = await fetch(`${api.base}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...ANA, confirmPassword: "outra-senha" }),
    });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: "As senhas não coincidem." });
  });

  it("PATCH com token troca o avatar e responde { user }; sem token responde 401", async () => {
    const reg = await fetch(`${api.base}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...ANA, username: "patch.user" }),
    });
    const { token } = (await reg.json()) as { token: string };

    const ok = await fetch(`${api.base}/auth/avatar`, {
      method: "PATCH",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ avatarId: "street" }),
    });
    assert.equal(ok.status, 200);
    const body = (await ok.json()) as { user: AuthUser };
    assert.equal(body.user.avatarId, "street");

    const anon = await fetch(`${api.base}/auth/avatar`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ avatarId: "street" }),
    });
    assert.equal(anon.status, 401);
  });
});

function must<T extends { token: string }>(result: { ok: true; value: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new Error(`esperava sucesso: ${result.error}`);
  return result.value;
}

describe("avatar na sala e na partida", () => {
  function setup(identities: { nickname: string; avatarId?: "pink" | "cool" }[]) {
    const room = new RoomManager({
      maxPlayers: 4,
      adminAuth: new AdminAuth(PASSWORD, new FailureRateLimiter({ maxFailures: 5, windowMs: 60_000, now: () => Date.now() })),
      reconnectGraceMs: 15_000,
      scheduler: noopScheduler,
    });
    const clock = new FakeClock();
    const match = new MatchManager({ clock, random: () => 0.5 });
    identities.forEach((id, i) => {
      const socketId = `s${i}`;
      const joined = room.join(socketId, { playerId: `acc-${i}`, nickname: id.nickname, avatarId: id.avatarId });
      assert.ok(joined.ok);
      if (i === 0) {
        assert.ok(room.authenticateAdmin(socketId, PASSWORD, "ip").ok);
        assert.ok(room.updateConfig(socketId, { mode: "2v2", mapId: "meadow" }).ok);
      }
    });
    for (let i = 0; i < identities.length; i++) assert.ok(room.setReady(`s${i}`, true).ok);
    assert.ok(room.startMatch("s0").ok);
    assert.ok(match.start(room.getState()).ok);
    return { room, match };
  }

  it("o avatar escolhido chega ao jogador da sala e ao personagem da partida", () => {
    const { room, match } = setup([
      { nickname: "Ana", avatarId: "pink" },
      { nickname: "Beto", avatarId: "cool" },
    ]);
    const roomState = room.getState();
    assert.deepEqual(
      roomState.players.map((p) => p.avatarId),
      ["pink", "cool"],
    );
    const state = match.getState();
    assert.ok(state);
    const byName = (n: string): MatchPlayerState | undefined => state.players.find((p) => p.nickname === n);
    assert.equal(byName("Ana")?.avatarId, "pink");
    assert.equal(byName("Beto")?.avatarId, "cool");
  });

  it("sem avatar informado na entrada, o jogador usa o padrão 'red'", () => {
    const room = new RoomManager({
      maxPlayers: 4,
      adminAuth: new AdminAuth(PASSWORD, new FailureRateLimiter({ maxFailures: 5, windowMs: 60_000, now: () => Date.now() })),
      reconnectGraceMs: 15_000,
      scheduler: noopScheduler,
    });
    const joined = room.join("s0", { playerId: "acc-0", nickname: "Ana" });
    assert.ok(joined.ok);
    assert.equal(room.getState().players[0]?.avatarId, "red");
  });
});
