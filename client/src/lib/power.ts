import { MAX_POWER, MIN_POWER } from "@ddtank/shared";

/** Tempo de uma subida (0 → 100) ou descida (100 → 0) da barra de força. */
export const CHARGE_ONE_WAY_MS = 1400;

/**
 * Força da barra de carga `elapsedMs` depois de começar a segurar.
 * Oscila 0 → 100 → 0 de forma linear, com piso em MIN_POWER.
 */
export function chargePower(elapsedMs: number): number {
  const phase = (Math.max(0, elapsedMs) % (CHARGE_ONE_WAY_MS * 2)) / CHARGE_ONE_WAY_MS; // 0..2
  const ratio = phase <= 1 ? phase : 2 - phase;
  return Math.min(MAX_POWER, Math.max(MIN_POWER, Math.round(ratio * MAX_POWER)));
}
