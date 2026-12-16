import type { Server, Socket } from "socket.io";
import {
  EXPEDITIONS,
  MONSTERS,
  DEFAULT_MATCH_CONFIG,
  SOCKET_EVENTS as E,
  simulateShot,
  generateTerrainMask,
  carveCrater,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type Player,
  type RoomState,
  type MatchState,
  type ForgeState,
  type ExpeditionResult,
  type AckResponse,
} from "@ddtank/shared";
import type { SocketDeps } from "../room/registerRoomHandlers.js";
import { loadout } from "../db/forge.js";
import { MatchManager } from "./MatchManager.js";

type Connection = Socket<ClientToServerEvents, ServerToClientEvents>;
export function canEnter(stage: number, cleared = 0) {
  return Number.isInteger(stage) && stage >= 0 && stage < EXPEDITIONS.length && stage <= cleared;
}

// Executado sob o bloqueio da conta, inclusive quando duas abas terminam ao mesmo tempo.
export function clearExpedition(state: ForgeState, stage: number): ExpeditionResult {
  if (!canEnter(stage, state.pveCleared)) throw new Error("Fase bloqueada.");
  if ((state.pveCleared ?? 0) > stage) return "repeat";
  const quest = EXPEDITIONS[stage];
  state.pveCleared = stage + 1;
  state.gold += quest.gold;
  state.materials[quest.stone] = (state.materials[quest.stone] ?? 0) + 1;
  return "cleared";
}

export function expeditionRoom(hero: Player, stage: number) {
  const quest = EXPEDITIONS[stage];
  const enemies: Player[] = quest.enemies.map((enemy, index) => {
    const id = "rival-" + index;

    return {
      id,
      monster: enemy,
      nickname: MONSTERS[enemy].name,
      avatarId: "pirate",
      team: "BLUE",
      connected: true,
      isReady: true,
      isAdmin: false,
    };
  });
  const room: RoomState = {
    phase: "PLAYING",
    maxPlayers: enemies.length + 1,
    players: [hero, ...enemies],
    config: { ...DEFAULT_MATCH_CONFIG, mapId: quest.map, turnTimeSeconds: 30, windEnabled: quest.wind },
  };
  return room;
}

// Escolhe entre jogadas simuladas na mesma malha da partida. O erro diminui a cada fase.
export function rivalPlay(state: MatchState, mask: Uint8Array, stage: number, random = Math.random) {
  const rival = state.players.find((p) => p.playerId === state.activePlayerId)!;
  const hero = state.players[0];
  let best = { angle: rival.aimAngle, power: 50 },
    distance = Infinity;
  if (hero.invisibleTurns) return { angle: rival.aimAngle, power: 30 + random() * 55 };
  for (let angle = Math.ceil(rival.minAimAngle); angle <= rival.maxAimAngle; angle += 5) {
    for (let power = 10; power <= 100; power += 2) {
      const { impact } = simulateShot({ mask, shooter: rival, players: state.players, angle, power, wind: state.wind });
      if (impact.type === "OUT_OF_BOUNDS") continue;
      const d = Math.hypot(impact.x - hero.x, impact.y - hero.y);
      if (d < distance) {
        best = { angle, power };
        distance = d;
      }
    }
  }
  const error = [8, 6, 3.5][stage];
  return { ...best, power: Math.min(100, Math.max(1, best.power + (2 * random() - 1) * error)) };
}

export function registerExpeditions(io: Server<ClientToServerEvents, ServerToClientEvents>, deps: SocketDeps) {
  const space = io.of("/pve");
  const sessions = new Map<string, Connection>();
  space.use(async (socket, next) => {
    try {
      const { token, stage } = socket.handshake.auth;
      const user = typeof token === "string" ? await deps.accounts.authenticate(token) : null;
      if (!user) return next(new Error("Entre novamente para jogar."));
      const [forge, profile] = await Promise.all([deps.repo.getForge(user.id), deps.repo.profileStats(user.id)]);
      if (!canEnter(stage, forge.pveCleared)) return next(new Error("Conclua a fase anterior."));
      const hero: Player = {
        id: user.id,
        nickname: user.displayName,
        avatarId: user.avatarId,
        team: "RED",
        isReady: true,
        isAdmin: false,
        connected: true,
        experience: profile?.experience,
        equipped: loadout(forge, profile?.experience),
      };
      socket.data.hero = hero;
      next();
    } catch {
      next(new Error("Falha ao carregar a expedição."));
    }
  });
  space.on("connection", (socket) => {
    const hero: Player = socket.data.hero;
    const id = hero.id;
    const stage: number = socket.handshake.auth.stage;
    sessions.get(id)?.disconnect();
    sessions.set(id, socket);
    const room = expeditionRoom(hero, stage);
    const match = new MatchManager();
    const start = match.start(room);
    if (!start.ok) {
      sessions.delete(id);
      socket.disconnect();
      return;
    }
    const mask = generateTerrainMask(room.config.mapId);
    let carved = 0;
    let timer: ReturnType<typeof setTimeout>;
    function rivalTurn(state: MatchState) {
      const bot = state.activePlayerId;
      if (!bot || bot === id) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const live = match.getState();
        if (!live || live.turnNumber !== state.turnNumber || live.winner) return;
        const rival = live.players.find((p) => p.playerId === bot)!;
        const direction = live.players[0].x < rival.x ? "left" : "right";
        if (rival.facing !== direction) match.move(bot, direction);
        const now = match.getState()!;
        if (now.winner || now.activePlayerId !== bot) return;
        while (carved < now.craters.length) carveCrater(mask, now.craters[carved++]);
        const play = rivalPlay(now, mask, stage);
        if (EXPEDITIONS[stage].boss && rival.hp <= rival.maxHp / 2) match.toggleOrUseItem(bot, "power_20");
        match.aim(bot, play.angle);
        match.setCharging(bot, true);
        timer = setTimeout(() => {
          if (!match.fire(bot, play).ok) match.passTurn(bot);
        }, 750);
      }, 850);
    }
    match.onEvent((event) => {
      switch (event.type) {
        case "turnChanged": {
          const state = match.getState()!;
          socket.emit(E.MATCH_TURN_CHANGED, state);
          rivalTurn(state);
          break;
        }
        case "playerUpdated":
          socket.emit(E.MATCH_PLAYER_UPDATED, { player: event.player });
          break;
        case "playerHealed":
          socket.emit(E.MATCH_PLAYER_HEALED, event.payload);
          break;
        case "shotFired":
          socket.emit(E.MATCH_SHOT_FIRED, event.payload);
          break;
        case "ended": {
          const won = event.winner.type === "TEAM" && event.winner.team === "RED";
          socket.emit(E.MATCH_ENDED, event);
          if (!won) socket.emit(E.PVE_RESULT, "failed");
          else
            deps.repo
              .changeForge(id, (s) => clearExpedition(s, stage))
              .then((result) => socket.emit(E.PVE_RESULT, result))
              .catch(() => socket.emit(E.PVE_RESULT, "error"));
          break;
        }
      }
    });
    const reply = (ack: (r: AckResponse) => void, result: AckResponse) => {
      if (typeof ack === "function") ack(result);
    };
    socket.on(E.MATCH_MOVE, (data, ack) => reply(ack, match.move(id, data?.direction)));
    socket.on(E.MATCH_AIM, (data, ack) => reply(ack, match.aim(id, data?.angle)));
    socket.on(E.MATCH_FIRE, (data, ack) => reply(ack, match.fire(id, data)));
    socket.on(E.MATCH_PASS_TURN, (ack) => reply(ack, match.passTurn(id)));
    socket.on(E.MATCH_TOGGLE_ITEM, (data, ack) => reply(ack, match.toggleOrUseItem(id, data?.itemId)));
    socket.on(E.MATCH_ACTIVATE_POWER, (ack) => reply(ack, match.activatePower(id)));
    socket.on(E.MATCH_CHARGING, (value) => match.setCharging(id, value));
    socket.on("disconnect", () => {
      clearTimeout(timer);
      match.reset();
      if (sessions.get(id) === socket) sessions.delete(id);
    });
    socket.emit(E.ROOM_STATE, room);
    socket.emit(E.MATCH_STATE, match.getState()!);
  });
}
