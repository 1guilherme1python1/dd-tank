import { SCENERY } from "../lib/pixelAssets";
import { useCallback, useEffect, useState } from "react";
import { io } from "socket.io-client";
import {
  MONSTERS,
  pveDamage,
  type CharacterStats,
  EXPEDITIONS,
  MATERIAL_NAMES,
  SOCKET_EVENTS as E,
  type RoomState,
  type ExpeditionResult,
} from "@ddtank/shared";
import type { AppSocket } from "../lib/socket";
import { authApi } from "../lib/authApi";
import { useMatchState } from "../lib/useMatchState";
import { GameButton, GoldFrame, Plaque } from "./gameTheme";
import GameArena from "./GameArena";
import { ChestArt } from "./ChestReward";
import { MaterialIcon } from "./ForgeArt";
import MonsterFigure from "./MonsterFigure";

type Props = { token: string; onExit(): void };
function Landscape({ stage }: { stage: number }) {
  const quest = EXPEDITIONS[stage];
  return (
    <div
      className="relative flex h-44 items-end justify-center overflow-hidden rounded-t-xl bg-cover bg-center pb-2"
      style={{ backgroundImage: "linear-gradient(transparent 40%,#160b23ad),url(" + SCENERY[quest.map] + ")" }}
    >
      <span className="absolute bottom-2 h-4 w-2/3 rounded-[100%] bg-black/45 blur-sm" />
      {quest.enemies.map((enemy) => (
        <MonsterFigure key={enemy} id={enemy} />
      ))}
    </div>
  );
}

export default function Expedition({ token, onExit }: Props) {
  const [stats, setStats] = useState<CharacterStats>();
  const [cleared, setCleared] = useState<number>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState<{ stage: number; key: number }>();
  useEffect(() => {
    let live = true;
    authApi
      .backpack(token)
      .then((data) => {
        if (live) {
          setStats(data.stats);
          setCleared(data.forge.pveCleared ?? 0);
        }
      })
      .catch(() => {
        if (live) setError("Não foi possível consultar as fases.");
      });
    return () => {
      live = false;
    };
  }, [token]);
  function start(stage: number) {
    setAttempt((prev) => ({ stage, key: (prev?.key ?? 0) + 1 }));
  }
  const onClear = useCallback((stage: number) => setCleared((n) => Math.max(n ?? 0, stage + 1)), []);
  if (attempt)
    return (
      <SoloFight
        key={attempt.key}
        token={token}
        stage={attempt.stage}
        start={start}
        onExit={() => setAttempt(undefined)}
        onClear={onClear}
      />
    );
  return (
    <main className="fixed inset-0 grid place-items-center overflow-y-auto bg-[linear-gradient(#190c0aac,#12070bd9),url('/assets/plaza-bg.jpg')] bg-cover bg-center p-3 text-amber-50">
      <section className="w-full max-w-5xl">
        <GoldFrame>
          <div className="wood-panel p-4 sm:p-6">
            <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <Plaque className="text-xl">Expedição solo</Plaque>
              <span className="flex items-center gap-2 text-sm font-bold text-amber-200">
                {cleared ?? 0} / {EXPEDITIONS.length} fases
                {EXPEDITIONS.map((q, i) => (
                  <span
                    key={q.title}
                    className={"h-2.5 w-6 rounded-full " + (i < (cleared ?? 0) ? "bg-yellow-400" : "bg-black/50")}
                  />
                ))}
              </span>
              <GameButton tone="royal" onClick={onExit} small>
                Voltar à praça
              </GameButton>
            </header>
            {stats && (
              <p className="mb-3 text-center text-sm text-amber-100">
                <strong className="text-amber-300">
                  ATQ {stats.attack.toLocaleString("pt-BR")} · DEF {stats.defense.toLocaleString("pt-BR")}
                </strong>{" "}
                · Dano estimado por acerto direto, sem crítico, habilidades ou fúria.
              </p>
            )}
            <div className="grid gap-3 md:grid-cols-3">
              {EXPEDITIONS.map((q, i) => {
                const locked = cleared === undefined || i > cleared;
                const done = i < (cleared ?? 0);
                return (
                  <article
                    key={q.title}
                    className={
                      "relative flex flex-col rounded-2xl border-2 bg-[#23100b] shadow-lg " +
                      (locked ? "border-[#816041]" : "border-amber-400")
                    }
                  >
                    <Landscape stage={i} />
                    <span className="absolute left-2 top-2 z-10 rounded-lg bg-black/70 px-2 py-1 text-xs font-black uppercase tracking-wider text-yellow-100">
                      {done ? "✓ Concluída" : q.boss ? "Chefe" : "Fase 0" + (i + 1)}
                    </span>
                    <div className="flex grow flex-col gap-2 p-4">
                      <h2 className="font-display text-xl text-amber-300">{q.title}</h2>
                      <p className="text-xs font-black text-red-200">
                        {q.enemies.map((e) => MONSTERS[e].name + " · " + MONSTERS[e].hp + " HP").join("  /  ")}
                      </p>
                      <p className="grow text-sm text-amber-50/90">{q.objective}</p>
                      {stats && (
                        <table
                          className="w-full text-xs text-right tabular-nums"
                          aria-label={"Dano direto em " + q.title}
                        >
                          <thead className="text-amber-200">
                            <tr>
                              <th className="text-left">Monstro</th>
                              <th>Você causa</th>
                              <th>Você recebe</th>
                            </tr>
                          </thead>
                          <tbody>
                            {q.enemies.map((id) => {
                              const m = MONSTERS[id];
                              return (
                                <tr key={id} className="border-t border-amber-900/70">
                                  <th className="py-1 text-left">{m.name}</th>
                                  <td className="font-bold text-emerald-300">{pveDamage(stats.attack, m.defense)}</td>
                                  <td className="font-bold text-rose-300">{pveDamage(m.attack, stats.defense)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                      <div className="my-1 flex items-center justify-between rounded-lg border border-amber-700/50 bg-black/30 px-2 text-sm font-bold text-amber-300">
                        <span>{done ? "Recebido" : "◆ " + q.gold + " moedas"}</span>
                        <span
                          className="flex items-center gap-1 text-xs text-amber-100"
                          title={MATERIAL_NAMES[q.stone]}
                        >
                          <span className="block h-8 w-8">
                            <MaterialIcon id={q.stone} />
                          </span>
                          Pedra {["I", "II", "III"][i]}
                        </span>
                      </div>
                      <GameButton disabled={locked} tone={done ? "royal" : "gold"} onClick={() => start(i)}>
                        {cleared === undefined
                          ? "Carregando…"
                          : locked
                            ? "Conclua a fase " + i
                            : done
                              ? "Jogar novamente"
                              : "Iniciar fase " + (i + 1)}
                      </GameButton>
                    </div>
                  </article>
                );
              })}
            </div>
            <p className="mt-4 text-center text-sm text-amber-100" role="status">
              {error || "O primeiro triunfo em cada fase rende um baú. O PvE não altera o XP nem o ranking."}
            </p>
          </div>
        </GoldFrame>
      </section>
    </main>
  );
}

function SoloFight({
  token,
  onExit,
  stage,
  start,
  onClear,
}: Props & { stage: number; start: (i: number) => void; onClear: (stage: number) => void }) {
  const [socket] = useState<AppSocket>(() =>
    io("/pve", { autoConnect: false, forceNew: true, reconnection: false, auth: { token, stage } }),
  );
  const { snapshot, actions, effects } = useMatchState(socket);
  const [room, setRoom] = useState<RoomState>();
  const [result, setResult] = useState<ExpeditionResult>();
  const [error, setError] = useState("");
  const quest = EXPEDITIONS[stage];
  useEffect(() => {
    function receive(value: ExpeditionResult) {
      setResult(value);
    }
    socket.on(E.PVE_RESULT, receive);
    socket.on(E.ROOM_STATE, setRoom);
    socket.on("connect_error", (e) => setError(e.message));
    socket.on("disconnect", () => setError("A expedição foi interrompida."));
    socket.connect();
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      effects.cancel();
    };
  }, [socket, effects]);
  useEffect(() => {
    if (result === "cleared" || result === "repeat") onClear(stage);
  }, [result, onClear, stage]);
  if (error || !room || !snapshot)
    return (
      <main className="plaza-stage grid place-items-center text-center text-amber-100">
        <div>
          <p className="mb-4">{error || "Entrando em " + quest.title + "…"}</p>
          <GameButton onClick={onExit}>Voltar às fases</GameButton>
        </div>
      </main>
    );
  const win = result === "cleared" || result === "repeat";
  const summary = (
    <div className="grid w-full gap-3 text-sm font-bold text-amber-950">
      {result === "cleared" ? (
        <div className="reward-panel revealed">
          <ChestArt />
          <div>
            +{quest.gold} moedas e 1 {MATERIAL_NAMES[quest.stone]}
            <p className="text-xs text-amber-200">Recompensa adicionada à conta.</p>
          </div>
        </div>
      ) : (
        <p>
          {result === "repeat"
            ? "Você já recebeu o baú desta fase."
            : result === "failed"
              ? "Tente outra vez com uma combinação diferente de habilidades."
              : result === "error"
                ? "Não foi possível salvar. Confira o progresso na praça."
                : "Salvando resultado…"}
        </p>
      )}
      {win && stage === EXPEDITIONS.length - 1 && <p>Expedição concluída!</p>}
      <div className="flex flex-wrap justify-center gap-2">
        <GameButton tone="royal" onClick={onExit}>
          Voltar às fases
        </GameButton>
        <GameButton disabled={!result} onClick={() => start(stage)}>
          Jogar novamente
        </GameButton>
        {win && stage + 1 < EXPEDITIONS.length && (
          <GameButton tone="green" onClick={() => start(stage + 1)}>
            Próxima fase
          </GameButton>
        )}
      </div>
    </div>
  );
  return (
    <main className="arena-backdrop fixed inset-0 flex items-center justify-center">
      <GameArena
        room={room}
        me={room.players[0]}
        snapshot={snapshot}
        actions={actions}
        effects={effects}
        expedition={{ title: quest.title, boss: quest.boss, summary }}
        onReturnToLobby={onExit}
        onRematch={() => start(stage)}
        onLeave={onExit}
      />
    </main>
  );
}
