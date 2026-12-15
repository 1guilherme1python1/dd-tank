import {
  DEFAULT_AVATAR_ID,
  DEFAULT_EQUIPPED_LOADOUT,
  DEFAULT_MATCH_CONFIG,
  RECONNECT_GRACE_MS,
  type AvatarId,
  type EquippedLoadout,
  type MatchConfig,
  type Player,
  type RoomPhase,
  type RoomState,
  type TeamColor,
} from "@ddtank/shared";
import type { AdminAuth } from "../auth/adminAuth.js";
import { validateConfigPatch, validateNickname } from "./validation.js";

/** Resultado de uma operação: sucesso com dados extras, ou erro legível. */
export type Outcome<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });

/** Conta autenticada que entra na sala (o servidor já validou o token da sessão). */
export interface AccountIdentity {
  experience?: number;
  /** Id da conta. Também é o id do jogador na sala e na partida. */
  playerId: string;
  nickname: string;
  /** Sprite da conta. Sem ele, entra com o avatar padrão. */
  avatarId?: AvatarId;
  /** Equipamentos vestidos na mochila. Sem ele, começa com o loadout padrão. */
  equipped?: EquippedLoadout;
}

interface Session {
  experience: number;
  xpReward?: Player["xpReward"];
  playerId: string;
  nickname: string;
  avatarId: AvatarId;
  equipped: EquippedLoadout;
  team: TeamColor | null;
  isAdmin: boolean;
  isReady: boolean;
  connected: boolean;
  socketId: string | null;
  graceHandle: unknown;
}

type Found = { ok: true; session: Session } | { ok: false; error: string };

/** Abstração de timers para permitir testes determinísticos. */
export interface Scheduler {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const systemScheduler: Scheduler = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

export interface RoomManagerOptions {
  maxPlayers: number;
  adminAuth: AdminAuth;
  reconnectGraceMs?: number;
  scheduler?: Scheduler;
}

const isTeam = (value: unknown): value is TeamColor => value === "RED" || value === "BLUE";
const TEAM_LABEL: Record<TeamColor, string> = { RED: "Time Vermelho", BLUE: "Time Azul" };

/**
 * Sala única em memória. Concentra regras de lobby, sessão/reconexão, admin e início de partida.
 * Não conhece Socket.IO: quem chama passa o socketId e recebe um resultado.
 */
export class RoomManager {
  private phase: RoomPhase = "LOBBY";
  private config: MatchConfig = { ...DEFAULT_MATCH_CONFIG };
  /** playerId -> sessão. Mapa preserva a ordem de entrada. */
  private readonly sessions = new Map<string, Session>();
  private readonly socketToPlayer = new Map<string, string>();
  private readonly listeners = new Set<() => void>();

  private readonly maxPlayers: number;
  private readonly graceMs: number;
  private readonly scheduler: Scheduler;
  private readonly adminAuth: AdminAuth;

  constructor(options: RoomManagerOptions) {
    this.maxPlayers = options.maxPlayers;
    this.adminAuth = options.adminAuth;
    this.graceMs = options.reconnectGraceMs ?? RECONNECT_GRACE_MS;
    this.scheduler = options.scheduler ?? systemScheduler;
  }

  // -------------------------------------------------------------------------
  // Estado e notificações
  // -------------------------------------------------------------------------

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  getState(): RoomState {
    return {
      phase: this.phase,
      config: { ...this.config },
      maxPlayers: this.maxPlayers,
      players: [...this.sessions.values()].map((s) => this.toPlayer(s)),
    };
  }

  private toPlayer(s: Session): Player {
    return {
      id: s.playerId,
      experience: s.experience,
      xpReward: s.xpReward,
      nickname: s.nickname,
      avatarId: s.avatarId,
      equipped: { ...s.equipped },
      team: s.team,
      isAdmin: s.isAdmin,
      isReady: s.isReady,
      connected: s.connected,
    };
  }

  // -------------------------------------------------------------------------
  // Entrada, reconexão e saída
  // -------------------------------------------------------------------------

  /**
   * Entrada de uma conta já autenticada (quem chama valida o token). O id da conta vira o id do jogador:
   * - a mesma conta entrando de novo (F5, outra aba) assume a vaga existente, com time, pronto e admin;
   * - conta nova entra no lobby, se houver vaga e o apelido estiver livre.
   */
  join(socketId: string, identity: AccountIdentity): Outcome<{ playerId: string }> {
    const bound = this.sessionFor(socketId);
    if (bound.ok) {
      // Mesmo socket repetindo a entrada (retry do cliente): idempotente para a mesma conta.
      return bound.session.playerId === identity.playerId
        ? { ok: true, playerId: bound.session.playerId }
        : fail("Você já está na sala.");
    }

    const existing = this.sessions.get(identity.playerId);
    if (existing) return this.takeOver(socketId, existing, identity.avatarId, identity.equipped);

    const nickname = validateNickname(identity.nickname);
    if (!nickname.ok) return fail(nickname.error);
    if (this.phase !== "LOBBY") return fail("Partida em andamento. Aguarde o fim para entrar.");
    if (this.sessions.size >= this.maxPlayers) return fail("Sala cheia.");
    if (this.nicknameTaken(nickname.value)) return fail("Este apelido já está em uso na sala.");

    const session: Session = {
      playerId: identity.playerId,
      experience: identity.experience ?? 0,
      nickname: nickname.value,
      avatarId: identity.avatarId ?? DEFAULT_AVATAR_ID,
      equipped: identity.equipped ? { ...identity.equipped } : { ...DEFAULT_EQUIPPED_LOADOUT },
      team: this.config.mode === "2v2" ? this.pickTeam() : null,
      isAdmin: false,
      isReady: false,
      connected: true,
      socketId,
      graceHandle: null,
    };
    this.sessions.set(session.playerId, session);
    this.socketToPlayer.set(socketId, session.playerId);
    this.notify();
    return { ok: true, playerId: session.playerId };
  }

  /** A conta já está na sala: o novo socket assume a vaga e o antigo perde o vínculo. */
  private takeOver(
    socketId: string,
    session: Session,
    avatarId?: AvatarId,
    equipped?: EquippedLoadout,
  ): Outcome<{ playerId: string }> {
    if (session.socketId) this.socketToPlayer.delete(session.socketId);
    this.clearGrace(session);
    // Reentrar com o perfil já trocado: o avatar e os equipamentos novos valem na vaga existente.
    if (avatarId) session.avatarId = avatarId;
    if (equipped) session.equipped = { ...equipped };
    session.connected = true;
    session.socketId = socketId;
    this.socketToPlayer.set(socketId, session.playerId);
    this.notify();
    return { ok: true, playerId: session.playerId };
  }

  /** Só publica o ganho depois de a partida ter sido gravada. */
  updateExperience(matchId: string, totals: Map<string, number>): void {
    let changed = false;
    for (const [id, total] of totals) {
      const session = this.sessions.get(id);
      if (!session || total < session.experience || session.xpReward?.matchId === matchId) continue;
      session.xpReward = { matchId, gained: total - session.experience };
      session.experience = total;
      changed = true;
    }
    if (changed) this.notify();
  }

  /** Atualiza os equipamentos de um jogador presente na sala (reflete na hora no Lobby). */
  updatePlayerEquipment(playerId: string, equipped: EquippedLoadout): void {
    const session = this.sessions.get(playerId);
    if (!session) return;
    session.equipped = { ...equipped };
    this.notify();
  }

  handleDisconnect(socketId: string): void {
    const playerId = this.socketToPlayer.get(socketId);
    if (!playerId) return;
    this.socketToPlayer.delete(socketId);

    const session = this.sessions.get(playerId);
    if (!session || session.socketId !== socketId) return;

    session.connected = false;
    session.socketId = null;
    // Na LOBBY a vaga fica reservada por um tempo. Em PLAYING o jogador segue na partida.
    if (this.phase === "LOBBY") this.startGrace(session);
    this.notify();
  }

  leave(socketId: string): Outcome {
    const found = this.sessionFor(socketId);
    if (!found.ok) return found;
    this.removeSession(found.session);
    this.notify();
    return { ok: true };
  }

  // -------------------------------------------------------------------------
  // Ações de jogador
  // -------------------------------------------------------------------------

  setReady(socketId: string, ready: unknown): Outcome {
    const found = this.sessionFor(socketId);
    if (!found.ok) return found;
    const lobbyError = this.requireLobby();
    if (lobbyError) return fail(lobbyError);
    if (typeof ready !== "boolean") return fail("Valor de pronto inválido.");

    found.session.isReady = ready;
    this.notify();
    return { ok: true };
  }

  selectTeam(socketId: string, team: unknown): Outcome {
    const found = this.sessionFor(socketId);
    if (!found.ok) return found;
    const lobbyError = this.requireLobby();
    if (lobbyError) return fail(lobbyError);
    if (this.config.mode !== "2v2") return fail("Modo Todos contra Todos não usa times.");
    if (!isTeam(team)) return fail("Time inválido.");
    if (found.session.team === team) return { ok: true };
    if (this.teamCount(team) >= this.teamCapacity()) return fail(`O ${TEAM_LABEL[team]} está cheio.`);

    found.session.team = team;
    this.notify();
    return { ok: true };
  }

  // -------------------------------------------------------------------------
  // Admin
  // -------------------------------------------------------------------------

  /**
   * Torna o jogador admin se a senha conferir. Modelo de admin único:
   * um login bem-sucedido remove o admin anterior, mesmo que ele esteja online.
   */
  authenticateAdmin(socketId: string, password: unknown, clientKey: string): Outcome {
    const found = this.sessionFor(socketId);
    if (!found.ok) return found;
    if (typeof password !== "string") return fail("Senha inválida.");

    const result = this.adminAuth.verify(password, clientKey);
    if (!result.ok) return fail(result.error);

    for (const s of this.sessions.values()) s.isAdmin = false;
    found.session.isAdmin = true;
    this.notify();
    return { ok: true };
  }

  updateConfig(socketId: string, patch: unknown): Outcome {
    const found = this.adminFor(socketId);
    if (!found.ok) return found;
    const lobbyError = this.requireLobby();
    if (lobbyError) return fail(lobbyError);

    const check = validateConfigPatch(patch);
    if (!check.ok) return fail(check.error);

    const next: MatchConfig = { ...this.config, ...check.value };
    if (next.mode === "ffa") next.friendlyFire = false;
    this.config = next;

    for (const s of this.sessions.values()) {
      if (next.mode === "ffa") s.team = null;
      else if (s.team === null) s.team = this.pickTeam();
    }
    this.notify();
    return { ok: true };
  }

  movePlayerTeam(socketId: string, targetPlayerId: unknown, team: unknown): Outcome {
    const found = this.adminFor(socketId);
    if (!found.ok) return found;
    const lobbyError = this.requireLobby();
    if (lobbyError) return fail(lobbyError);
    if (this.config.mode !== "2v2") return fail("Modo Todos contra Todos não usa times.");
    if (!isTeam(team)) return fail("Time inválido.");

    const target = typeof targetPlayerId === "string" ? this.sessions.get(targetPlayerId) : undefined;
    if (!target) return fail("Jogador não encontrado.");
    if (target.team === team) return { ok: true };
    if (this.teamCount(team, target.playerId) >= this.teamCapacity()) {
      return fail(`O ${TEAM_LABEL[team]} está cheio.`);
    }

    target.team = team;
    this.notify();
    return { ok: true };
  }

  kickPlayer(socketId: string, targetPlayerId: unknown): Outcome<{ targetSocketId: string | null }> {
    const found = this.adminFor(socketId);
    if (!found.ok) return found;
    if (typeof targetPlayerId !== "string") return fail("Jogador não encontrado.");
    if (targetPlayerId === found.session.playerId) return fail("O administrador não pode expulsar a si mesmo.");

    const target = this.sessions.get(targetPlayerId);
    if (!target) return fail("Jogador não encontrado.");

    const targetSocketId = target.socketId;
    this.removeSession(target);
    this.notify();
    return { ok: true, targetSocketId };
  }

  startMatch(socketId: string): Outcome {
    const found = this.adminFor(socketId);
    if (!found.ok) return found;
    if (this.phase !== "LOBBY") return fail("A partida já está em andamento.");

    const online = [...this.sessions.values()].filter((s) => s.connected);
    const notReady = online.filter((s) => !s.isReady);
    if (notReady.length > 0 && online.length >= 2) {
      return fail(`Aguardando ficar pronto: ${notReady.map((s) => s.nickname).join(", ")}.`);
    }

    const valid = this.validateTeamsAndCount(online);
    if (!valid.ok) return valid;

    this.phase = "PLAYING";
    this.notify();
    return { ok: true };
  }

  /**
   * Revanche rápida: FINISHED -> PLAYING com os mesmos jogadores e configuração.
   * Não pede "pronto" de novo (o fim da partida zera o pronto), mas mantém as regras de quantidade e times.
   */
  rematch(socketId: string): Outcome {
    const found = this.adminFor(socketId);
    if (!found.ok) return found;
    if (this.phase !== "FINISHED") return fail("A revanche só está disponível depois do fim da partida.");

    const online = [...this.sessions.values()].filter((s) => s.connected);
    const valid = this.validateTeamsAndCount(online);
    if (!valid.ok) return valid;

    this.phase = "PLAYING";
    this.notify();
    return { ok: true };
  }

  /** Regras mínimas para começar: 2 conectados e, no 2v2, pelo menos 1 de cada time conectado. */
  private validateTeamsAndCount(online: readonly Session[]): Outcome {
    if (online.length < 2) return fail("São necessários pelo menos 2 jogadores conectados.");

    if (this.config.mode === "2v2") {
      for (const team of ["RED", "BLUE"] as const) {
        if (!online.some((s) => s.team === team)) {
          return fail(`No 2v2, ${TEAM_LABEL[team]} precisa de pelo menos 1 jogador conectado.`);
        }
      }
    }
    return { ok: true };
  }

  /** Jogador do socket, desde que a partida esteja em andamento (ações de turno). */
  requirePlayer(socketId: string): Outcome<{ playerId: string }> {
    const found = this.sessionFor(socketId);
    if (!found.ok) return found;
    if (this.phase !== "PLAYING") return fail("A partida não está em andamento.");
    return { ok: true, playerId: found.session.playerId };
  }

  /** Fim de partida: PLAYING -> FINISHED. Chamado pela partida quando há vencedor. */
  finishMatch(): Outcome {
    if (this.phase !== "PLAYING") return fail("A partida não está em andamento.");
    this.phase = "FINISHED";
    for (const s of this.sessions.values()) s.isReady = false;
    this.notify();
    return { ok: true };
  }

  /** Guarda para ações de admin durante a partida (ex.: cratera de teste). */
  requireAdminPlaying(socketId: string): Outcome {
    const found = this.adminFor(socketId);
    if (!found.ok) return found;
    if (this.phase !== "PLAYING") return fail("Esta ação só é permitida durante a partida.");
    return { ok: true };
  }

  returnToLobby(socketId: string): Outcome {
    const found = this.adminFor(socketId);
    if (!found.ok) return found;
    if (this.phase === "LOBBY") return { ok: true };

    this.phase = "LOBBY";
    for (const s of this.sessions.values()) {
      s.isReady = false;
      // Quem caiu durante a partida agora precisa da janela de reconexão do lobby.
      if (!s.connected && s.graceHandle === null) this.startGrace(s);
    }
    this.notify();
    return { ok: true };
  }

  // -------------------------------------------------------------------------
  // Helpers internos
  // -------------------------------------------------------------------------

  private sessionFor(socketId: string): Found {
    const playerId = this.socketToPlayer.get(socketId);
    const session = playerId ? this.sessions.get(playerId) : undefined;
    return session ? { ok: true, session } : { ok: false, error: "Você não está na sala." };
  }

  private adminFor(socketId: string): Found {
    const found = this.sessionFor(socketId);
    if (!found.ok) return found;
    if (!found.session.isAdmin) return { ok: false, error: "Acesso restrito ao administrador." };
    return found;
  }

  private requireLobby(): string | null {
    return this.phase === "LOBBY" ? null : "Esta ação só é permitida no lobby.";
  }

  private nicknameTaken(nickname: string): boolean {
    const wanted = nickname.toLowerCase();
    for (const s of this.sessions.values()) {
      if (s.nickname.toLowerCase() === wanted) return true;
    }
    return false;
  }

  private teamCapacity(): number {
    return Math.ceil(this.maxPlayers / 2);
  }

  private teamCount(team: TeamColor, excludePlayerId?: string): number {
    let count = 0;
    for (const s of this.sessions.values()) {
      if (s.team === team && s.playerId !== excludePlayerId) count++;
    }
    return count;
  }

  /** Time com menos jogadores que ainda tenha vaga; empate vai para o vermelho. */
  private pickTeam(): TeamColor {
    const red = this.teamCount("RED");
    const blue = this.teamCount("BLUE");
    const order: TeamColor[] = red <= blue ? ["RED", "BLUE"] : ["BLUE", "RED"];
    const capacity = this.teamCapacity();
    return order.find((team) => this.teamCount(team) < capacity) ?? order[0];
  }

  private startGrace(session: Session): void {
    this.clearGrace(session);
    session.graceHandle = this.scheduler.setTimeout(() => {
      session.graceHandle = null;
      if (session.connected || this.phase !== "LOBBY" || !this.sessions.has(session.playerId)) return;
      this.removeSession(session);
      this.notify();
    }, this.graceMs);
  }

  private clearGrace(session: Session): void {
    if (session.graceHandle !== null) {
      this.scheduler.clearTimeout(session.graceHandle);
      session.graceHandle = null;
    }
  }

  private removeSession(session: Session): void {
    this.clearGrace(session);
    this.sessions.delete(session.playerId);
    if (session.socketId) this.socketToPlayer.delete(session.socketId);
    session.socketId = null;
  }
}
