import { useEffect, useRef, useState } from "react";
import {
  AVAILABLE_MAPS,
  DEFAULT_AIM_ANGLE,
  type AuthUser,
  type Facing,
  clampAimToBounds,
  type EquippedLoadout,
  type MapId,
  type ResolvedProjectile,
} from "@ddtank/shared";
import { walkTraining, trainingField, trainingShot, trainingState, TARGET_RADIUS, type Target } from "../lib/training";
import { createTerrainLayer } from "../lib/terrainLayer";
import { ShotDirector } from "../lib/shotDirector";
import { CONTROL_TICK_MS, directionForKey } from "../lib/directionKeys";
import { usePowerCharge } from "../lib/usePowerCharge";
import { STAGE_HEIGHT, STAGE_WIDTH, useStageScale } from "../lib/useStageScale";
import { GameButton, Plaque } from "./gameTheme";
import TerrainCanvas from "./TerrainCanvas";
import AngleDial from "./AngleDial";
import PowerBar from "./PowerBar";
import SoundControl from "./SoundControl";

interface Props {
  user: AuthUser;
  equipped: EquippedLoadout;
  xp: number;
  onExit(): void;
}

function Disc({ target, down }: { target: Target; down: boolean }) {
  const { x, y, points } = target;
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cy="68" rx="35" ry="5" fill="#28150966" />
      <path d="M-22 68L-4 15H4L22 68H12L0 36L-12 68Z" stroke="#3b1b10" strokeWidth="3" fill="#bf7731" />
      <path d="M-14 53H15" stroke="#643316" strokeWidth="6" />
      {down ? (
        <g>
          <circle r="24" fill="#075343" stroke="#ffde8b" strokeWidth="4" />
          <path
            d="M-12 1L-3 10L14 -10"
            fill="none"
            stroke="#baffbc"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="7"
          />
        </g>
      ) : (
        <>
          <circle cy="3" r={TARGET_RADIUS + 3} fill="#86421a" stroke="#421a10" strokeWidth="4" />
          <circle r={TARGET_RADIUS} fill="#df233a" stroke="#ffdc81" strokeWidth="4" />
          <circle r="25" fill="#fff8de" />
          <circle r="19" fill="#e82334" />
          <circle r="12" fill="#fff8de" />
          <circle r="7" fill="#ffbd24" stroke="#b31924" strokeWidth="3" />
          <path d="M-23 -18Q-15 -29 -3 -29" stroke="#ffb5a9" strokeWidth="3" fill="none" strokeLinecap="round" />
        </>
      )}
      <rect x="-40" y="-77" width="80" height="31" rx="10" fill="#271309" stroke="#e8ac52" strokeWidth="2" />
      <text y="-55" fill={down ? "#9af6b1" : "#ffde80"} fontSize="19" fontWeight="900" textAnchor="middle">
        {down ? "+" : ""}
        {points}
      </text>
    </g>
  );
}

export default function TrainingArena(props: Props) {
  const [mapId, setMapId] = useState<MapId>("meadow");
  return <Practice key={mapId} {...props} mapId={mapId} onMap={setMapId} />;
}

function Practice({ user, equipped, xp, onExit, mapId, onMap }: Props & { mapId: MapId; onMap(id: MapId): void }) {
  const stage = useRef<HTMLDivElement>(null);
  const scale = useStageScale(stage);
  const [layer] = useState(() => createTerrainLayer(mapId, []));
  const [spawn] = useState(() => trainingField(mapId, layer.mask));
  const [field, setField] = useState(spawn);
  const [round, setRound] = useState(0);
  const bounds = useRef(field.bounds);
  const keys = useRef(new Set<string>());
  const moving = useRef<Facing | null>(null);
  const [angle, setAngle] = useState(DEFAULT_AIM_ANGLE);
  const [wind, setWind] = useState(0);
  const [flight, setFlight] = useState(false);
  const [hits, setHits] = useState<Target[]>([]);
  const [attempts, setAttempts] = useState(0);
  const [lastPower, setLastPower] = useState<number | null>(null);
  const [trail, setTrail] = useState("");
  const [feedback, setFeedback] = useState("");
  const pending = useRef<{ hit?: Target } | null>(null);
  const [effects] = useState(() => {
    const director = new ShotDirector((shot: ResolvedProjectile) => {
      const hit = pending.current?.hit;
      pending.current = null;
      setFlight(false);
      setAttempts((n) => n + 1);
      setTrail(shot.trajectory.map((p) => p.x + "," + p.y).join(" "));
      if (hit) {
        setHits((prev) => [...prev, hit]);
        setFeedback(`Acertou! +${hit.points} pontos`);
      } else {
        setFeedback(
          shot.impact.type === "OUT_OF_BOUNDS"
            ? "Fora do campo. Tente outra vez!"
            : "Quase! Ajuste o ângulo ou a força.",
        );
      }
    });
    director.setMapId(mapId);
    return director;
  });
  useEffect(() => () => effects.cancel(), [effects]);
  const complete = hits.length === field.targets.length;
  const state = trainingState(field, mapId, user, equipped, xp);
  const player = state.players[0];
  player.aimAngle = clampAimToBounds(angle, field.bounds);
  state.wind = wind;
  if (flight || complete) state.turnPhase = "RESOLVING";
  const charge = usePowerCharge({
    enabled: !flight && !complete,
    getAimAngle: () => player.aimAngle,
    async fire({ power }) {
      if (pending.current || complete) return null;
      const { projectile, hit } = trainingShot(
        layer.mask,
        player,
        field.targets.filter((t) => !hits.includes(t)),
        power,
        wind,
      );
      pending.current = { hit };
      setFlight(true);
      setFeedback("");
      setTrail("");
      effects.start(
        {
          shooterId: user.id,
          angle: player.aimAngle,
          facing: player.facing,
          power,
          wind,
          usedItems: [],
          projectiles: [projectile],
          totalDurationMs: projectile.flightDurationMs,
          playersFinal: [player],
        },
        performance.now(),
      );
      return null;
    },
    onFired: setLastPower,
    onError: setFeedback,
  });
  const charging = charge.startedAt !== null;
  const locked = flight || complete;
  useEffect(() => {
    bounds.current = field.bounds;
    setAngle((a) => clampAimToBounds(a, field.bounds));
  }, [field]);

  function beginWalk(direction: Facing) {
    if (locked || moving.current === direction) return;
    moving.current = direction;
    setField((previous) => walkTraining(layer.mask, previous, direction));
  }
  useEffect(() => {
    const held = keys.current;
    const stop = () => {
      held.clear();
      moving.current = null;
    };
    const adjust = (amount: number) => {
      const limits = bounds.current;
      setAngle((a) => clampAimToBounds(a + amount, limits));
    };
    let nextAim = 0;
    let nextMove = 0;
    function keydown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onExit();
        return;
      }
      if (locked || e.ctrlKey || e.altKey || e.metaKey) return;
      const key = e.key.toLowerCase();
      const dir = directionForKey(key);
      if (!dir) return;
      e.preventDefault();
      if (e.repeat || held.has(key)) return;
      held.add(key);
      if (dir === "left" || dir === "right") {
        nextMove = performance.now() + CONTROL_TICK_MS;
        setField((previous) => walkTraining(layer.mask, previous, dir));
      } else {
        nextAim = performance.now() + CONTROL_TICK_MS;
        adjust(dir === "up" ? 1 : -1);
      }
    }
    const release = (e: KeyboardEvent) => {
      held.delete(e.key.toLowerCase());
    };
    if (locked) stop();
    const timer = window.setInterval(() => {
      if (locked || (!held.size && !moving.current)) return;
      const dirs = new Set(Array.from(held, directionForKey));
      const left = dirs.has("left") || moving.current === "left";
      const right = dirs.has("right") || moving.current === "right";
      const now = performance.now();
      if (now >= nextMove && left !== right)
        setField((previous) => walkTraining(layer.mask, previous, left ? "left" : "right"));
      if (now >= nextAim && dirs.has("up") !== dirs.has("down")) adjust(dirs.has("up") ? 1 : -1);
    }, CONTROL_TICK_MS);
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", release);
    window.addEventListener("blur", stop);
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", release);
      window.removeEventListener("blur", stop);
    };
  }, [locked, layer, onExit]);

  function reset() {
    effects.cancel();
    moving.current = null;
    keys.current.clear();
    setField(spawn);
    setRound((value) => value + 1);
    pending.current = null;
    setFlight(false);
    setHits([]);
    setAttempts(0);
    setTrail("");
    setLastPower(null);
    setFeedback("");
    setAngle(DEFAULT_AIM_ANGLE);
  }
  const score = hits.reduce((sum, t) => sum + t.points, 0);
  return (
    <div className="arena-backdrop fixed inset-0 flex items-center justify-center">
      <div
        ref={stage}
        className="relative select-none overflow-hidden text-amber-50"
        style={{ width: "min(100vw, 177.77778dvh)", height: "min(100dvh, 56.25vw)" }}
      >
        <TerrainCanvas
          key={round}
          state={state}
          layer={layer}
          effects={effects}
          charging={charging}
          localPlayerId={user.id}
          clockOffset={0}
        />
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT, transform: `scale(${scale})` }}
        >
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            width={STAGE_WIDTH}
            height={STAGE_HEIGHT}
          >
            {trail && (
              <g fill="none" strokeDasharray="1 14" strokeLinecap="round">
                <polyline points={trail} stroke="#57241299" strokeWidth="6" />
                <polyline points={trail} stroke="#ffeb91" strokeWidth="3" />
              </g>
            )}
            {field.targets.map((t) => (
              <Disc key={t.x} target={t} down={hits.includes(t)} />
            ))}
          </svg>
          <header className="absolute inset-x-6 top-5 flex items-start justify-between">
            <div className="flex items-center gap-3">
              <Plaque className="text-2xl">Treinamento</Plaque>
              <select
                aria-label="Mapa do treino"
                className="rounded-lg border-2 border-[#cc8e36] bg-[#331b0d] p-2.5 font-bold"
                value={mapId}
                disabled={charging}
                onChange={(e) => onMap(e.target.value as MapId)}
              >
                {AVAILABLE_MAPS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="absolute left-1/2 flex -translate-x-1/2 divide-x divide-amber-700 rounded-xl border-2 border-[#c28432] bg-[#24130bf5] py-2 shadow-lg">
              {Object.entries({
                Pontos: score,
                Alvos: hits.length + "/" + field.targets.length,
                Tentativas: attempts,
                Precisão: attempts ? Math.round((hits.length * 100) / attempts) + "%" : "—",
              }).map(([label, v]) => (
                <div key={label} className="min-w-32 px-4 text-center">
                  <div className="text-xs font-bold uppercase tracking-widest text-amber-200">{label}</div>
                  <div className="text-2xl font-black text-white">{v}</div>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <SoundControl />
              <GameButton tone="royal" disabled={charging} onClick={reset}>
                Reiniciar
              </GameButton>
              <GameButton tone="ruby" onClick={onExit}>
                Sair
              </GameButton>
            </div>
          </header>
          <div role="status" className="absolute inset-x-0 top-28 flex justify-center">
            <div className="rounded-full border border-amber-300 bg-[#251208e8] px-6 py-2 text-lg font-bold text-amber-100 shadow-lg">
              {complete
                ? `Treino concluído! ${score} pontos`
                : flight
                  ? "Em voo…"
                  : feedback || "Acerte os três alvos. Você tem tentativas ilimitadas."}
            </div>
          </div>
          {complete && (
            <div className="absolute inset-x-0 top-[47%] flex justify-center gap-4">
              <GameButton onClick={reset}>Treinar novamente</GameButton>
              <GameButton
                tone="green"
                onClick={() =>
                  onMap(
                    AVAILABLE_MAPS[(AVAILABLE_MAPS.findIndex((m) => m.id === mapId) + 1) % AVAILABLE_MAPS.length].id,
                  )
                }
              >
                Próximo mapa
              </GameButton>
            </div>
          )}
          <div className="wood-panel absolute inset-x-6 bottom-5 flex items-center gap-6 rounded-2xl border-2 border-amber-600 px-6 py-4 shadow-xl">
            <div className="flex flex-col items-center gap-2">
              <div className="flex gap-2">
                {(["left", "right"] as const).map((dir) => (
                  <GameButton
                    key={dir}
                    tone="royal"
                    disabled={locked}
                    className="touch-none"
                    aria-label={dir === "left" ? "Andar para a esquerda" : "Andar para a direita"}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      beginWalk(dir);
                    }}
                    onLostPointerCapture={() => {
                      moving.current = null;
                    }}
                    onClick={(e) => {
                      if (!e.detail) setField((prev) => walkTraining(layer.mask, prev, dir));
                    }}
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    {dir === "left" ? "◀" : "▶"}
                  </GameButton>
                ))}
              </div>
              <span className="text-sm font-bold text-amber-200">← → ou A / D</span>
            </div>
            <AngleDial facing={field.facing} bounds={field.bounds} angle={player.aimAngle} />
            <label className="flex w-60 flex-col gap-2 font-bold">
              Ângulo · {angle}°
              <input
                type="range"
                min={field.bounds.min}
                max={field.bounds.max}
                value={angle}
                disabled={locked}
                onChange={(e) => setAngle(Number(e.target.value))}
                className="accent-amber-400"
              />
              <span className="text-sm text-amber-200">↑ ↓ ou W / S para ajustar</span>
            </label>
            <label className="flex w-44 flex-col gap-2 font-bold">
              Vento · {wind === 0 ? "Sem vento" : wind > 0 ? "→ 2" : "← 2"}
              <select
                aria-label="Vento"
                className="rounded-lg border border-amber-700 bg-[#26130a] p-2"
                value={wind}
                disabled={locked}
                onChange={(e) => setWind(Number(e.target.value))}
              >
                <option value="-2">Contra</option>
                <option value="0">Sem vento</option>
                <option value="2">A favor</option>
              </select>
            </label>
            <div className="flex-1">
              <PowerBar startedAt={charge.startedAt} myLastPower={lastPower} />
            </div>
            <div className="flex flex-col gap-1 text-center">
              <GameButton
                className="touch-none px-6 text-xl"
                disabled={flight || complete}
                onPointerDown={(e) => {
                  if (e.button === 0) charge.start();
                }}
                onContextMenu={(e) => e.preventDefault()}
              >
                {charging ? "Solte para lançar" : "Segure para lançar"}
              </GameButton>
              <span className="text-sm text-amber-100">Botão ou barra de espaço</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
