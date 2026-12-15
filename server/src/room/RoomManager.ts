import {
  DEFAULT_AVATAR_ID,
  DEFAULT_MATCH_CONFIG,
  RECONNECT_GRACE_MS,
  START_LEVEL,
  type AvatarId,
  type MatchConfig,
  type Player,
  type RoomPhase,
  type RoomState,
  type RoomSummary,
  type TeamColor,
} from "@ddtank/shared";
import { validateConfigPatch, validateNickname } from "./validation.js";

/** Resultado de uma operação: sucesso com dados extras, ou erro legível. */
export type Outcome<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });

/** Conta autenticada que entra na sala (o servidor já validou o token da sessão). */
export interface AccountIdentity {
  /** Id da conta. Também é o id do jogador na sala e na partida. */
  playerId: string;
  nickname: string;
  /** Sprite da conta. Sem ele, entra com o avatar padrão. */
  avatarId?: AvatarId;
  /** Nível atual da conta. Sem ele, entra como nível inicial. */
  level?: number;
}

interface Session {
  playerId: string;
  nickname: string;
  avatarId: AvatarId;
  level: number;
  team: TeamColor | null;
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
  /** Identidade da sala no Hub. */
  roomId: string;
  roomNumber: number;
  roomName: string;
  /** Modo inicial da sala (escolhido na criação). */
  mode?: MatchConfig["mode"];
  maxPlayers: number;
  reconnectGraceMs?: number;
  scheduler?: Scheduler;
}

const isTeam = (value: unknown): value is TeamColor => value === "RED" || value === "BLUE";
const TEAM_LABEL: Record<TeamColor, string> = { RED: "Time Vermelho", BLUE: "Time Azul" };

/**
 * Uma sala do Hub. Concentra regras de lobby, sessão/reconexão, dono da sala e início de partida.
 * Não conhece Socket.IO: quem chama passa o socketId e recebe um resultado.
 *
 * Dono da sala: quem criou a sala. Se ele sai (ou cai e expira a reconexão), o próximo jogador
 * conectado, na ordem de entrada, assume. Não há senha: quem é dono edita a sala e inicia partidas.
 */
export class RoomManager {
  private phase: RoomPhase = "LOBBY";
  private config: MatchConfig;
  /** playerId -> sessão. Mapa preserva a ordem de entrada. */
  private readonly sessions = new Map<string, Session>();
  private readonly socketToPlayer = new Map<string, string>();
  private readonly listeners = new Set<() => void>();

  private readonly roomId: string;
  private readonly roomNumber: number;
  private readonly roomName: string;
  private readonly maxPlayers: number;
  private readonly graceMs: number;
  private readonly scheduler: Scheduler;

  constructor(options: RoomManagerOptions) {
    this.roomId = options.roomId;
    this.roomNumber = options.roomNumber;
    this.roomName = options.roomName;
    this.maxPlayers = options.maxPlayers;
    this.config = { ...DEFAULT_MATCH_CONFIG, mode: options.mode ?? DEFAULT_MATCH_CONFIG.mode };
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
      roomId: this.roomId,
      roomNumber: this.roomNumber,
      roomName: this.roomName,
      phase: this.phase,
      config: { ...this.config },
      maxPlayers: this.maxPlayers,
      players: [...this.sessions.values()].map((s) => this.toPlayer(s)),
    };
  }

  /** Resumo para a lista do Hub. */
  summary(): RoomSummary {
    const owner = this.hostSession() ?? this.sessions.values().next().value;
    return {
      id: this.roomId,
      number: this.roomNumber,
      name: this.roomName,
      phase: this.phase,
      mapId: this.config.mapId,
      mode: this.config.mode,
      playerCount: this.sessions.size,
      maxPlayers: this.maxPlayers,
      hostName: owner?.nickname ?? "",
    };
  }

  /**
   * Sala sem gente para continuar: ninguém na sala, ou partida/revanche sem nenhum jogador conectado.
   * No LOBBY, quem caiu ainda conta até a reconexão expirar.
   */
  isDead(): boolean {
    if (this.sessions.size === 0) return true;
    if (this.phase === "LOBBY") return false;
    return ![...this.sessions.values()].some((s) => s.connected);
  }

  /** Cancela timers de reconexão pendentes (ao destruir a sala). */
  dispose(): void {
    for (const s of this.sessions.values()) this.clearGrace(s);
    this.listeners.clear();
  }

  private toPlayer(s: Session): Player {
    return {
      id: s.playerId,
      nickname: s.nickname,
      avatarId: s.avatarId,
      team: s.team,
      isAdmin: this.hostSession() === s,
      isReady: s.isReady,
      connected: s.connected,
      level: s.level,
    };
  }

  /**
   * Atualiza o nível de quem já está na sala (depois que a partida grava o XP). Não notifica: quem chama
   * decide quando reenviar o estado da sala.
   */
  setPlayerLevel(playerId: string, level: number): void {
    const session = this.sessions.get(playerId);
    if (session) session.level = level;
  }

  // -------------------------------------------------------------------------
  // Entrada, reconexão e saída
  // -------------------------------------------------------------------------

  /**
   * Entrada de uma conta já autenticada (quem chama valida o token). O id da conta vira o id do jogador:
   * - a mesma conta entrando de novo (F5, outra aba) assume a vaga existente, com time e pronto;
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
    if (existing) return this.takeOver(socketId, existing, identity);

    const nickname = validateNickname(identity.nickname);
    if (!nickname.ok) return fail(nickname.error);
    if (this.phase !== "LOBBY") return fail("Partida em andamento. Aguarde o fim para entrar.");
    if (this.sessions.size >= this.maxPlayers) return fail("Sala cheia.");
    if (this.nicknameTaken(nickname.value)) return fail("Este apelido já está em uso na sala.");

    const session: Session = {
      playerId: identity.playerId,
      nickname: nickname.value,
      avatarId: identity.avatarId ?? DEFAULT_AVATAR_ID,
      level: identity.level ?? START_LEVEL,
      team: this.config.mode === "2v2" ? this.pickTeam() : null,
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
  private takeOver(socketId: string, session: Session, identity: AccountIdentity): Outcome<{ playerId: string }> {
    if (session.socketId) this.socketToPlayer.delete(session.socketId);
    this.clearGrace(session);
    // Reentrar com o perfil já trocado: avatar e nível novos valem na vaga existente.
    if (identity.avatarId) session.avatarId = identity.avatarId;
    if (identity.level !== undefined) session.level = identity.level;
    session.connected = true;
    session.socketId = socketId;
    this.socketToPlayer.set(socketId, session.playerId);
    this.notify();
    return { ok: true, playerId: session.playerId };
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

  /** Saída voluntária: o jogador deixa a sala (também durante a partida). */
  leave(socketId: string): Outcome {
    const found = this.sessionFor(socketId);
    if (!found.ok) return found;
    this.removeSession(found.session);
    this.notify();
    return { ok: true };
  }

  /** Sai da sala pelo id da conta, sem precisar do socket (usado ao trocar de sala). */
  leaveByPlayerId(playerId: string): boolean {
    const session = this.sessions.get(playerId);
    if (!session) return false;
    this.removeSession(session);
    this.notify();
    return true;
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
  // Dono da sala
  // -------------------------------------------------------------------------

  updateConfig(socketId: string, patch: unknown): Outcome {
    const found = this.ownerFor(socketId);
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
    const found = this.ownerFor(socketId);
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
    const found = this.ownerFor(socketId);
    if (!found.ok) return found;
    if (typeof targetPlayerId !== "string") return fail("Jogador não encontrado.");
    if (targetPlayerId === found.session.playerId) return fail("O dono não pode expulsar a si mesmo.");

    const target = this.sessions.get(targetPlayerId);
    if (!target) return fail("Jogador não encontrado.");

    const targetSocketId = target.socketId;
    this.removeSession(target);
    this.notify();
    return { ok: true, targetSocketId };
  }

  startMatch(socketId: string): Outcome {
    const found = this.ownerFor(socketId);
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
    const found = this.ownerFor(socketId);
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

  /** Quem é o jogador deste socket, em qualquer fase da sala (lobby ou partida). */
  memberOf(socketId: string): Outcome<{ playerId: string }> {
    const found = this.sessionFor(socketId);
    if (!found.ok) return found;
    return { ok: true, playerId: found.session.playerId };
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

  /** Guarda para ações de dono durante a partida (ex.: cratera de teste). */
  requireAdminPlaying(socketId: string): Outcome {
    const found = this.ownerFor(socketId);
    if (!found.ok) return found;
    if (this.phase !== "PLAYING") return fail("Esta ação só é permitida durante a partida.");
    return { ok: true };
  }

  returnToLobby(socketId: string): Outcome {
    const found = this.ownerFor(socketId);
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

  /** Dono da sala (e só ele) passa nas ações de dono. */
  private ownerFor(socketId: string): Found {
    const found = this.sessionFor(socketId);
    if (!found.ok) return found;
    if (this.hostSession() !== found.session) {
      return { ok: false, error: "Acesso restrito ao dono da sala." };
    }
    return found;
  }

  /**
   * Dono atual: o primeiro jogador conectado, na ordem de entrada. Se ele sai, a vaga passa sozinha
   * para o próximo. Não é estado guardado: sai da própria lista de sessões.
   */
  private hostSession(): Session | null {
    for (const s of this.sessions.values()) {
      if (s.connected) return s;
    }
    return null;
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
