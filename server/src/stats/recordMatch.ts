import {
  calculateMatchXpReward,
  type GameMode,
  type MapId,
  type MatchOutcome,
  type MatchResultData,
} from "@ddtank/shared";
import type { AppRepository, MatchParticipantRecord, MatchRecord, MatchSaveResult } from "../db/types.js";

export interface FinishedMatchInput {
  /** Id gerado ao iniciar a partida. Mesmo id = mesma partida (a gravação é idempotente). */
  matchId: string;
  mode: GameMode;
  mapId: MapId;
  turnsCount: number;
  finishedAt: Date;
  ended: MatchResultData;
}

/** Resultado de cada jogador: vitória, derrota ou empate, conforme o vencedor da partida. */
function outcomeFor(input: FinishedMatchInput, stat: { playerId: string; team: MatchParticipantRecord["team"] }): MatchOutcome {
  const { winner } = input.ended;
  if (winner.type === "DRAW") return "DRAW";
  if (winner.type === "TEAM") return stat.team === winner.team ? "WIN" : "LOSS";
  return stat.playerId === winner.playerId ? "WIN" : "LOSS";
}

/** Monta o registro que vai para o banco, com o XP de cada jogador. Pura: não toca em I/O. */
export function buildMatchRecord(input: FinishedMatchInput): MatchRecord {
  const { ended } = input;
  const winner = ended.winner;
  const participants: MatchParticipantRecord[] = ended.stats.map((s) => {
    const outcome = outcomeFor(input, s);
    const isMvp = s.playerId === ended.mvpPlayerId;
    return {
      userId: s.playerId,
      nickname: s.nickname,
      team: s.team,
      outcome,
      damageDealt: s.damageDealt,
      kills: s.kills,
      shotsFired: s.shotsFired,
      shotsHit: s.shotsHit,
      itemsUsed: s.itemsUsed,
      survived: s.survived,
      isMvp,
      xpEarned: calculateMatchXpReward({ outcome, kills: s.kills, damageDealt: s.damageDealt, isMvp }),
    };
  });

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

/**
 * Grava a partida e soma o XP dos jogadores, numa transação só. `saved: false` se essa partida já
 * estava no banco (nada é somado de novo).
 */
export function saveFinishedMatch(repo: AppRepository, input: FinishedMatchInput): Promise<MatchSaveResult> {
  return repo.saveMatch(buildMatchRecord(input));
}
