import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AdminAuth, FailureRateLimiter } from "../src/auth/adminAuth.js";
import { RoomManager, type Outcome, type Scheduler } from "../src/room/RoomManager.js";

const PASSWORD = "s3cret";

/** Scheduler manual: os timers só disparam quando o teste chama fireAll(). */
class FakeScheduler implements Scheduler {
  private timers = new Map<number, () => void>();
  private next = 1;
  setTimeout(fn: () => void): unknown {
    const id = this.next++;
    this.timers.set(id, fn);
    return id;
  }
  clearTimeout(handle: unknown): void {
    this.timers.delete(handle as number);
  }
  get pending(): number {
    return this.timers.size;
  }
  fireAll(): void {
    for (const [id, fn] of [...this.timers]) {
      this.timers.delete(id);
      fn();
    }
  }
}

function setup(options: { maxPlayers?: number } = {}) {
  let now = 1_000_000;
  const scheduler = new FakeScheduler();
  const limiter = new FailureRateLimiter({ maxFailures: 5, windowMs: 60_000, now: () => now });
  const room = new RoomManager({
    maxPlayers: options.maxPlayers ?? 4,
    adminAuth: new AdminAuth(PASSWORD, limiter),
    reconnectGraceMs: 15_000,
    scheduler,
  });
  return {
    room,
    scheduler,
    advance(ms: number) {
      now += ms;
    },
  };
}

function errorOf(result: Outcome): string {
  assert.equal(result.ok, false, "esperava erro, mas a operação foi aceita");
  return (result as { ok: false; error: string }).error;
}

/** Entra com um socket usando uma conta de teste (id "acc-<socket>"). */
function join(room: RoomManager, socketId: string, nickname: string) {
  const r = room.join(socketId, { playerId: "acc-" + socketId, nickname: nickname });
  assert.equal(r.ok, true, `join de ${nickname} deveria funcionar`);
  return r as { ok: true; playerId: string };
}

function playerByNick(room: RoomManager, nickname: string) {
  const p = room.getState().players.find((x) => x.nickname === nickname);
  assert.ok(p, `jogador ${nickname} deveria existir`);
  return p;
}

describe("RoomManager: entrada e validação", () => {
  it("limita a sala a maxPlayers e rejeita a quinta entrada", () => {
    const { room } = setup();
    ["Ana", "Beto", "Caio", "Dani"].forEach((n, i) => join(room, `s${i}`, n));
    assert.match(errorOf(room.join("s4", { playerId: "acc-s4", nickname: "Eva" })), /Sala cheia/);
    assert.equal(room.getState().players.length, 4);
  });

  it("valida o apelido (tamanho e caracteres) e bloqueia duplicado sem diferenciar maiúsculas", () => {
    const { room } = setup();
    assert.match(errorOf(room.join("a", { playerId: "acc-a", nickname: " x " })), /entre 2 e 16/);
    assert.match(errorOf(room.join("a", { playerId: "acc-a", nickname: "a".repeat(17) })), /entre 2 e 16/);
    assert.match(errorOf(room.join("a", { playerId: "acc-a", nickname: "<script>" })), /apenas letras/);
    join(room, "a", "Ana");
    assert.match(errorOf(room.join("b", { playerId: "acc-b", nickname: "  ANA " })), /já está em uso/);
  });

  it("o id da conta vira o id do jogador e o estado público não traz segredos", () => {
    const { room } = setup();
    const joined = join(room, "a", "Ana");
    assert.equal(joined.playerId, "acc-a");
    assert.equal(room.getState().players[0]!.id, "acc-a");
    const json = JSON.stringify(room.getState());
    assert.equal(json.includes("passwordHash"), false);
    assert.equal(json.includes("tokenHash"), false);
    assert.equal(json.includes("sessionToken"), false);
  });
});

describe("RoomManager: fase PLAYING e reconexão", () => {
  it("bloqueia novos jogadores em PLAYING, mas permite reconexão de participante", () => {
    const { room } = setup();
    const a = join(room, "sa", "Ana");
    const b = join(room, "sb", "Beto");
    assert.equal(room.authenticateAdmin("sa", PASSWORD, "ip").ok, true);
    room.setReady("sa", true);
    room.setReady("sb", true);
    assert.equal(room.startMatch("sa").ok, true);

    assert.match(errorOf(room.join("sc", { playerId: "acc-sc", nickname: "Caio" })), /Partida em andamento/);

    room.handleDisconnect("sb");
    const back = room.join("sb2", { playerId: b.playerId, nickname: "Beto" });
    assert.equal(back.ok, true);
    assert.equal(a.playerId !== b.playerId, true);
    assert.equal(playerByNick(room, "Beto").connected, true);
  });

  it("na LOBBY, reconecta dentro de 15s restaurando time, pronto e admin", () => {
    const { room, scheduler } = setup();
    const a = join(room, "sa", "Ana");
    join(room, "sb", "Beto");
    room.authenticateAdmin("sa", PASSWORD, "ip");
    room.setReady("sa", true);
    const before = playerByNick(room, "Ana");
    const teamBefore = before.team;

    room.handleDisconnect("sa");
    assert.equal(playerByNick(room, "Ana").connected, false);
    assert.equal(scheduler.pending, 1, "deve haver timer de tolerância");

    const back = room.join("sa2", { playerId: a.playerId, nickname: "Ana" });
    assert.equal(back.ok, true);
    const after = playerByNick(room, "Ana");
    assert.equal(after.connected, true);
    assert.equal(after.isAdmin, true);
    assert.equal(after.isReady, true);
    assert.equal(after.team, teamBefore);
    assert.equal(scheduler.pending, 0, "timer deve ser cancelado ao reconectar");
  });

  it("na LOBBY, remove o jogador que não reconectou após o tempo de tolerância", () => {
    const { room, scheduler } = setup();
    join(room, "sa", "Ana");
    join(room, "sb", "Beto");
    room.handleDisconnect("sb");
    scheduler.fireAll();
    const names = room.getState().players.map((p) => p.nickname);
    assert.deepEqual(names, ["Ana"]);
  });

  it("a mesma conta em outra aba assume a vaga e o socket antigo perde o vínculo", () => {
    const { room } = setup();
    join(room, "sa", "Ana");
    join(room, "sb", "Beto");
    room.authenticateAdmin("sa", PASSWORD, "ip");

    const takeover = room.join("sa2", { playerId: "acc-sa", nickname: "Ana" });
    assert.equal(takeover.ok, true);
    assert.equal(room.getState().players.length, 2, "não pode ocupar dois slots");
    assert.equal(playerByNick(room, "Ana").isAdmin, true, "admin é preservado no takeover");

    assert.match(errorOf(room.setReady("sa", true)), /Você não está na sala/, "socket antigo perdeu a vaga");
    assert.equal(room.setReady("sa2", true).ok, true, "socket novo age como o jogador");
  });

  it("conta diferente com apelido de outra conta é recusada", () => {
    const { room } = setup();
    join(room, "sa", "Ana");
    assert.match(errorOf(room.join("sx", { playerId: "acc-outro", nickname: "Ana" })), /já está em uso/);
  });

  it("mantém o jogador em PLAYING ao desconectar, sem remover após a tolerância", () => {
    const { room, scheduler } = setup();
    join(room, "sa", "Ana");
    join(room, "sb", "Beto");
    room.authenticateAdmin("sa", PASSWORD, "ip");
    room.setReady("sa", true);
    room.setReady("sb", true);
    room.startMatch("sa");

    room.handleDisconnect("sb");
    scheduler.fireAll();
    const state = room.getState();
    assert.equal(state.players.length, 2);
    assert.equal(playerByNick(room, "Beto").connected, false);
  });
});

describe("adminAuth: senha e rate limit", () => {
  it("aceita a senha correta e rejeita a errada", () => {
    const { room } = setup();
    join(room, "sa", "Ana");
    assert.match(errorOf(room.authenticateAdmin("sa", "errada", "ip")), /incorreta/);
    assert.equal(room.authenticateAdmin("sa", PASSWORD, "ip").ok, true);
    assert.equal(playerByNick(room, "Ana").isAdmin, true);
  });

  it("bloqueia após 5 falhas no minuto e libera depois da janela", () => {
    let now = 0;
    const limiter = new FailureRateLimiter({ maxFailures: 5, windowMs: 60_000, now: () => now });
    const auth = new AdminAuth(PASSWORD, limiter);
    for (let i = 0; i < 5; i++) {
      assert.equal(auth.verify("errada", "1.2.3.4").ok, false);
    }
    const blocked = auth.verify(PASSWORD, "1.2.3.4");
    assert.equal(blocked.ok, false);
    assert.match((blocked as { error: string }).error, /Muitas tentativas/);

    // Outro IP não é afetado.
    assert.equal(auth.verify(PASSWORD, "9.9.9.9").ok, true);

    now = 60_001;
    assert.equal(auth.verify(PASSWORD, "1.2.3.4").ok, true);
  });

  it("admin desbloqueia com a senha correta e pode assumir controle de outro admin", () => {
    const { room } = setup();
    join(room, "sa", "Ana");
    join(room, "sb", "Beto");
    room.authenticateAdmin("sa", PASSWORD, "ip");
    // Ana cai; Beto assume o controle.
    room.handleDisconnect("sa");
    assert.equal(room.authenticateAdmin("sb", PASSWORD, "ip2").ok, true);
    assert.equal(playerByNick(room, "Beto").isAdmin, true);
    assert.equal(playerByNick(room, "Ana").isAdmin, false);
  });
});

describe("RoomManager: permissões de admin", () => {
  it("rejeita ações admin:* de quem não é admin", () => {
    const { room } = setup();
    join(room, "sa", "Ana");
    join(room, "sb", "Beto");
    assert.match(errorOf(room.updateConfig("sa", { mode: "ffa" })), /restrito ao administrador/);
    assert.match(errorOf(room.kickPlayer("sa", playerByNick(room, "Beto").id)), /restrito/);
    assert.match(errorOf(room.startMatch("sa")), /restrito/);
    assert.match(errorOf(room.returnToLobby("sa")), /restrito/);
    assert.match(errorOf(room.movePlayerTeam("sa", playerByNick(room, "Beto").id, "RED")), /restrito/);
  });
});

describe("RoomManager: modos e times", () => {
  it("trocar para ffa limpa os times e força fogo amigo desligado", () => {
    const { room } = setup();
    join(room, "sa", "Ana");
    join(room, "sb", "Beto");
    join(room, "sc", "Caio");
    room.authenticateAdmin("sa", PASSWORD, "ip");
    assert.equal(room.updateConfig("sa", { friendlyFire: true }).ok, true);
    assert.equal(room.getState().config.friendlyFire, true);

    assert.equal(room.updateConfig("sa", { mode: "ffa" }).ok, true);
    const state = room.getState();
    assert.equal(state.config.mode, "ffa");
    assert.equal(state.config.friendlyFire, false);
    assert.ok(state.players.every((p) => p.team === null));
  });

  it("voltar para 2v2 redistribui com no máximo ceil(maxPlayers/2) por time", () => {
    const { room } = setup();
    ["Ana", "Beto", "Caio", "Dani"].forEach((n, i) => join(room, `s${i}`, n));
    room.authenticateAdmin("s0", PASSWORD, "ip");
    room.updateConfig("s0", { mode: "ffa" });
    assert.equal(room.updateConfig("s0", { mode: "2v2" }).ok, true);
    const players = room.getState().players;
    assert.ok(players.every((p) => p.team !== null), "todos devem ter time");
    assert.equal(players.filter((p) => p.team === "RED").length, 2);
    assert.equal(players.filter((p) => p.team === "BLUE").length, 2);
  });

  it("selectTeam respeita a capacidade por time no 2v2", () => {
    const { room } = setup();
    join(room, "sa", "Ana"); // RED
    join(room, "sb", "Beto"); // BLUE
    join(room, "sc", "Caio"); // RED
    join(room, "sd", "Dani"); // BLUE
    assert.match(errorOf(room.selectTeam("sa", "BLUE")), /cheio/);
  });

  it("selectTeam é rejeitado no ffa", () => {
    const { room } = setup();
    join(room, "sa", "Ana");
    room.authenticateAdmin("sa", PASSWORD, "ip");
    room.updateConfig("sa", { mode: "ffa" });
    assert.match(errorOf(room.selectTeam("sa", "RED")), /não usa times/);
  });

  it("valida o patch de configuração", () => {
    const { room } = setup();
    join(room, "sa", "Ana");
    room.authenticateAdmin("sa", PASSWORD, "ip");
    assert.match(errorOf(room.updateConfig("sa", { turnTimeSeconds: 45 })), /Tempo de turno/);
    assert.match(errorOf(room.updateConfig("sa", { mapId: "marte" })), /Mapa inválido/);
    assert.match(errorOf(room.updateConfig("sa", { windEnabled: "sim" })), /vento/);
  });
});

describe("RoomManager: expulsão", () => {
  it("não permite expulsar o próprio admin e expulsa o alvo devolvendo o socket", () => {
    const { room } = setup();
    join(room, "sa", "Ana");
    join(room, "sb", "Beto");
    room.authenticateAdmin("sa", PASSWORD, "ip");
    const ana = playerByNick(room, "Ana");
    const beto = playerByNick(room, "Beto");

    assert.match(errorOf(room.kickPlayer("sa", ana.id)), /não pode expulsar a si mesmo/);

    const result = room.kickPlayer("sa", beto.id);
    assert.equal(result.ok, true);
    assert.equal((result as { targetSocketId: string }).targetSocketId, "sb");
    assert.deepEqual(
      room.getState().players.map((p) => p.nickname),
      ["Ana"],
    );
    // O socket expulso não pode mais agir na sala.
    assert.match(errorOf(room.setReady("sb", true)), /não está na sala/);
  });
});

describe("RoomManager: startMatch e returnToLobby", () => {
  it("valida as regras de início antes de entrar em PLAYING", () => {
    const { room } = setup();
    join(room, "sa", "Ana");
    room.authenticateAdmin("sa", PASSWORD, "ip");

    assert.match(errorOf(room.startMatch("sa")), /pelo menos 2 jogadores/);

    join(room, "sb", "Beto"); // BLUE
    assert.match(errorOf(room.startMatch("sa")), /Aguardando ficar pronto/);

    room.setReady("sa", true);
    room.setReady("sb", true);
    // Ambos no RED: o 2v2 exige um jogador em cada time.
    room.movePlayerTeam("sa", playerByNick(room, "Beto").id, "RED");
    assert.match(errorOf(room.startMatch("sa")), /Time Azul precisa/);

    room.movePlayerTeam("sa", playerByNick(room, "Beto").id, "BLUE");
    assert.equal(room.startMatch("sa").ok, true);
    assert.equal(room.getState().phase, "PLAYING");
    assert.match(errorOf(room.startMatch("sa")), /já está em andamento/);
  });

  it("no ffa não exige times e aceita partida com 2 jogadores prontos", () => {
    const { room } = setup();
    join(room, "sa", "Ana");
    join(room, "sb", "Beto");
    room.authenticateAdmin("sa", PASSWORD, "ip");
    room.updateConfig("sa", { mode: "ffa" });
    room.setReady("sa", true);
    room.setReady("sb", true);
    assert.equal(room.startMatch("sa").ok, true);
  });

  it("returnToLobby volta para LOBBY e zera o pronto de todos", () => {
    const { room } = setup();
    join(room, "sa", "Ana");
    join(room, "sb", "Beto");
    room.authenticateAdmin("sa", PASSWORD, "ip");
    room.setReady("sa", true);
    room.setReady("sb", true);
    room.startMatch("sa");

    assert.equal(room.returnToLobby("sa").ok, true);
    const state = room.getState();
    assert.equal(state.phase, "LOBBY");
    assert.ok(state.players.every((p) => p.isReady === false));
  });
});
