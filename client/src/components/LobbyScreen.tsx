import { useEffect, useRef, useState, type ReactNode } from "react";
import { playReadyStamp } from "../lib/soundEngine";
import {
  AVAILABLE_MAPS,
  type MatchConfig,
  type Player,
  type QuickChatId,
  type RoomState,
  type TeamColor,
} from "@ddtank/shared";
import ConfigPanel from "./ConfigPanel";
import PlayerCard from "./PlayerCard";
import type { QuickChatBubble } from "../lib/quickChat";
import MapPreview from "./MapPreview";
import MapPickerModal from "./MapPickerModal";
import { PixelButton, Plaque } from "./gameTheme";
import { startBlockReason } from "../lib/roomRules";

const TEAMS: TeamColor[] = ["RED", "BLUE"];
const TEAM_NAME: Record<TeamColor, string> = { RED: "TIME VERMELHO", BLUE: "TIME AZUL" };
const TEAM_HEX: Record<TeamColor, string> = { RED: "#e11d48", BLUE: "#2563eb" };
/** Cores do FFA (sem time): uma por posição. */
const FFA_HEX = ["#f59e0b", "#10b981", "#a855f7", "#06b6d4"];
/** Mínimo de cartões: a grade é 2x2. */
const MIN_CARDS = 4;

type Cell =
  | { kind: "player"; key: string; player: Player; color: string }
  | { kind: "empty"; key: string; team: TeamColor | null };

/**
 * Cartões da grade 2x2. No 2v2 a linha de cima é o time vermelho e a de baixo o azul;
 * no FFA os jogadores entram na ordem de chegada, com vagas vazias até 4.
 */
function buildCells(room: RoomState): Cell[] {
  if (room.config.mode === "2v2") {
    const capacity = Math.ceil(room.maxPlayers / 2);
    return TEAMS.flatMap((team) => {
      const members = room.players.filter((p) => p.team === team);
      return Array.from({ length: capacity }, (_, i): Cell => {
        const player = members[i];
        return player
          ? { kind: "player", key: player.id, player, color: TEAM_HEX[team] }
          : { kind: "empty", key: `${team}-${i}`, team };
      });
    });
  }
  const total = Math.max(MIN_CARDS, room.maxPlayers);
  return Array.from({ length: total }, (_, i): Cell => {
    const player = room.players[i];
    return player
      ? {
          kind: "player",
          key: player.id,
          player,
          color: FFA_HEX[i % FFA_HEX.length],
        }
      : { kind: "empty", key: `ffa-${i}`, team: null };
  });
}

interface Props {
  room: RoomState;
  me: Player;
  connected: boolean;
  flash: string | null;
  /** Sai da sala e volta ao Salão (Hub). */
  onLeave(): void;
  onToggleReady(): void;
  onSelectTeam(team: TeamColor): void;
  onMovePlayer(playerId: string, team: TeamColor): void;
  onKick(playerId: string): void;
  onUpdateConfig(patch: Partial<MatchConfig>): void;
  onStartMatch(): void;
  /** Balões de fala ativos, por id de jogador. */
  bubbles: Record<string, QuickChatBubble>;
  onQuickChat(phraseId: QuickChatId): void;
}

export default function LobbyScreen(props: Props) {
  const { room, me, connected } = props;

  // Carimbo com som ao marcar pronto (não toca ao cancelar nem ao entrar já pronto).
  const wasReady = useRef(me.isReady);
  useEffect(() => {
    if (me.isReady && !wasReady.current) playReadyStamp();
    wasReady.current = me.isReady;
  }, [me.isReady]);
  const is2v2 = room.config.mode === "2v2";
  const teamCapacity = Math.ceil(room.maxPlayers / 2);
  // Quem edita a sala é o dono: quem criou a sala (ou, se ele sai, o próximo jogador conectado).
  const canEdit = me.isAdmin;
  const blockReason = canEdit ? startBlockReason(room) : null;
  const map = AVAILABLE_MAPS.find((m) => m.id === room.config.mapId);
  const mapIndex = AVAILABLE_MAPS.findIndex((m) => m.id === room.config.mapId);
  const cells = buildCells(room);
  const [pickerOpen, setPickerOpen] = useState(false);

  /** Troca de mapa em volta da lista (◄ / ►). */
  function cycleMap(step: 1 | -1) {
    const next = AVAILABLE_MAPS[(mapIndex + step + AVAILABLE_MAPS.length) % AVAILABLE_MAPS.length];
    props.onUpdateConfig({ mapId: next.id });
  }

  return (
    <div className="flex flex-col gap-4 pb-10">
      {/* Barra do Salão */}
      <section className="pixel-panel lobby-panel flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <img
            src="/assets/icon-battle.png"
            alt=""
            width={24}
            height={24}
            style={{ imageRendering: "pixelated" }}
          />
          <span className="pixel-font text-[10px] text-[#fde68a]" style={{ textShadow: "1px 1px 0 #1b0d06" }}>
            Sala #{room.roomNumber} · {room.roomName} · {room.players.length}/{room.maxPlayers}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {me.isAdmin && (
            <span className="pixel-tag inline-flex items-center gap-2">
              <img
                src="/assets/icon-crown.png"
                alt=""
                width={18}
                height={18}
                style={{ imageRendering: "pixelated" }}
              />
              DONO DA SALA
            </span>
          )}
          <PixelButton tone="ruby" small onClick={props.onLeave}>
            Voltar ao Salão
          </PixelButton>
        </div>
      </section>

      {props.flash && (
        <div role="alert" className="self-center">
          <Plaque className="text-sm text-rose-100">{props.flash}</Plaque>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.25fr_0.9fr_0.85fr]">
        {/* Coluna esquerda: grade 2x2 de jogadores */}
        <section className="pixel-panel lobby-panel grid grid-cols-2 gap-3 p-3">
          {cells.map((cell) => {
            if (cell.kind === "player") {
              return (
                <PlayerCard
                  key={cell.key}
                  player={cell.player}
                  color={cell.color}
                  isFfa={room.config.mode === "ffa"}
                  isMe={cell.player.id === me.id}
                  isAdmin={me.isAdmin}
                  is2v2={is2v2}
                  bubble={props.bubbles[cell.player.id]}
                  onMove={(team) => props.onMovePlayer(cell.player.id, team)}
                  onKick={() => props.onKick(cell.player.id)}
                  onQuickChat={props.onQuickChat}
                />
              );
            }
            // Vaga vazia: no 2v2, clicar numa vaga do outro time troca de time.
            const clickable =
              is2v2 &&
              cell.team !== null &&
              connected &&
              me.team !== cell.team &&
              room.players.filter((p) => p.team === cell.team).length < teamCapacity;
            const body = (
              <>
                <span aria-hidden="true" className="lobby-corner lobby-corner--tl" />
                <span aria-hidden="true" className="lobby-corner lobby-corner--tr" />
                <span aria-hidden="true" className="lobby-corner lobby-corner--bl" />
                <span aria-hidden="true" className="lobby-corner lobby-corner--br" />
                <svg aria-hidden="true" viewBox="0 0 40 48" width={36} height={44} className="opacity-50" shapeRendering="crispEdges">
                  <path
                    d="M4 4 H36 V26 L20 44 L4 26 Z"
                    fill="none"
                    stroke="#c8963e"
                    strokeWidth="2"
                    strokeDasharray="3 3"
                  />
                </svg>
                <span className="pixel-font text-center text-[9px] leading-relaxed text-amber-200">
                  {cell.team ? TEAM_NAME[cell.team] : "VAGA LIVRE"}
                </span>
                <span className="font-label text-center text-[13px] text-amber-100/80">
                  {clickable ? "CLIQUE PARA ENTRAR" : "AGUARDANDO JOGADOR..."}
                </span>
              </>
            );
            return clickable ? (
              <button
                key={cell.key}
                type="button"
                onClick={() => cell.team && props.onSelectTeam(cell.team)}
                className="lobby-slot cursor-pointer"
              >
                {body}
              </button>
            ) : (
              <div key={cell.key} className="lobby-slot">
                {body}
              </div>
            );
          })}
        </section>

        {/* Coluna central: prévia do mapa */}
        <section className="pixel-panel lobby-panel flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Mapa anterior"
              disabled={!canEdit || !connected}
              onClick={() => cycleMap(-1)}
              className="pixel-font px-2 py-1 text-[12px] text-amber-200 disabled:opacity-40"
            >
              ◄
            </button>
            <span className="pixel-tag">{map?.name ?? room.config.mapId}</span>
            <button
              type="button"
              aria-label="Próximo mapa"
              disabled={!canEdit || !connected}
              onClick={() => cycleMap(1)}
              className="pixel-font px-2 py-1 text-[12px] text-amber-200 disabled:opacity-40"
            >
              ►
            </button>
          </div>
          <button
            type="button"
            aria-label="Escolher mapa"
            disabled={!canEdit || !connected}
            onClick={() => setPickerOpen(true)}
            className="border-2 border-[#1b0d06] disabled:cursor-default"
          >
            <MapPreview mapId={room.config.mapId} />
          </button>
          {canEdit && (
            <PixelButton tone="gold" small onClick={() => setPickerOpen(true)} disabled={!connected}>
              ESCOLHER MAPA
            </PixelButton>
          )}
          <p className="font-label text-[14px] leading-snug text-[#f5e6c4]/90">{map?.description}</p>
          <div className="mt-auto flex flex-wrap gap-2">
            <Badge>{is2v2 ? "2v2" : "TODOS CONTRA TODOS"}</Badge>
            <Badge>{room.config.turnTimeSeconds}s POR TURNO</Badge>
            <Badge>{room.config.windEnabled ? "VENTO LIGADO" : "SEM VENTO"}</Badge>
            {is2v2 && <Badge>{room.config.friendlyFire ? "FOGO AMIGO" : "SEM FOGO AMIGO"}</Badge>}
          </div>
        </section>

        {/* Coluna direita: regras e mochila */}
        <ConfigPanel config={room.config} editable={canEdit && connected} onChange={props.onUpdateConfig} />
      </div>

      {/* Rodapé: pronto e início */}
      <section className="pixel-panel lobby-panel flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <PixelButton
          tone={me.isReady ? "amber" : "emerald"}
          disabled={!connected}
          onClick={props.onToggleReady}
          className="px-5 py-3 text-[11px]"
        >
          {me.isReady ? "CANCELAR PRONTO" : "PRONTO!"}
        </PixelButton>
        {canEdit && (
          <div className="flex flex-col items-end gap-1">
            <PixelButton
              tone="gold"
              onClick={props.onStartMatch}
              disabled={!connected || blockReason !== null}
              className="gap-2 px-5 py-3 text-[11px]"
            >
              <img
                src="/assets/icon-battle.png"
                alt=""
                width={22}
                height={22}
                style={{ imageRendering: "pixelated" }}
              />
              INICIAR BATALHA
            </PixelButton>
            {blockReason && <p className="font-label max-w-xs text-right text-[13px] text-[#e9d3a6]/85">{blockReason}</p>}
          </div>
        )}
      </section>

      {pickerOpen && canEdit && (
        <MapPickerModal
          currentId={room.config.mapId}
          onPick={(mapId) => {
            props.onUpdateConfig({ mapId });
            setPickerOpen(false);
          }}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}

function Badge({ children }: { children: ReactNode }) {
  return <span className="pixel-tag">{children}</span>;
}
