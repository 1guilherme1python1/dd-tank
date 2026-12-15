import type { MatchHistoryEntry, PlayerProfileStats, TeamColor } from "@ddtank/shared";
import type { MatchRecord, PlayerTotals } from "./types.js";

/** Uma casa decimal, em porcentagem. Divisão por zero vira 0. */
export function percent(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.round((part * 1000) / whole) / 10;
}

/** Transforma contagens em estatística pública. Taxa de vitória sobre partidas jogadas. */
export function toProfileStats(t: PlayerTotals): PlayerProfileStats {
  return {
    userId: t.userId,
    username: t.username,
    displayName: t.displayName,
    xp: t.xp,
    level: t.level,
    matchesPlayed: t.matchesPlayed,
    wins: t.wins,
    losses: t.losses,
    draws: t.draws,
    winRate: percent(t.wins, t.matchesPlayed),
    totalKills: t.totalKills,
    totalDamage: t.totalDamage,
    mvpCount: t.mvpCount,
    accuracy: percent(t.shotsHit, t.shotsFired),
  };
}

/** Ranking: vitórias, nível, XP, abates, dano. Empate restante por id (ordem estável). */
export function compareLeaderboard(a: PlayerProfileStats, b: PlayerProfileStats): number {
  return (
    b.wins - a.wins ||
    b.level - a.level ||
    b.xp - a.xp ||
    b.totalKills - a.totalKills ||
    b.totalDamage - a.totalDamage ||
    a.userId.localeCompare(b.userId)
  );
}

const TEAM_NAMES: Record<TeamColor, string> = { RED: "Equipe Vermelha", BLUE: "Equipe Azul" };

/** Texto do vencedor para o histórico. */
export function winnerLabelFor(record: MatchRecord): string {
  if (record.winnerType === "DRAW") return "Empate";
  if (record.winnerType === "TEAM" && record.winnerTeam) return TEAM_NAMES[record.winnerTeam];
  const winner = record.participants.find((p) => p.userId === record.winnerUserId);
  return winner?.nickname ?? "Vencedor desconhecido";
}

/** Converte a partida gravada no formato que o cliente mostra. */
export function toHistoryEntry(record: MatchRecord): MatchHistoryEntry {
  const mvp = record.participants.find((p) => p.isMvp) ?? null;
  return {
    id: record.id,
    mapId: record.mapId,
    mode: record.mode,
    winnerType: record.winnerType,
    winnerTeam: record.winnerTeam,
    winnerLabel: winnerLabelFor(record),
    mvpName: mvp?.nickname ?? null,
    turnsCount: record.turnsCount,
    finishedAt: record.finishedAt,
    participants: record.participants.map((p) => ({
      userId: p.userId,
      nickname: p.nickname,
      team: p.team,
      outcome: p.outcome,
      damageDealt: p.damageDealt,
      kills: p.kills,
      isMvp: p.isMvp,
      xpEarned: p.xpEarned,
    })),
  };
}
