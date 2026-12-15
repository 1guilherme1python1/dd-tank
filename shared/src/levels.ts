import type { PlayerProfileStats } from "./auth.js";

export const MAX_LEVEL = 60;
export const XP_REWARDS = { win: 100, loss: 50, draw: 75, kill: 10, mvp: 20 } as const;

// Custo do próximo nível: 100 XP no primeiro e mais 20 a cada nível.
export function xpForLevel(level: number): number {
  const steps = Math.min(MAX_LEVEL, Math.max(1, Math.floor(level))) - 1;
  return steps * 100 + 10 * steps * (steps - 1);
}

export const MAX_XP = xpForLevel(MAX_LEVEL);

// O histórico persistido é a fonte do XP. Inclui partidas anteriores sem migrar contas.
export function experienceFor(
  stats: Pick<PlayerProfileStats, "wins" | "losses" | "draws" | "totalKills" | "mvpCount">,
): number {
  const r = XP_REWARDS;
  return Math.min(
    MAX_XP,
    stats.wins * r.win +
      stats.losses * r.loss +
      stats.draws * r.draw +
      stats.totalKills * r.kill +
      stats.mvpCount * r.mvp,
  );
}

export function levelProgress(xp = 0) {
  const total = Math.min(MAX_XP, Math.max(0, Math.floor(xp)));
  let level = 1;
  while (level < MAX_LEVEL && total >= xpForLevel(level + 1)) level++;
  const floor = xpForLevel(level);
  const current = total - floor;
  const required = xpForLevel(level + 1) - floor;
  return { level, total, current, required, percent: required ? (100 * current) / required : 100 };
}
