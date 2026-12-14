import type { MatchShotFiredPayload } from "@ddtank/shared";

/** Tiro em voo. startedAt usa performance.now() do cliente. */
export interface ShotAnim {
  payload: MatchShotFiredPayload;
  startedAt: number;
}

/** Efeitos temporários. `at` usa performance.now(). */
export type Fx =
  | { kind: "explosion"; x: number; y: number; radius: number; at: number }
  | { kind: "float"; x: number; y: number; text: string; color: string; at: number }
  | { kind: "shake"; amount: number; at: number };

/** Quadro de efeitos passado ao renderizador. */
export interface EffectsFrame {
  now: number;
  shot: ShotAnim | null;
  fx: Fx[];
}
