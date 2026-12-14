import type { MatchConfig, Player, RoomState, TeamColor } from "@ddtank/shared";
import { Button, Card } from "./ui";
import ConfigPanel from "./ConfigPanel";

const TEAMS: TeamColor[] = ["RED", "BLUE"];
const TEAM_NAME: Record<TeamColor, string> = { RED: "Time Vermelho", BLUE: "Time Azul" };
const TEAM_STYLE: Record<TeamColor, string> = {
  RED: "border-rose-500/40 text-rose-300",
  BLUE: "border-sky-500/40 text-sky-300",
};

/** Motivo pelo qual o admin ainda não pode iniciar (espelha as regras do servidor). */
export function startBlockReason(room: RoomState): string | null {
  const online = room.players.filter((p) => p.connected);
  if (online.length < 2) return "Precisa de pelo menos 2 jogadores conectados.";

  const notReady = online.filter((p) => !p.isReady);
  if (notReady.length > 0) return `Aguardando ficar pronto: ${notReady.map((p) => p.nickname).join(", ")}.`;

  if (room.config.mode === "2v2") {
    for (const team of TEAMS) {
      if (!online.some((p) => p.team === team)) return `${TEAM_NAME[team]} precisa de pelo menos 1 jogador conectado.`;
    }
  }
  return null;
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

function PlayerSlot({
  player,
  isMe,
  isAdmin,
  is2v2,
  onMove,
  onKick,
}: {
  player: Player;
  isMe: boolean;
  isAdmin: boolean;
  is2v2: boolean;
  onMove(team: TeamColor): void;
  onKick(): void;
}) {
  const status = !player.connected
    ? { text: "Reconectando...", cls: "text-amber-300" }
    : player.isReady
      ? { text: "Pronto", cls: "text-emerald-300" }
      : { text: "Aguardando", cls: "text-slate-400" };

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900 px-3 py-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate font-semibold">{player.nickname}</span>
          {isMe && <span className="text-xs text-slate-500">(você)</span>}
          {player.isAdmin && (
            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">ADMIN</span>
          )}
        </div>
        <p className={`text-xs ${status.cls}`}>{status.text}</p>
      </div>

      {isAdmin && (
        <div className="flex shrink-0 items-center gap-2">
          {is2v2 && player.team && (
            <select
              aria-label={`Time de ${player.nickname}`}
              value={player.team}
              onChange={(e) => onMove(e.target.value as TeamColor)}
              className="rounded bg-slate-800 px-2 py-1 text-xs"
            >
              {TEAMS.map((team) => (
                <option key={team} value={team}>
                  {TEAM_NAME[team]}
                </option>
              ))}
            </select>
          )}
          {!isMe && (
            <Button variant="danger" className="px-2 py-1 text-xs" onClick={onKick}>
              Kick
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function EmptySlot() {
  return (
    <div className="flex items-center rounded-lg border border-dashed border-slate-800 px-3 py-3 text-sm text-slate-600">
      Vaga vazia
    </div>
  );
}

export default function LobbyScreen(props: Props) {
  const { room, me, connected } = props;
  const is2v2 = room.config.mode === "2v2";
  const teamCapacity = Math.ceil(room.maxPlayers / 2);
  const blockReason = me.isAdmin ? startBlockReason(room) : null;

  const renderPlayer = (player: Player) => (
    <PlayerSlot
      key={player.id}
      player={player}
      isMe={player.id === me.id}
      isAdmin={me.isAdmin}
      is2v2={is2v2}
      onMove={(team) => props.onMovePlayer(player.id, team)}
      onKick={() => props.onKick(player.id)}
    />
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-5 py-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-slate-500">Lobby</p>
          <p className="text-lg font-semibold">
            {room.players.length} / {room.maxPlayers} jogadores
          </p>
        </div>
        <div className="flex items-center gap-2">
          {me.isAdmin ? (
            <span className="rounded-full bg-amber-500/20 px-3 py-1 text-xs font-bold text-amber-300">ADMIN ATIVO</span>
          ) : (
            <Button variant="ghost" onClick={props.onOpenAdmin} disabled={!connected}>
              Modo Admin
            </Button>
          )}
          <Button variant="danger" onClick={props.onLeave}>
            Sair da sala
          </Button>
        </div>
      </div>

      {props.flash && (
        <div role="alert" className="rounded-lg bg-rose-500/15 px-4 py-2 text-sm text-rose-200">
          {props.flash}
        </div>
      )}

      <Card title="Jogadores">
        {is2v2 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {TEAMS.map((team) => {
              const members = room.players.filter((p) => p.team === team);
              const canJoin = connected && me.team !== team && members.length < teamCapacity;
              return (
                <div key={team} className={`flex flex-col gap-3 rounded-xl border bg-slate-950/40 p-4 ${TEAM_STYLE[team]}`}>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold uppercase tracking-wider">
                      {TEAM_NAME[team]} <span className="text-slate-500">({members.length}/{teamCapacity})</span>
                    </h3>
                    {canJoin && (
                      <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => props.onSelectTeam(team)}>
                        Entrar
                      </Button>
                    )}
                  </div>
                  {Array.from({ length: teamCapacity }, (_, i) =>
                    members[i] ? renderPlayer(members[i]) : <EmptySlot key={`empty-${team}-${i}`} />,
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: room.maxPlayers }, (_, i) =>
              room.players[i] ? renderPlayer(room.players[i]) : <EmptySlot key={`empty-${i}`} />,
            )}
          </div>
        )}
      </Card>

      <ConfigPanel config={room.config} editable={me.isAdmin && connected} onChange={props.onUpdateConfig} />

      <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5 sm:flex-row sm:items-center sm:justify-between">
        <Button variant={me.isReady ? "ghost" : "success"} disabled={!connected} onClick={props.onToggleReady}>
          {me.isReady ? "Cancelar pronto" : "Pronto"}
        </Button>
        {me.isAdmin && (
          <div className="flex flex-col items-end gap-1">
            <Button onClick={props.onStartMatch} disabled={!connected || blockReason !== null}>
              Iniciar Partida
            </Button>
            {blockReason && <p className="max-w-xs text-right text-xs text-slate-400">{blockReason}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
