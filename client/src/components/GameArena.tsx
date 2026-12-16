import { LevelBadge, ExperienceBar } from "./Level";
import ChestReward from "./ChestReward";
import { useEffect, useRef, useState } from "react";
import {
  AVAILABLE_MAPS,
  COMBAT_ITEM_IDS,
  MAX_MOVE_ENERGY,
  ITEM_DELAY_COSTS,
  ITEM_ENERGY_COSTS,
  isTacticalItem,
  type Facing,
  type ItemId,
  type MatchWinner,
  type Player,
  type RoomState,
  type TeamColor,
} from "@ddtank/shared";
import { rematchBlockReason } from "../lib/roomRules";
import {
  playAimTick,
  playCountdownTick,
  playFootstep,
  playInvisibility,
  playItemToggle,
  playMatchEnd,
  playMatchStart,
  playYourTurn,
  type MatchOutcome,
} from "../lib/soundEngine";
import { useTurnControls } from "../lib/useTurnControls";
import { usePowerCharge } from "../lib/usePowerCharge";
import { playPowerIgnite } from "../lib/soundEngine";
import type { MatchActions, MatchSnapshot } from "../lib/useMatchState";
import type { ShotDirector } from "../lib/shotDirector";
import { GameButton, PixelButton, Plaque } from "./gameTheme";
import AngleDial from "./AngleDial";
import TurnQueue from "./TurnQueue";
import ItemSlot from "./ItemSlot";
import { UiIcon } from "./ItemIcon";
import MiniMap from "./MiniMap";
import PixelPortrait from "./PixelPortrait";
import PowerBar from "./PowerBar";
import PowerMedal from "./PowerMedal";
import Scoreboard from "./Scoreboard";
import SoundControl from "./SoundControl";
import TerrainCanvas from "./TerrainCanvas";
import { STAGE_HEIGHT, STAGE_WIDTH, useStageScale } from "../lib/useStageScale";

const TEAM_NAME: Record<TeamColor, string> = { RED: "Time Vermelho", BLUE: "Time Azul" };
const TEAM_TAG: Record<TeamColor, { label: string; color: string }> = {
  RED: { label: "RED", color: "#be123c" },
  BLUE: { label: "BLUE", color: "#0369a1" },
};

/** Sombra de contorno em 8 direções, sem blur: deixa o número do cronômetro bem grosso. */
const THICK_OUTLINE =
  "3px 0 0 #1a0c06, -3px 0 0 #1a0c06, 0 3px 0 #1a0c06, 0 -3px 0 #1a0c06, 3px 3px 0 #1a0c06, -3px -3px 0 #1a0c06, 3px -3px 0 #1a0c06, -3px 3px 0 #1a0c06";

/** Preenchimento de HP em degraus de cor: verde, amarelo e vermelho. */
function hpFill(ratio: number): string {
  if (ratio > 0.5) return "linear-gradient(180deg, #bbf7d0 0%, #22c55e 45%, #15803d 100%)";
  if (ratio > 0.25) return "linear-gradient(180deg, #fef9c3 0%, #facc15 45%, #a16207 100%)";
  return "linear-gradient(180deg, #fecaca 0%, #ef4444 45%, #991b1b 100%)";
}

function winnerText(winner: MatchWinner): string {
  if (winner.type === "TEAM") return `${TEAM_NAME[winner.team]} venceu!`;
  if (winner.type === "PLAYER") return `${winner.nickname} venceu!`;
  return "Empate!";
}

function Trophy() {
  return (
    <svg width="84" height="84" viewBox="0 0 64 64" aria-hidden="true" shapeRendering="crispEdges">
      <path d="M18 8h28v14c0 8-6 14-14 14s-14-6-14-14z" fill="#fbbf24" stroke="#7c4a03" strokeWidth="2" />
      <path d="M18 12H8c0 8 4 12 11 12M46 12h10c0 8-4 12-11 12" fill="none" stroke="#c8963e" strokeWidth="3" />
      <rect x="28" y="36" width="8" height="10" fill="#c8963e" stroke="#7c4a03" strokeWidth="2" />
      <rect x="18" y="46" width="28" height="8" rx="2" fill="#a16207" stroke="#7c4a03" strokeWidth="2" />
      <path d="M26 14l3 6 6 1-4 4 1 6-6-3-6 3 1-6-4-4 6-1z" fill="#fff7df" />
    </svg>
  );
}

/** Barra de energia ou HP em pixel art: rótulo em Silkscreen e valor dentro do trilho. */
function ThinBar({ label, value, max, fill }: { label: string; value: number; max: number; fill: string }) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div className="flex flex-col gap-0.5">
      <span className="pixel-label pixel-outline text-[13px] uppercase tracking-wide text-amber-100">{label}</span>
      <div className="pixel-bar-track h-[18px] w-full">
        <div className="pixel-bar-fill" style={{ width: `${ratio * 100}%`, background: fill }} />
        <span className="pixel-font absolute inset-0 flex items-center justify-center text-[8px] text-white pixel-outline">
          {value}/{max}
        </span>
      </div>
    </div>
  );
}

interface Props {
  expedition?: { title: string; boss?: boolean; summary: React.ReactNode };
  token?: string;
  room: RoomState;
  me: Player;
  snapshot: MatchSnapshot;
  actions: MatchActions;
  effects: ShotDirector;
  onReturnToLobby(): void;
  onRematch(): void;
  onLeave(): void;
}

/**
 * Arena em palco 16:9: o canvas ocupa tudo e o HUD flutua por cima, em três zonas no topo
 * (jogador e status, vento e relógio, minimapa e itens) e uma faixa de comando embaixo.
 */
export default function GameArena({
  expedition,
  token,
  room,
  me,
  snapshot,
  actions,
  effects,
  onReturnToLobby,
  onRematch,
  onLeave,
}: Props) {
  const { state, layer, clockOffset } = snapshot;
  const stageRef = useRef<HTMLDivElement>(null);
  const stageScale = useStageScale(stageRef);
  const [error, setError] = useState<string | null>(null);
  // Pino e número da barra: só o último tiro do PRÓPRIO jogador. Tiros dos outros são ignorados aqui.
  const [myLastPower, setMyLastPower] = useState<number | null>(null);
  const lastShot = snapshot.lastShot ?? null;
  useEffect(() => {
    if (lastShot && lastShot.shooterId === me.id) setMyLastPower(lastShot.power);
  }, [lastShot, me.id]);
  const [previousName, setPreviousName] = useState<string | null>(null);
  const activeNameRef = useRef<string | null>(null);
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
  const others = state.players.filter((p) => p.playerId !== me.id);

  // Sons das ações: tocam só quando o servidor aceita.
  const moveAction = (direction: Facing) =>
    actions.move(direction).then((message) => {
      if (!message) playFootstep();
      return message;
    });
  const aimAction = (angle: number) =>
    actions.aim(angle).then((message) => {
      if (!message) playAimTick();
      return message;
    });
  const itemAction = (id: ItemId) => {
    const wasOn = (myPlayer?.armedItems ?? []).some((x) => x === id) || (myPlayer?.combatItems ?? []).some((x) => x === id);
    return actions.toggleItem(id).then((message) => {
      // Kit Médico tem som próprio, tocado quando a cura chega pelo servidor.
      if (!message && id === "invisible") playInvisibility();
      else if (!message && id !== "heal") playItemToggle(!wasOn);
      return message;
    });
  };

  // Avisos de turno: começo da sua vez, últimos 5 s do relógio, início e fim de partida.
  useEffect(() => {
    if (myTurn) playYourTurn();
  }, [myTurn]);

  useEffect(() => {
    if (aiming && remainingSec > 0 && remainingSec <= 5) playCountdownTick(remainingSec <= 2);
  }, [aiming, remainingSec]);

  const startingMatch = state.turnNumber === 1 && aiming;
  useEffect(() => {
    if (startingMatch) playMatchStart();
  }, [startingMatch]);

  // Quem jogou no turno anterior, para a linha "Anterior: X • Turno de Y".
  const activeName = active?.nickname ?? null;
  useEffect(() => {
    if (activeNameRef.current !== null && activeNameRef.current !== activeName) {
      setPreviousName(activeNameRef.current);
    }
    activeNameRef.current = activeName;
  }, [activeName]);

  const winnerType = state.winner?.type ?? null;
  useEffect(() => {
    if (winnerType === null || !state.winner) return;
    const w = state.winner;
    const outcome: MatchOutcome =
      w.type === "DRAW"
        ? "draw"
        : (w.type === "PLAYER" && w.playerId === me.id) || (w.type === "TEAM" && myPlayer?.team === w.team)
          ? "win"
          : "loss";
    playMatchEnd(outcome);
  }, [winnerType]);

  // Janela de mira vem do servidor (terreno e lado virado): o dial, a linha de mira e o clamp usam a mesma.
  const aimBounds = { min: myPlayer?.minAimAngle ?? 15, max: myPlayer?.maxAimAngle ?? 65 };
  // Ativa o Power; o som de ignição toca só quando o servidor aceita.
  const activatePower = async (): Promise<string | null> => {
    const message = await actions.activatePower();
    if (message === null) playPowerIgnite();
    return message;
  };

  const controls = useTurnControls({
    enabled: controlsEnabled,
    aimAngle: myPlayer?.aimAngle ?? 45,
    aimBounds,
    move: moveAction,
    aim: aimAction,
    pass: actions.passTurn,
    toggleItem: itemAction,
    activatePower,
    onAimHold: actions.setAimHold,
    onLocalAim: actions.setLocalAim,
    onError: setError,
  });

  const charge = usePowerCharge({
    enabled: controlsEnabled,
    getAimAngle: controls.getAimAngle,
    fire: actions.fire,
    onFired: () => undefined,
    onError: setError,
  });

  const run = async (action: Promise<string | null>) => {
    const message = await action;
    setError(message);
  };

  // Vento: seta para o lado que empurra, o módulo é a força. 0 = parado.
  const wind = state.wind;
  const windDisabled = !room.config.windEnabled;
  const windText = windDisabled
    ? "—"
    : wind === 0
      ? "0.0"
      : wind < 0
        ? `← ${(-wind).toFixed(1)}`
        : `${wind.toFixed(1)} →`;

  const turnLine = aiming
    ? `Anterior: ${previousName ?? "—"} • ${myTurn ? "Seu turno!" : `Turno de ${activeName ?? "—"}`}`
    : state.turnPhase === "RESOLVING"
      ? "Disparo em andamento..."
      : "Partida encerrada";

  // Avisos do lance (congelado, gelo quebrado, descongelou) aparecem na linha de turno.
  const thawLine = state.notices.length > 0 ? state.notices.join(" • ") : null;

  const toggleItem = (id: ItemId) => void run(itemAction(id));
  const myStats = state.stats.find((s) => s.playerId === me.id) ?? null;
  const rematchReason = rematchBlockReason(room);
  const items = myPlayer?.items ?? { teleport: 0, heal: 0, ice: 0, invisible: 0 };
  const armed: readonly ItemId[] = myPlayer?.armedItems ?? [];
  const combat: readonly ItemId[] = myPlayer?.combatItems ?? [];
  // Durante o carregamento da força não dá para ativar item (o servidor também recusa fora da fase AIMING).
  const charging = charge.startedAt !== null;
  useEffect(() => {
    if (!charging || !controlsEnabled) return;
    actions.setCharging(true);
    return () => actions.setCharging(false);
  }, [actions, charging, controlsEnabled]);
  const healedThisTurn = myPlayer?.healedThisTurn ?? false;
  const hp = myPlayer?.hp ?? 0;
  const maxHp = myPlayer?.maxHp ?? 0;
  const energy = myPlayer?.moveEnergy ?? 0;
  // Falta energia para armar o item (desarmar sempre pode).
  // Falta energia para ativar o item (desarmar ou ver um item já usado nunca bloqueia).
  const lacksEnergy = (id: ItemId) =>
    !armed.includes(id) && !combat.includes(id) && energy < ITEM_ENERGY_COSTS[id];
  const itemUsable = (id: ItemId): boolean => {
    if (id === "heal") return items.heal > 0 && !healedThisTurn && hp < maxHp;
    if (isTacticalItem(id)) return items[id] > 0;
    return true;
  };
  const itemSlot = (id: ItemId, size: "sm" | "md", keyCorner: "left" | "right" = "left") => (
    <ItemSlot
      key={id}
      id={id}
      count={isTacticalItem(id) ? items[id] : undefined}
      armed={armed.includes(id)}
      active={combat.includes(id)}
      usable={itemUsable(id)}
      energyCost={ITEM_ENERGY_COSTS[id]}
      delayCost={ITEM_DELAY_COSTS[id]}
      lacksEnergy={lacksEnergy(id)}
      disabled={!controlsEnabled || charging}
      onToggle={() => toggleItem(id)}
      size={size}
      keyCorner={keyCorner}
    />
  );

  // No FFA não há time: o retrato usa o sprite de acordo com a posição, como na arena.
  const teamTag =
    room.config.mode === "ffa"
      ? { label: "FFA", color: "#b45309" }
      : myPlayer?.team
        ? TEAM_TAG[myPlayer.team]
        : null;

  const myHpRatio = maxHp > 0 ? Math.max(0, hp / maxHp) : 0;

  return (
    // Palco 16:9 que ocupa a maior área possível da janela, sem limite de tamanho.
    <div
      ref={stageRef}
      className="relative overflow-hidden bg-[#140a05] text-amber-50 select-none"
      style={{ width: "min(100vw, calc(100dvh * 16 / 9))", height: "min(100dvh, calc(100vw * 9 / 16))" }}
    >
      {/* Mapa preenchendo o palco (o canvas escala direto, com pixels nítidos) */}
      <div className="absolute inset-0">
        <TerrainCanvas
          state={state}
          layer={layer}
          localPlayerId={me.id}
          clockOffset={clockOffset}
          effects={effects}
          charging={charging}
        />
      </div>

      {/* Camada do HUD: desenhada em 1600×900 e escalada inteira, então cards, barras, itens e
          minimapa crescem juntos. Cliques continuam certos: o navegador já aplica o transform. */}
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT, transform: `scale(${stageScale})` }}
      >

      {/* Topo esquerdo: retrato do jogador, nome, HP e os demais jogadores */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 flex w-[220px] flex-col gap-2">
        <div className="pixel-panel pointer-events-auto flex items-center gap-2 p-2">
          <PixelPortrait avatarId={myPlayer?.avatarId ?? "red"} equipped={myPlayer?.equipped} color={myPlayer?.color ?? "#fbbf24"} size={52} />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex items-center gap-1">
              <LevelBadge level={myPlayer?.level ?? 1} size={26} />
              <p className="pixel-font pixel-outline truncate text-[10px] text-yellow-300">{me.nickname}</p>
            </div>
            {teamTag && (
              <span
                className="pixel-label self-start border-2 border-[#1b0d06] px-1 text-[12px] leading-tight text-white"
                style={{ background: teamTag.color }}
              >
                {expedition ? "PvE Solo" : teamTag.label}
              </span>
            )}
            <div className="pixel-bar-track h-[12px] w-full">
              <div className="pixel-bar-fill" style={{ width: `${myHpRatio * 100}%`, background: hpFill(myHpRatio) }} />
            </div>
          </div>
        </div>
        {others.length > 0 && (
          <ul className="pointer-events-auto flex flex-col gap-1">
            {others.map((p) => {
              const ratio = p.maxHp > 0 ? Math.max(0, p.hp / p.maxHp) : 0;
              return (
                <li
                  key={p.playerId}
                  className={`pixel-panel-soft flex items-center gap-1.5 px-1.5 py-1 ${p.alive ? "" : "opacity-60"}`}
                >
                  <span
                    className="h-2 w-2 shrink-0 border border-[#1a0d06]"
                    style={{ backgroundColor: p.color, width: 8, height: 8 }}
                  />
                  {!expedition && <LevelBadge level={p.level ?? 1} size={22} />}
                  <span className={`pixel-label flex-1 truncate text-[13px] text-amber-50 ${p.alive ? "" : "line-through"}`}>
                    {p.nickname}
                  </span>
                  <span className="pixel-bar-track h-[6px] w-14 shrink-0">
                    <span className="pixel-bar-fill" style={{ width: `${ratio * 100}%`, background: hpFill(ratio) }} />
                  </span>
                  {expedition && <span className="text-xs font-bold text-amber-100">{p.hp}/{p.maxHp}</span>}
                  {!p.connected && <span className="pixel-label text-[12px] text-amber-300">off</span>}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Topo central: escudo do vento, linha de turno, cronômetro e PASS */}
      <div className="pointer-events-none absolute left-1/2 top-3 z-10 flex -translate-x-1/2 flex-col items-center gap-1">
        <div className="relative flex h-[60px] w-[150px] items-center justify-center">
          <svg viewBox="0 0 150 60" className="absolute inset-0 h-full w-full" aria-hidden="true" shapeRendering="crispEdges">
            <polygon points="4,4 146,4 146,40 124,56 26,56 4,40" fill="#1a0d06" />
            <polygon points="7,7 143,7 143,39 122,53 28,53 7,39" fill="#c98a3b" />
            <polygon points="10,10 140,10 140,38 120,50 30,50 10,38" fill="#3b2012" />
            <rect x="12" y="11" width="126" height="2" fill="#f6d27a" opacity="0.7" />
          </svg>
          <div className="relative flex items-center gap-1.5" aria-label={`Vento ${windText}`}>
            {!windDisabled && wind < 0 && <UiIcon kind="arrow-left" size={20} />}
            <span className="pixel-font text-[16px] text-amber-50" style={{ textShadow: "2px 2px 0 #1a0c06" }}>
              {windDisabled || wind === 0 ? windText : Math.abs(wind).toFixed(1)}
            </span>
            {!windDisabled && wind > 0 && <UiIcon kind="arrow-right" size={20} />}
          </div>
        </div>
        <p className="pixel-label pixel-panel-soft whitespace-nowrap px-3 py-0.5 text-[13px] text-amber-100">
          {turnLine}
          {thawLine && <span className="ml-2 text-sky-200">• {thawLine}</span>}
        </p>
        <span
          className={`pixel-font text-[34px] leading-none ${urgent ? "pixel-urgent" : "text-amber-100"}`}
          style={{ textShadow: THICK_OUTLINE }}
        >
          {aiming ? remainingSec : 0}
        </span>
        <div className="pointer-events-auto">
          <PixelButton
            tone="royal"
            small
            disabled={!controlsEnabled}
            onClick={() => void run(actions.passTurn())}
            aria-label="Passar a vez (P)"
          >
            PASS (P)
          </PixelButton>
        </div>
      </div>

      {expedition?.boss && others[0]?.alive && others[0].hp <= others[0].maxHp / 2 && (
        <span className="pixel-panel-soft absolute left-3 top-[160px] px-2 py-1 font-bold text-orange-300">Fúria do kraken · +20% de dano</span>
      )}

      {/* Topo direito: minimapa em moldura de madeira, controles, itens 1 e 2 e dois slots bloqueados */}
      {/* Fila de turnos por delay, logo abaixo do vento */}
      {!expedition && <div className="pointer-events-none absolute left-1/2 top-[92px] z-10 -translate-x-1/2">
        <TurnQueue
          order={state.turnOrderPreview
            .map((id) => state.players.find((p) => p.playerId === id))
            .filter((p): p is NonNullable<typeof p> => p !== undefined && p.alive)}
          extraTurn={state.isExtraTurn && state.turnPhase === "AIMING"}
        />
      </div>}

      <div className="pointer-events-none absolute right-3 top-3 z-10 flex flex-col items-end gap-2">
        <div className="pixel-panel pointer-events-auto flex flex-col gap-1 p-1.5">
          <div className="pixel-label flex items-center justify-between gap-3 px-0.5 text-[13px] uppercase text-amber-100">
            <span className="truncate">{expedition?.title ?? map?.name ?? state.mapId}</span>
            <span className="pixel-font text-[8px] text-amber-200">T{state.turnNumber}</span>
          </div>
          <MiniMap state={state} layer={layer} localPlayerId={me.id} />
        </div>
        <div className="pointer-events-auto flex items-center gap-1.5">
          <SoundControl />
          {me.isAdmin && (
            <PixelButton tone="royal" small onClick={onReturnToLobby}>
              Voltar à Sala
            </PixelButton>
          )}
          <PixelButton tone="ruby" small onClick={onLeave}>
            Sair
          </PixelButton>
        </div>
        {/* Habilidades de combate 1–8, empilhadas: sem estoque, uma vez por turno. */}
        <div className="pointer-events-auto flex flex-col gap-1">
          {COMBAT_ITEM_IDS.map((id) => itemSlot(id, "sm", "right"))}
        </div>
      </div>

      {/* Erros de ação, acima da faixa de comando */}
      {error && (
        <div className="pointer-events-none absolute bottom-[140px] left-1/2 z-20 -translate-x-1/2">
          <Plaque className="text-sm text-rose-100">{error}</Plaque>
        </div>
      )}

      {/* Faixa de comando inferior: madeira com friso de latão, sem ocupar o palco inteiro */}
      <div className="pixel-command-bar pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[124px]">
        {/* Esquerda: transferidor de mira */}
        <div className="pointer-events-auto absolute bottom-3 left-5">
          <AngleDial
            angle={myPlayer?.aimAngle ?? 45}
            facing={myPlayer?.facing ?? "right"}
            bounds={aimBounds}
          />
        </div>

        {/* Centro: utilidades 3–4 com movimento, dica e barra de força longa embaixo */}
        <div className="pointer-events-auto absolute bottom-3 left-[132px] right-[300px] flex flex-col gap-2">
          <div className="flex items-center gap-2">
            {itemSlot("teleport", "sm")}
            {itemSlot("heal", "sm")}
            {itemSlot("ice", "sm")}
            {itemSlot("invisible", "sm")}
            <div className="ml-1 flex items-center gap-1.5">
              {(["left", "right"] as const).map((direction) => (
                <PixelButton
                  key={direction}
                  tone="wood"
                  small
                  className="touch-none"
                  disabled={!controlsEnabled}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    controls.holdMove(direction);
                  }}
                  onLostPointerCapture={() => controls.holdMove(null)}
                  onContextMenu={(event) => event.preventDefault()}
                  onClick={(event) => {
                    if (event.detail === 0) void run(moveAction(direction));
                  }}
                  aria-label={direction === "left" ? "Mover para a esquerda" : "Mover para a direita"}
                >
                  <UiIcon kind={direction === "left" ? "arrow-left" : "arrow-right"} size={12} />
                </PixelButton>
              ))}
            </div>
            <p className="pixel-label ml-auto text-right text-[12px] leading-snug text-amber-50/90 pixel-outline">
              ← → ou A/D mover · ↑ ↓ ou W/S mira · Espaço atirar · P passar · 1-8 COMBATE · Z X C V ITENS · B POWER
            </p>
          </div>
          <PowerBar startedAt={charge.startedAt} myLastPower={myLastPower} />
        </div>

        {/* Direita: energia, HP e o medalhão POWER */}
        <div className="pointer-events-auto absolute bottom-3 right-5 flex items-center gap-3">
          <div className="flex w-[170px] flex-col gap-1.5">
            <ThinBar
              label="Energia"
              value={myPlayer?.moveEnergy ?? 0}
              max={myPlayer?.maxMoveEnergy ?? MAX_MOVE_ENERGY}
              fill="linear-gradient(180deg, #cffafe 0%, #22d3ee 45%, #0e7490 100%)"
            />
            <ThinBar label="HP" value={hp} max={maxHp} fill={hpFill(myHpRatio)} />
          </div>
          <div className="pixel-medal-shadow relative h-[84px] w-[84px] shrink-0">
            <PowerMedal
              charges={myPlayer?.powerCharges ?? 0}
              armed={myPlayer?.powerArmed ?? false}
              enabled={controlsEnabled}
              onActivate={() => void run(activatePower())}
            />
          </div>
        </div>
      </div>

      {/* Fim de partida */}
      {state.winner && (
        <div className="absolute inset-0 z-30 flex items-center justify-center overflow-auto bg-black/65 p-4">
          <div className="parchment my-auto flex w-full max-w-2xl flex-col items-center gap-3 p-6 text-center">
            <div className="flex items-center gap-4">
              <Trophy />
              <div className="flex flex-col items-start">
                <Plaque className="text-xs uppercase tracking-[0.25em] text-amber-200">{expedition?.title ?? "Fim de partida"}</Plaque>
                <p className="font-display text-3xl font-bold text-[#3b2314]">{expedition && state.winner.type==="TEAM"?(state.winner.team==="RED"?"Fase concluída!":"Derrota"):winnerText(state.winner)}</p>
              </div>
            </div>

            <div className="w-full overflow-hidden rounded-lg border-2 border-[#8a5a2b] bg-[#fffaf0]/70 p-2">
              <Scoreboard stats={state.stats} mvpPlayerId={state.mvpPlayerId} />
            </div>

            {myStats && (
              <p className="text-xs font-semibold text-[#5b3a1f]">
                Você causou {myStats.damageDealt} de dano · {myStats.kills} abate(s) · {myStats.shotsHit}/
                {myStats.shotsFired} tiros certeiros
              </p>
            )}

            {me.xpReward && me.xpReward.matchId === state.chestId && (
              <div role="status" className="w-full">
                <ExperienceBar xp={me.experience} gained={me.xpReward.gained} />
              </div>
            )}
            {token && state.chestId && <ChestReward key={state.chestId} token={token} matchId={state.chestId} />}
            {expedition ? expedition.summary : me.isAdmin ? (
              <div className="flex flex-col items-center gap-2">
                <div className="flex flex-wrap justify-center gap-2">
                  <GameButton tone="gold" onClick={onRematch} disabled={rematchReason !== null} className="text-lg">
                    REVANCHE!
                  </GameButton>
                  <GameButton tone="royal" onClick={onReturnToLobby}>
                    Voltar à Sala
                  </GameButton>
                </div>
                {rematchReason && (
                  <p className="text-xs font-semibold text-[#8a3b12]">Revanche indisponível: {rematchReason}</p>
                )}
              </div>
            ) : (
              <p className="text-sm font-semibold text-[#5b3a1f]">Aguardando o administrador: revanche ou sala...</p>
            )}
          </div>
        </div>
      )}
      </div>

      {/* Moldura de latão chanfrada por cima do palco (não ocupa espaço, não muda a proporção) */}
      <div className="arena-frame" aria-hidden="true" />
    </div>
  );
}
