import { useEffect, useRef, type ReactNode } from "react";
import { playReadyStamp } from "../lib/soundEngine";
import {
  AVAILABLE_MAPS,
  type MatchConfig,
  type Player,
  type RoomState,
  type TeamColor,
} from "@ddtank/shared";
import ConfigPanel from "./ConfigPanel";
import MapPreview from "./MapPreview";
import PlayerAvatar from "./PlayerAvatar";
import { GameButton, GoldFrame, Plaque, WoodPanel } from "./gameTheme";
import { startBlockReason } from "../lib/roomRules";

const TEAMS: TeamColor[] = ["RED", "BLUE"];
const TEAM_NAME: Record<TeamColor, string> = { RED: "Time Vermelho", BLUE: "Time Azul" };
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
      ? { kind: "player", key: player.id, player, color: FFA_HEX[i % FFA_HEX.length] }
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
  const status = !player.connected
    ? "Reconectando..."
    : player.isReady
      ? "Pronto para a batalha"
      : "Aguardando...";

  return (
    <div
      className="parchment relative flex min-h-[170px] flex-col gap-2 p-3"
      style={{ borderColor: color }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-display text-base font-bold" title={player.nickname}>
          {player.nickname}
        </span>
        {isMe && <span className="shrink-0 text-xs font-bold text-[#8a5a2b]">(você)</span>}
      </div>

      <div className="flex justify-center">
        <PlayerAvatar color={color} size={72} crowned={player.isAdmin} />
      </div>

      <p className={`text-center text-xs font-bold ${player.connected ? "text-[#5b3a1f]" : "text-amber-700"}`}>
        {status}
      </p>

      {isAdmin && !isMe && (
        <div className="mt-auto flex items-center justify-between gap-2">
          {is2v2 && player.team && (
            <select
              aria-label={`Time de ${player.nickname}`}
              value={player.team}
              onChange={(e) => onMove(e.target.value as TeamColor)}
              className="min-w-0 flex-1 rounded-md border border-[#8a5a2b] bg-[#fffaf0] px-1 py-1 text-xs"
            >
              {TEAMS.map((team) => (
                <option key={team} value={team}>
                  {TEAM_NAME[team]}
                </option>
              ))}
            </select>
          )}
          <GameButton tone="ruby" small onClick={onKick}>
            Expulsar
          </GameButton>
        </div>
      )}

      {player.isReady && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="stamp-ready">PRONTO!!</span>
        </div>
      )}
    </div>
  );
}

export default function LobbyScreen(props: Props) {
  const { room, me, connected } = props;

  // Carimbo "PRONTO!!" com som ao marcar (não toca ao cancelar nem ao entrar já pronto).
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
      {/* Cabeçalho do Salão */}
      <WoodPanel className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <Plaque>Salão de Jogos • Sala #1</Plaque>
          <span className="font-display text-lg font-bold text-amber-200">
            {room.players.length} / {room.maxPlayers} jogadores
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {me.isAdmin ? (
            <Plaque className="text-sm text-amber-200">👑 ADMIN ATIVO</Plaque>
          ) : (
            <GameButton tone="royal" onClick={props.onOpenAdmin} disabled={!connected}>
              Modo Admin
            </GameButton>
          )}
          <GameButton tone="ruby" onClick={props.onLeave}>
            Voltar à Praça
          </GameButton>
        </div>
      </WoodPanel>

      {props.flash && (
        <div role="alert" className="self-center">
          <Plaque className="text-sm text-rose-100">{props.flash}</Plaque>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.25fr_0.9fr_0.85fr]">
        {/* Coluna esquerda: grade 2x2 de jogadores */}
        <GoldFrame className="bg-[#24140b]">
          <WoodPanel className="grid h-full grid-cols-2 gap-3 p-4">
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
                is2v2 && cell.team !== null && connected && me.team !== cell.team &&
                room.players.filter((p) => p.team === cell.team).length < teamCapacity;
              const body = (
                <>
                  <span className="font-display text-sm font-bold text-[#8a5a2b]">
                    {cell.team ? TEAM_NAME[cell.team] : "Vaga livre"}
                  </span>
                  <span className="text-xs text-[#8a5a2b]/80">
                    {clickable ? "Clique para entrar" : "Aguardando jogador..."}
                  </span>
                </>
              );
              return clickable ? (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => cell.team && props.onSelectTeam(cell.team)}
                  className="flex min-h-[170px] flex-col items-center justify-center gap-2 rounded-xl border-4 border-dashed border-[#c8963e] bg-[#f1dcae]/40 transition hover:bg-[#f1dcae]/70"
                >
                  {body}
                </button>
              ) : (
                <div
                  key={cell.key}
                  className="flex min-h-[170px] flex-col items-center justify-center gap-2 rounded-xl border-4 border-dashed border-[#6e4421] bg-[#f1dcae]/15"
                >
                  {body}
                </div>
              );
            })}
          </WoodPanel>
        </GoldFrame>

        {/* Coluna central: prévia do mapa */}
        <WoodPanel className="flex flex-col gap-3 p-4">
          <Plaque className="self-start text-sm">{map?.name ?? room.config.mapId}</Plaque>
          <MapPreview mapId={room.config.mapId} />
          <p className="text-sm text-[#f5e6c4]/90">{map?.description}</p>
          <div className="mt-auto flex flex-wrap gap-2 text-xs font-bold">
            <Badge>{is2v2 ? "2v2" : "Todos contra Todos"}</Badge>
            <Badge>{room.config.turnTimeSeconds}s por turno</Badge>
            <Badge>{room.config.windEnabled ? "Vento ligado" : "Sem vento"}</Badge>
            {is2v2 && <Badge>{room.config.friendlyFire ? "Fogo amigo" : "Sem fogo amigo"}</Badge>}
          </div>
        </WoodPanel>

        {/* Coluna direita: regras e mochila */}
        <ConfigPanel config={room.config} editable={me.isAdmin && connected} onChange={props.onUpdateConfig} />
      </div>

      {/* Rodapé: pronto e início */}
      <WoodPanel className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <GameButton tone={me.isReady ? "ruby" : "green"} disabled={!connected} onClick={props.onToggleReady} className="text-lg">
          {me.isReady ? "CANCELAR" : "PRONTO!"}
        </GameButton>
        {me.isAdmin && (
          <div className="flex flex-col items-end gap-1">
            <GameButton tone="gold" onClick={props.onStartMatch} disabled={!connected || blockReason !== null} className="text-lg">
              INICIAR BATALHA
            </GameButton>
            {blockReason && <p className="max-w-xs text-right text-xs text-[#e9d3a6]/80">{blockReason}</p>}
          </div>
        )}
      </WoodPanel>
    </div>
  );
}

function Badge({ children }: { children: ReactNode }) {
  return <span className="rounded-full border border-[#c8963e] bg-[#2a1709] px-2.5 py-1 text-[#fde9b5]">{children}</span>;
}
