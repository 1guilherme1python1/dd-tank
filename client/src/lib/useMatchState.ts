import { useEffect, useMemo, useRef, useState } from "react";
import {
  SOCKET_EVENTS,
  type AckResponse,
  type Facing,
  type FireShotPayload,
  type MatchCraterPayload,
  type MatchEndedPayload,
  type MatchPlayerUpdatedPayload,
  type MatchShotFiredPayload,
  type MatchState,
  type MatchTurnChangedPayload,
  type RoomState,
} from "@ddtank/shared";
import { socket } from "./socket";
import { carveTerrainLayer, createTerrainLayer, type TerrainLayer } from "./terrainLayer";
import { ShotDirector } from "./shotDirector";

export interface MatchSnapshot {
  state: MatchState;
  layer: TerrainLayer;
  /** serverTime - Date.now() no último envio do servidor. Relógio do servidor = Date.now() + clockOffset. */
  clockOffset: number;
}

/** Ações do jogador. Retornam a mensagem de erro do servidor, ou null se aceitas. */
export interface MatchActions {
  debugCrater(x: number, y: number): Promise<string | null>;
  move(direction: Facing): Promise<string | null>;
  aim(angle: number): Promise<string | null>;
  passTurn(): Promise<string | null>;
  fire(payload: FireShotPayload): Promise<string | null>;
  /** Verdadeiro enquanto W/S estão pressionados: impede a mira de ser sobrescrita pelo servidor. */
  setAimHold(held: boolean): void;
}

const toError = (res: AckResponse): string | null => (res.ok ? null : (res.error ?? "Ação não permitida."));

/** Envia um evento com ack. */
function send(emit: (ack: (res: AckResponse) => void) => void): Promise<string | null> {
  return new Promise((resolve) => emit((res) => resolve(toError(res))));
}

/**
 * Estado da partida no cliente. Fica no App (sempre montado) para não perder
 * o match:state que chega logo após o room:state de início de partida.
 */
export function useMatchState() {
  const [snapshot, setSnapshot] = useState<MatchSnapshot | null>(null);
  const aimHoldRef = useRef(false);

  // Aplica o impacto de um tiro: cratera no terreno e jogadores como ficaram após o dano.
  const [effects] = useState(
    () =>
      new ShotDirector((payload: MatchShotFiredPayload) => {
        setSnapshot((prev) => {
          if (!prev) return prev;
          if (payload.crater) carveTerrainLayer(prev.layer, payload.crater);
          return {
            ...prev,
            state: {
              ...prev.state,
              craters: payload.crater ? [...prev.state.craters, payload.crater] : prev.state.craters,
              players: payload.playersAfter,
            },
          };
        });
      }),
  );

  useEffect(() => {
    const onMatch = (state: MatchState) => {
      effects.flush();
      setSnapshot({
        state,
        layer: createTerrainLayer(state.mapId, state.craters),
        clockOffset: state.serverTime - Date.now(),
      });
    };

    const onCrater = ({ crater, players }: MatchCraterPayload) => {
      setSnapshot((prev) => {
        if (!prev) return prev;
        carveTerrainLayer(prev.layer, crater);
        return {
          ...prev,
          state: { ...prev.state, craters: [...prev.state.craters, crater], players },
        };
      });
    };

    const onShot = (payload: MatchShotFiredPayload) => {
      effects.start(payload, performance.now());
      // Durante o voo ninguém mira nem atira: a arena trata como RESOLVING até o próximo turno.
      setSnapshot((prev) =>
        prev && prev.state.turnPhase === "AIMING"
          ? { ...prev, state: { ...prev.state, turnPhase: "RESOLVING" } }
          : prev,
      );
    };

    const onPlayer = ({ player }: MatchPlayerUpdatedPayload) => {
      setSnapshot((prev) => {
        if (!prev) return prev;
        // Enquanto o jogador segura W/S, a mira local vale mais que o eco do servidor.
        const keepAim = aimHoldRef.current && player.playerId === prev.state.activePlayerId;
        return {
          ...prev,
          state: {
            ...prev.state,
            players: prev.state.players.map((p) =>
              p.playerId === player.playerId ? (keepAim ? { ...player, aimAngle: p.aimAngle } : player) : p,
            ),
          },
        };
      });
    };

    const onTurn = (turn: MatchTurnChangedPayload) => {
      effects.flush();
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              clockOffset: turn.serverTime - Date.now(),
              state: {
                ...prev.state,
                turnNumber: turn.turnNumber,
                activePlayerId: turn.activePlayerId,
                turnPhase: turn.turnPhase,
                turnEndsAt: turn.turnEndsAt,
                serverTime: turn.serverTime,
                wind: turn.wind,
                players: turn.players,
              },
            }
          : prev,
      );
    };

    const onEnded = ({ winner, players }: MatchEndedPayload) => {
      effects.flush();
      setSnapshot((prev) =>
        prev ? { ...prev, state: { ...prev.state, turnPhase: "ENDED", winner, players } } : prev,
      );
    };

    const onRoom = (room: RoomState) => {
      // Só o lobby descarta a arena. FINISHED mantém o resultado na tela.
      if (room.phase === "LOBBY") {
        effects.cancel();
        setSnapshot(null);
      }
    };

    socket.on(SOCKET_EVENTS.MATCH_STATE, onMatch);
    socket.on(SOCKET_EVENTS.MATCH_CRATER, onCrater);
    socket.on(SOCKET_EVENTS.MATCH_SHOT_FIRED, onShot);
    socket.on(SOCKET_EVENTS.MATCH_PLAYER_UPDATED, onPlayer);
    socket.on(SOCKET_EVENTS.MATCH_TURN_CHANGED, onTurn);
    socket.on(SOCKET_EVENTS.MATCH_ENDED, onEnded);
    socket.on(SOCKET_EVENTS.ROOM_STATE, onRoom);
    return () => {
      socket.off(SOCKET_EVENTS.MATCH_STATE, onMatch);
      socket.off(SOCKET_EVENTS.MATCH_CRATER, onCrater);
      socket.off(SOCKET_EVENTS.MATCH_SHOT_FIRED, onShot);
      socket.off(SOCKET_EVENTS.MATCH_PLAYER_UPDATED, onPlayer);
      socket.off(SOCKET_EVENTS.MATCH_TURN_CHANGED, onTurn);
      socket.off(SOCKET_EVENTS.MATCH_ENDED, onEnded);
      socket.off(SOCKET_EVENTS.ROOM_STATE, onRoom);
    };
  }, [effects]);

  const actions = useMemo<MatchActions>(
    () => ({
      debugCrater: (x, y) => send((ack) => socket.emit(SOCKET_EVENTS.MATCH_DEBUG_CRATER, { x, y }, ack)),
      move: (direction) => send((ack) => socket.emit(SOCKET_EVENTS.MATCH_MOVE, { direction }, ack)),
      aim: (angle) => send((ack) => socket.emit(SOCKET_EVENTS.MATCH_AIM, { angle }, ack)),
      passTurn: () => send((ack) => socket.emit(SOCKET_EVENTS.MATCH_PASS_TURN, ack)),
      fire: (payload) => send((ack) => socket.emit(SOCKET_EVENTS.MATCH_FIRE, payload, ack)),
      setAimHold: (held) => {
        aimHoldRef.current = held;
      },
    }),
    [],
  );

  return { snapshot, actions, effects };
}
