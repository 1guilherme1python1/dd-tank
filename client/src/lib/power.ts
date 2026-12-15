import { MAX_POWER, MIN_POWER } from "@ddtank/shared";

/** Começo mais lento da subida: toque rápido cai entre 2 e 6 de força. */
const SLOW_START_MS = 150;
/** Unidades de força por segundo nos primeiros SLOW_START_MS. */
const SLOW_START_RATE = 20;
/** Unidades de força por segundo no resto da subida (≈ 3.3 s de 0 a 100). */
const CHARGE_RATE = 30;

/** Força ao fim do começo lento. */
const SLOW_START_POWER = (SLOW_START_RATE * SLOW_START_MS) / 1000;
/** Tempo de uma subida (0 → 100) ou descida (100 → 0) da barra de força. */
export const CHARGE_ONE_WAY_MS = SLOW_START_MS + ((MAX_POWER - SLOW_START_POWER) / CHARGE_RATE) * 1000;

/** Força da subida em `ms` (0 ≤ ms ≤ CHARGE_ONE_WAY_MS), sem arredondar. Começa em 0 e chega a 100. */
function riseAt(ms: number): number {
  if (ms <= SLOW_START_MS) return (SLOW_START_RATE * ms) / 1000;
  return SLOW_START_POWER + (CHARGE_RATE * (ms - SLOW_START_MS)) / 1000;
}

/**
 * Força da barra de carga `elapsedMs` depois de começar a segurar.
 * Oscila 0 → 100 → 0 com a mesma cadência (ida e volta), com piso em MIN_POWER.
 */
export function chargePower(elapsedMs: number): number {
  const cycle = CHARGE_ONE_WAY_MS * 2;
  const t = Math.max(0, elapsedMs) % cycle;
  const raw = t <= CHARGE_ONE_WAY_MS ? riseAt(t) : riseAt(cycle - t);
  return Math.min(MAX_POWER, Math.max(MIN_POWER, Math.round(raw)));
}
