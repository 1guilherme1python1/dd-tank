import type { MatchOutcome } from "./auth.js";

// ---------------------------------------------------------------------------
// Níveis e XP. Funções puras: o servidor grava o XP, o cliente só mostra o resultado.
// ---------------------------------------------------------------------------

/** Nível inicial de toda conta. */
export const START_LEVEL = 1;

/** XP necessário para subir do `level` para `level + 1`. A curva cresce 50 XP por nível. */
export function xpRequiredForNextLevel(level: number): number {
  return 100 + (Math.max(1, level) - 1) * 50;
}

export interface LevelProgress {
  level: number;
  /** XP total acumulado (entrada). */
  totalXp: number;
  /** XP já ganho dentro do nível atual. */
  currentLevelXp: number;
  /** XP necessário para o próximo nível (tamanho da barra). */
  nextLevelXp: number;
  /** 0 a 100, inteiro. */
  progressPercent: number;
}

/** Nível e progresso a partir do XP total acumulado. Sempre começa no nível 1. */
export function computeLevelProgress(totalXp: number): LevelProgress {
  const xp = Math.max(0, Math.floor(totalXp));
  let level = START_LEVEL;
  let remaining = xp;
  let need = xpRequiredForNextLevel(level);
  while (remaining >= need) {
    remaining -= need;
    level += 1;
    need = xpRequiredForNextLevel(level);
  }
  return {
    level,
    totalXp: xp,
    currentLevelXp: remaining,
    nextLevelXp: need,
    progressPercent: Math.min(100, Math.floor((remaining * 100) / need)),
  };
}

const BASE_XP: Record<MatchOutcome, number> = { WIN: 100, DRAW: 60, LOSS: 35 };
const KILL_XP = 25;
const DAMAGE_XP_CAP = 40;
const DAMAGE_PER_XP = 60;
const MVP_XP = 30;

export interface MatchXpInput {
  outcome: MatchOutcome;
  kills: number;
  damageDealt: number;
  isMvp: boolean;
}

/** XP ganho numa partida: base pelo resultado, abates, dano (com teto) e bônus de MVP. */
export function calculateMatchXpReward(input: MatchXpInput): number {
  const kills = Math.max(0, Math.floor(input.kills));
  const damageXp = Math.min(DAMAGE_XP_CAP, Math.floor(Math.max(0, input.damageDealt) / DAMAGE_PER_XP));
  return BASE_XP[input.outcome] + kills * KILL_XP + damageXp + (input.isMvp ? MVP_XP : 0);
}

/** Progresso de um jogador numa partida: antes e depois da gravação, para animar a barra. */
export interface MatchProgressEntry {
  playerId: string;
  xpEarned: number;
  previousXp: number;
  newXp: number;
  previousLevel: number;
  newLevel: number;
}
