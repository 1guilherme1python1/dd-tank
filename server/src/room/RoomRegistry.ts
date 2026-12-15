import { randomUUID } from "node:crypto";
import type { GameMode, RoomSummary } from "@ddtank/shared";
import { MatchManager } from "../match/MatchManager.js";
import { RoomManager, type AccountIdentity, type Outcome, type Scheduler } from "./RoomManager.js";

/** Limite do nome de uma sala escolhido pelo criador. */
export const ROOM_NAME_MAX = 24;

/** Uma sala do Hub: sala de lobby, partida e identidade no Hub. */
export interface RoomInstance {
  id: string;
  number: number;
  name: string;
  room: RoomManager;
  match: MatchManager;
}

export interface RoomRegistryOptions {
  maxPlayers: number;
  reconnectGraceMs?: number;
  scheduler?: Scheduler;
  /** Cria o MatchManager de cada sala (injetável para testes). */
  createMatch?: () => MatchManager;
}

/**
 * Todas as salas abertas. Cada uma tem seu RoomManager e seu MatchManager, e nada é compartilhado entre elas.
 * Garante que um jogador esteja em no máximo uma sala, troca de sala automaticamente e destrói as salas vazias.
 */
export class RoomRegistry {
  private readonly rooms = new Map<string, RoomInstance>();
  /** playerId -> roomId: uma conta só ocupa uma sala por vez. */
  private readonly playerRoom = new Map<string, string>();
  /** socketId -> roomId: roteia cada evento do socket para a sala certa. */
  private readonly socketRoom = new Map<string, string>();
  private readonly roomsChangedListeners = new Set<() => void>();

  constructor(private readonly options: RoomRegistryOptions) {}

  // -------------------------------------------------------------------------
  // Consultas e notificações
  // -------------------------------------------------------------------------

  get(roomId: string): RoomInstance | undefined {
    return this.rooms.get(roomId);
  }

  list(): RoomInstance[] {
    return [...this.rooms.values()];
  }

  summaries(): RoomSummary[] {
    return this.list().map((r) => r.room.summary());
  }

  roomOfPlayer(playerId: string): RoomInstance | undefined {
    const roomId = this.playerRoom.get(playerId);
    return roomId ? this.rooms.get(roomId) : undefined;
  }

  roomOfSocket(socketId: string): RoomInstance | undefined {
    const roomId = this.socketRoom.get(socketId);
    return roomId ? this.rooms.get(roomId) : undefined;
  }

  /** Disparado quando uma sala é criada, alterada ou destruída (para atualizar o Hub). */
  onRoomsChanged(listener: () => void): () => void {
    this.roomsChangedListeners.add(listener);
    return () => {
      this.roomsChangedListeners.delete(listener);
    };
  }

  private notifyRoomsChanged(): void {
    for (const listener of this.roomsChangedListeners) listener();
  }

  // -------------------------------------------------------------------------
  // Criação e destruição
  // -------------------------------------------------------------------------

  /** Cria uma sala vazia. Quem cria entra depois, com `join`, e vira o dono. */
  create(input: { name?: string; mode?: GameMode } = {}): Outcome<{ instance: RoomInstance }> {
    const name = (input.name ?? "").trim();
    if (name.length > ROOM_NAME_MAX) return fail(`O nome da sala pode ter até ${ROOM_NAME_MAX} caracteres.`);

    const number = this.nextNumber();
    const id = randomUUID();
    const room = new RoomManager({
      roomId: id,
      roomNumber: number,
      roomName: name || `Sala #${number}`,
      mode: input.mode,
      maxPlayers: this.options.maxPlayers,
      reconnectGraceMs: this.options.reconnectGraceMs,
      scheduler: this.options.scheduler,
    });
    const instance: RoomInstance = {
      id,
      number,
      name: name || `Sala #${number}`,
      room,
      match: this.options.createMatch ? this.options.createMatch() : new MatchManager(),
    };
    this.rooms.set(id, instance);

    // Limpeza da sala roda antes dos ouvintes de rede, que são ligados depois por quem usa o registro.
    room.onChange(() => this.afterRoomChange(instance));
    this.notifyRoomsChanged();
    return { ok: true, instance };
  }

  /** Destrói uma sala: cancela timers da partida e da reconexão, e a tira do registro. */
  destroy(roomId: string): void {
    const instance = this.rooms.get(roomId);
    if (!instance) return;
    instance.match.reset();
    instance.room.dispose();
    this.rooms.delete(roomId);
    for (const [playerId, id] of this.playerRoom) {
      if (id === roomId) this.playerRoom.delete(playerId);
    }
    for (const [socketId, id] of this.socketRoom) {
      if (id === roomId) this.socketRoom.delete(socketId);
    }
    this.notifyRoomsChanged();
  }

  /** Destrói todas as salas (desligamento do servidor). */
  closeAll(): void {
    for (const roomId of [...this.rooms.keys()]) this.destroy(roomId);
  }

  // -------------------------------------------------------------------------
  // Entrada, saída e desconexão
  // -------------------------------------------------------------------------

  /**
   * Entra em uma sala. Se a conta já estava em outra sala, sai dela antes (em qualquer fase).
   * Se a entrada na nova sala falhar, a conta continua onde estava.
   */
  join(socketId: string, identity: AccountIdentity, roomId: string): Outcome<{ playerId: string; roomId: string }> {
    const target = this.rooms.get(roomId);
    if (!target) return fail("Esta sala não existe mais.");

    const result = target.room.join(socketId, identity);
    if (!result.ok) return result;

    const previousRoomId = this.playerRoom.get(identity.playerId);
    if (previousRoomId && previousRoomId !== roomId) {
      this.rooms.get(previousRoomId)?.room.leaveByPlayerId(identity.playerId);
    }
    this.socketRoom.set(socketId, roomId);
    this.playerRoom.set(identity.playerId, roomId);
    this.notifyRoomsChanged();
    return { ok: true, playerId: result.playerId, roomId };
  }

  /** Saída voluntária do socket da sala em que está. */
  leave(socketId: string): Outcome {
    const instance = this.roomOfSocket(socketId);
    if (!instance) return fail("Você não está em uma sala.");
    const result = instance.room.leave(socketId);
    this.socketRoom.delete(socketId);
    return result;
  }

  /** Tira o vínculo socket -> sala (ex.: jogador expulso pelo dono). */
  forgetSocket(socketId: string): void {
    this.socketRoom.delete(socketId);
  }

  /** Socket caiu: a sala trata a reconexão (lobby) ou mantém o jogador na partida. */
  disconnect(socketId: string): void {
    const instance = this.roomOfSocket(socketId);
    this.socketRoom.delete(socketId);
    instance?.room.handleDisconnect(socketId);
  }

  // -------------------------------------------------------------------------
  // Helpers internos
  // -------------------------------------------------------------------------

  /** Depois de qualquer mudança: tira da lista quem saiu, destrói sala morta e atualiza o Hub. */
  private afterRoomChange(instance: RoomInstance): void {
    if (!this.rooms.has(instance.id)) return;
    const state = instance.room.getState();
    const present = new Set(state.players.map((p) => p.id));
    for (const [playerId, roomId] of this.playerRoom) {
      if (roomId === instance.id && !present.has(playerId)) this.playerRoom.delete(playerId);
    }
    if (instance.room.isDead()) {
      this.destroy(instance.id);
      return;
    }
    this.notifyRoomsChanged();
  }

  /** Menor número livre a partir de 1: #1, #2, ... e reaproveita os números de salas destruídas. */
  private nextNumber(): number {
    const used = new Set([...this.rooms.values()].map((r) => r.number));
    let n = 1;
    while (used.has(n)) n++;
    return n;
  }
}

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}
