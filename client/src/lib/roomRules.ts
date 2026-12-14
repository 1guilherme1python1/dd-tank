import type { Player, RoomState, TeamColor } from "@ddtank/shared";

const TEAMS: TeamColor[] = ["RED", "BLUE"];
const TEAM_NAME: Record<TeamColor, string> = { RED: "Time Vermelho", BLUE: "Time Azul" };

const COUNT_REASON = "Precisa de pelo menos 2 jogadores conectados.";

/** No 2v2, cada time precisa de pelo menos 1 jogador conectado. Espelha o servidor. */
function teamsReason(room: RoomState, online: readonly Player[]): string | null {
  if (room.config.mode !== "2v2") return null;
  for (const team of TEAMS) {
    if (!online.some((p) => p.team === team)) return `${TEAM_NAME[team]} precisa de pelo menos 1 jogador conectado.`;
  }
  return null;
}

/** Motivo pelo qual o admin ainda não pode iniciar a partida (espelha as regras do servidor). */
export function startBlockReason(room: RoomState): string | null {
  const online = room.players.filter((p) => p.connected);
  if (online.length < 2) return COUNT_REASON;

  const notReady = online.filter((p) => !p.isReady);
  if (notReady.length > 0) return `Aguardando ficar pronto: ${notReady.map((p) => p.nickname).join(", ")}.`;

  return teamsReason(room, online);
}

/** Motivo pelo qual a revanche está bloqueada. Não exige "pronto": só quantidade e times. */
export function rematchBlockReason(room: RoomState): string | null {
  const online = room.players.filter((p) => p.connected);
  if (online.length < 2) return COUNT_REASON;
  return teamsReason(room, online);
}
