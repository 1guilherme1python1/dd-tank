import type { GameMode, MapId, MatchEndedPayload, MatchOutcome } from "@ddtank/shared";
import type { AppRepository, MatchParticipantRecord, MatchRecord } from "../db/types.js";

export interface FinishedMatchInput {
  /** Id gerado ao iniciar a partida. Mesmo id = mesma partida (a gravação é idempotente). */
  matchId: string;
  mode: GameMode;
  mapId: MapId;
  turnsCount: number;
  finishedAt: Date;
  ended: MatchEndedPayload;
}

/** Resultado de cada jogador: vitória, derrota ou empate, conforme o vencedor da partida. */
function outcomeFor(input: FinishedMatchInput, stat: { playerId: string; team: MatchParticipantRecord["team"] }): MatchOutcome {
  const { winner } = input.ended;
  if (winner.type === "DRAW") return "DRAW";
  if (winner.type === "TEAM") return stat.team === winner.team ? "WIN" : "LOSS";
  return stat.playerId === winner.playerId ? "WIN" : "LOSS";
}

/** Monta o registro que vai para o banco. Pura: não toca em I/O. */
export function buildMatchRecord(input: FinishedMatchInput): MatchRecord {
  const { ended } = input;
  const winner = ended.winner;
  const participants: MatchParticipantRecord[] = ended.stats.map((s) => ({
    userId: s.playerId,
    nickname: s.nickname,
    team: s.team,
    outcome: outcomeFor(input, s),
    damageDealt: s.damageDealt,
    kills: s.kills,
    shotsFired: s.shotsFired,
    shotsHit: s.shotsHit,
    itemsUsed: s.itemsUsed,
    survived: s.survived,
    isMvp: s.playerId === ended.mvpPlayerId,
  }));

  return {
    id: input.matchId,
    mapId: input.mapId,
    mode: input.mode,
    winnerType: winner.type,
    winnerTeam: winner.type === "TEAM" ? winner.team : null,
    winnerUserId: winner.type === "PLAYER" ? winner.playerId : null,
    mvpUserId: ended.mvpPlayerId,
    turnsCount: input.turnsCount,
    finishedAt: input.finishedAt.toISOString(),
    participants,
  };
}

/** Grava a partida finalizada. true se gravou agora; false se essa partida já estava no banco. */
export function saveFinishedMatch(repo: AppRepository, input: FinishedMatchInput): Promise<boolean> {
  return repo.saveMatch(buildMatchRecord(input));
}
