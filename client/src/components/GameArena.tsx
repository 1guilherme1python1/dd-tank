import { useEffect, useState } from "react";
import {
  AVAILABLE_MAPS,
  MAX_AIM_ANGLE,
  MAX_MOVE_ENERGY,
  MIN_AIM_ANGLE,
  type MatchWinner,
  type Player,
  type RoomState,
  type TeamColor,
} from "@ddtank/shared";
import { useTurnControls } from "../lib/useTurnControls";
import { usePowerCharge } from "../lib/usePowerCharge";
import type { MatchActions, MatchSnapshot } from "../lib/useMatchState";
import type { ShotDirector } from "../lib/shotDirector";
import { Button, Card } from "./ui";
import PowerBar from "./PowerBar";
import TerrainCanvas from "./TerrainCanvas";

const TEAM_NAME: Record<TeamColor, string> = { RED: "Time Vermelho", BLUE: "Time Azul" };

function winnerText(winner: MatchWinner): string {
  if (winner.type === "TEAM") return `${TEAM_NAME[winner.team]} venceu!`;
  if (winner.type === "PLAYER") return `${winner.nickname} venceu!`;
  return "Empate!";
}

interface Props {
  room: RoomState;
  me: Player;
  snapshot: MatchSnapshot;
  actions: MatchActions;
  effects: ShotDirector;
  onReturnToLobby(): void;
  onLeave(): void;
}

/** Arena da partida: HUD de turno, canvas do mapa, controles do turno e admin. */
export default function GameArena({ room, me, snapshot, actions, effects, onReturnToLobby, onLeave }: Props) {
  const { state, layer, clockOffset } = snapshot;
  const [error, setError] = useState<string | null>(null);
  const [lastPower, setLastPower] = useState<number | null>(null);
  // Relógio da tela para o cronômetro. Atualiza a cada 250 ms.
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  const map = AVAILABLE_MAPS.find((m) => m.id === state.mapId);
  const myPlayer = state.players.find((p) => p.playerId === me.id) ?? null;
  const active = state.players.find((p) => p.playerId === state.activePlayerId) ?? null;
  const aiming = state.turnPhase === "AIMING" && !state.winner;
  const myTurn = aiming && active?.playerId === me.id;
  const controlsEnabled = myTurn && !!myPlayer?.alive;

  const remainingSec = Math.max(0, Math.ceil((state.turnEndsAt - (now + clockOffset)) / 1000));
  const urgent = aiming && remainingSec <= 5;
  const aliveCount = state.players.filter((p) => p.alive).length;
  const modeLabel = room.config.mode === "ffa" ? "FFA (Todos contra Todos)" : "2v2";

  const controls = useTurnControls({
    enabled: controlsEnabled,
    aimAngle: myPlayer?.aimAngle ?? 45,
    move: actions.move,
    aim: actions.aim,
    pass: actions.passTurn,
    onAimHold: actions.setAimHold,
    onError: setError,
  });

  const charge = usePowerCharge({
    enabled: controlsEnabled,
    getAimAngle: controls.getAimAngle,
    fire: actions.fire,
    onFired: setLastPower,
    onError: setError,
  });

  const run = async (action: Promise<string | null>) => {
    const message = await action;
    setError(message);
  };

  const adjustAim = (delta: number) => {
    if (!myPlayer) return;
    const next = Math.min(MAX_AIM_ANGLE, Math.max(MIN_AIM_ANGLE, myPlayer.aimAngle + delta));
    void run(actions.aim(next));
  };

  const windText = !room.config.windEnabled
    ? "Sem vento"
    : state.wind === 0
      ? "Vento calmo"
      : `${state.wind > 0 ? "→" : "←"} ${Math.abs(state.wind)}`;

  const phaseText = aiming
    ? myTurn
      ? "Seu turno!"
      : `Turno de ${active?.nickname ?? "—"}`
    : state.turnPhase === "RESOLVING"
      ? "Disparo em andamento..."
      : "Partida encerrada";

  return (
    <div className="flex flex-col gap-4">
      <Card title={`Arena · ${map?.name ?? state.mapId}`} right={<span className="text-xs text-slate-400">{modeLabel}</span>}>
        <div className="flex flex-wrap items-center justify-between gap-4 text-sm">
          <div className="flex flex-col gap-1">
            <p className={`text-lg font-bold ${myTurn ? "text-emerald-300" : "text-slate-100"}`}>{phaseText}</p>
            <p className="text-xs text-slate-400">
              Turno {state.turnNumber} · Vivos {aliveCount}/{state.players.length}
            </p>
          </div>
          <div className="flex items-center gap-6">
            <div className="text-right">
              <p className="text-xs uppercase tracking-wider text-slate-500">Vento</p>
              <p className="font-mono text-slate-200">{windText}</p>
            </div>
            <div className="text-right">
              <p className="text-xs uppercase tracking-wider text-slate-500">Tempo</p>
              <p className={`font-mono text-2xl font-bold ${urgent ? "animate-pulse text-rose-400" : "text-slate-100"}`}>
                {aiming ? `${remainingSec}s` : "—"}
              </p>
            </div>
          </div>
        </div>
        <ul className="mt-4 flex flex-wrap gap-2">
          {state.players.map((p) => (
            <li
              key={p.playerId}
              className={`flex items-center gap-2 rounded-lg border border-slate-800 px-2.5 py-1 text-xs ${
                p.alive ? "bg-slate-800/60 text-slate-200" : "bg-slate-900 text-slate-500 line-through"
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />
              <span className={p.playerId === me.id ? "font-bold text-yellow-300" : ""}>{p.nickname}</span>
              <span className="font-mono text-slate-400">
                {p.hp}/{p.maxHp}
              </span>
              {!p.connected && <span className="text-amber-300">(reconectando)</span>}
            </li>
          ))}
        </ul>
      </Card>

      <div className="relative flex justify-center">
        <TerrainCanvas
          state={state}
          layer={layer}
          localPlayerId={me.id}
          clockOffset={clockOffset}
          effects={effects}
        />

        {state.winner && (
          <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-slate-950/70 p-6">
            <div className="flex max-w-md flex-col items-center gap-4 rounded-2xl border border-amber-400/40 bg-slate-900 p-8 text-center shadow-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.3em] text-amber-300">Fim de partida</p>
              <p className="text-3xl font-extrabold text-slate-50">{winnerText(state.winner)}</p>
              {me.isAdmin ? (
                <Button onClick={onReturnToLobby}>Voltar ao Lobby</Button>
              ) : (
                <p className="text-sm text-slate-400">Aguardando o administrador voltar ao lobby...</p>
              )}
            </div>
          </div>
        )}
      </div>

      {controlsEnabled && (
        <Card title="Seu turno">
          <div className="flex flex-wrap items-center gap-6">
            <div className="flex items-center gap-2">
              <span className="text-xs uppercase tracking-wider text-slate-500">Ângulo</span>
              <Button variant="ghost" onClick={() => adjustAim(-1)} aria-label="Diminuir ângulo">
                −
              </Button>
              <span className="w-14 text-center font-mono text-lg text-slate-100">{myPlayer?.aimAngle}°</span>
              <Button variant="ghost" onClick={() => adjustAim(1)} aria-label="Aumentar ângulo">
                +
              </Button>
            </div>
            <div className="flex min-w-[220px] flex-1 flex-col gap-1">
              <span className="text-xs uppercase tracking-wider text-slate-500">
                Energia de movimento {myPlayer?.moveEnergy}/{MAX_MOVE_ENERGY}
              </span>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-emerald-500 transition-all"
                  style={{ width: `${((myPlayer?.moveEnergy ?? 0) / MAX_MOVE_ENERGY) * 100}%` }}
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" onClick={() => void run(actions.move("left"))}>
                ← Mover
              </Button>
              <Button variant="ghost" onClick={() => void run(actions.move("right"))}>
                Mover →
              </Button>
              <Button onClick={() => void run(actions.passTurn())}>Passar Turno (P)</Button>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-end gap-4">
            <div className="min-w-[220px] flex-1">
              <PowerBar startedAt={charge.startedAt} lastPower={lastPower} />
            </div>
            <Button
              variant={charge.startedAt !== null ? "success" : "primary"}
              onPointerDown={(event) => {
                if (event.button === 0) charge.start();
              }}
              onContextMenu={(event) => event.preventDefault()}
              className="select-none touch-none"
            >
              Segurar para Atirar
            </Button>
          </div>

          <p className="mt-3 text-xs text-slate-500">
            Teclas: A/D ou ←/→ movem · W/S ou ↑/↓ ajustam a mira · P passa o turno · segure Espaço para carregar a
            força e solte para atirar.
          </p>
        </Card>
      )}

      {!controlsEnabled && aiming && (
        <p className="text-center text-sm text-slate-400">
          Aguardando {active?.nickname ?? "o próximo jogador"} jogar...
        </p>
      )}

      {error && <p className="text-center text-sm text-rose-300">{error}</p>}

      {me.isAdmin && (
        <Card title="Controles do administrador">
          <Button variant="ghost" onClick={onReturnToLobby}>
            Voltar ao Lobby
          </Button>
        </Card>
      )}

      <div className="flex justify-end">
        <Button variant="danger" onClick={onLeave}>
          Sair da sala
        </Button>
      </div>
    </div>
  );
}
