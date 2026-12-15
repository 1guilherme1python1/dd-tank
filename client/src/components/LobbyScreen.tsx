import { LevelBadge } from "./Level";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { playReadyStamp } from "../lib/soundEngine";
import {
  AVAILABLE_MAPS,
  levelProgress,
  type MatchConfig,
  type Player,
  type RoomState,
  type TeamColor,
} from "@ddtank/shared";
import ConfigPanel from "./ConfigPanel";
import PirateFigure from "./PirateFigure";
import MapPreview from "./MapPreview";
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
  onLeave(): void;
  onOpenAdmin(): void;
  onOpenBackpack(): void;
  onToggleReady(): void;
  onSelectTeam(team: TeamColor): void;
  onMovePlayer(playerId: string, team: TeamColor): void;
  onKick(playerId: string): void;
  onUpdateConfig(patch: Partial<MatchConfig>): void;
  onStartMatch(): void;
}

function PlayerCard({
  player,
  color,
  isMe,
  isAdmin,
  is2v2,
  onMove,
  onKick,
}: {
  player: Player;
  color: string;
  isMe: boolean;
  isAdmin: boolean;
  is2v2: boolean;
  onMove(team: TeamColor): void;
  onKick(): void;
}) {
  const stamp = !player.connected
    ? { text: "RECONECTANDO", go: false }
    : player.isReady
      ? { text: "PRONTO!", go: true }
      : { text: "AGUARDANDO...", go: false };

  return (
    <div className="lobby-card flex min-h-[170px] flex-col" style={{ "--team": color } as CSSProperties}>
      <div className="lobby-card-bar flex items-center justify-between gap-2 px-2 py-1.5">
        <LevelBadge size={28} level={levelProgress(player.experience).level} />
        <span className="pixel-font flex-1 truncate text-[9px] text-amber-50" title={player.nickname}>
          {player.nickname}
        </span>
        {isMe && <span className="font-label shrink-0 text-[13px] text-amber-300">(VOCÊ)</span>}
      </div>

      <div className="flex flex-1 flex-col items-center justify-end gap-1 pb-2">
        {player.isAdmin && (
          <img
            src="/assets/icon-crown.png"
            alt="Admin"
            width={24}
            height={24}
            style={{ imageRendering: "pixelated" }}
            className="lobby-crown"
          />
        )}
        <PirateFigure id={player.avatarId} equipped={player.equipped} height={116} />
      </div>

      <div className="flex justify-center pb-2">
        <span className={`lobby-stamp ${stamp.go ? "lobby-stamp--go" : "lobby-stamp--wait"}`}>{stamp.text}</span>
      </div>

      {isAdmin && !isMe && (
        <div className="flex items-center gap-2 px-2 pb-2">
          {is2v2 && player.team && (
            <select
              aria-label={`Time de ${player.nickname}`}
              value={player.team}
              onChange={(e) => onMove(e.target.value as TeamColor)}
              className="font-label min-w-0 flex-1 border-2 border-[#1b0d06] bg-[#3b2314] px-1 py-1 text-[13px] text-amber-50"
            >
              {TEAMS.map((team) => (
                <option key={team} value={team}>
                  {TEAM_NAME[team]}
                </option>
              ))}
            </select>
          )}
          <PixelButton tone="ruby" small onClick={onKick}>
            Expulsar
          </PixelButton>
        </div>
      )}
    </div>
  );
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
  const blockReason = me.isAdmin ? startBlockReason(room) : null;
  const map = AVAILABLE_MAPS.find((m) => m.id === room.config.mapId);
  const cells = buildCells(room);

  return (
    <div className="flex flex-col gap-4">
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
            Salão de Jogos • Sala #1
          </span>
          <span className="pixel-font text-[10px] text-amber-300">
            {room.players.length} / {room.maxPlayers} JOGADORES
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PixelButton tone="gold" small onClick={props.onOpenBackpack}>
            🎒 Mochila
          </PixelButton>
          {me.isAdmin ? (
            <span className="pixel-tag inline-flex items-center gap-2">
              <img
                src="/assets/icon-crown.png"
                alt=""
                width={18}
                height={18}
                style={{ imageRendering: "pixelated" }}
              />
              ADMIN ATIVO
            </span>
          ) : (
            <PixelButton tone="royal" small onClick={props.onOpenAdmin} disabled={!connected}>
              Modo Admin
            </PixelButton>
          )}
          <PixelButton tone="ruby" small onClick={props.onLeave}>
            Voltar à Praça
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
                  isMe={cell.player.id === me.id}
                  isAdmin={me.isAdmin}
                  is2v2={is2v2}
                  onMove={(team) => props.onMovePlayer(cell.player.id, team)}
                  onKick={() => props.onKick(cell.player.id)}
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
          <span className="pixel-tag self-start">{map?.name ?? room.config.mapId}</span>
          <div className="border-2 border-[#1b0d06]">
            <MapPreview mapId={room.config.mapId} />
          </div>
          <p className="font-label text-[14px] leading-snug text-[#f5e6c4]/90">{map?.description}</p>
          <div className="mt-auto flex flex-wrap gap-2">
            <Badge>{is2v2 ? "2v2" : "TODOS CONTRA TODOS"}</Badge>
            <Badge>{room.config.turnTimeSeconds}s POR TURNO</Badge>
            <Badge>{room.config.windEnabled ? "VENTO LIGADO" : "SEM VENTO"}</Badge>
            {is2v2 && <Badge>{room.config.friendlyFire ? "FOGO AMIGO" : "SEM FOGO AMIGO"}</Badge>}
          </div>
        </section>

        {/* Coluna direita: regras e mochila */}
        <ConfigPanel config={room.config} editable={me.isAdmin && connected} onChange={props.onUpdateConfig} />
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
        {me.isAdmin && (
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
    </div>
  );
}

function Badge({ children }: { children: ReactNode }) {
  return <span className="pixel-tag">{children}</span>;
}
