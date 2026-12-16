import type { ResolvedProjectile } from "@ddtank/shared";

/** Um projétil em voo. startedAt usa performance.now() do cliente (já com o atraso de lançamento). */
export interface ShotAnim {
  shooterId: string;
  projectile: ResolvedProjectile;
  startedAt: number;
  /** Munição do Power: maior, com rastro de fogo. */
  power: boolean;
}

/**
 * Efeitos temporários. `at` usa performance.now(). Um efeito com `at` no futuro (partículas
 * escalonadas) fica invisível até chegar a hora: quem desenha confere a idade antes.
 */
export type Fx =
  /** Clarão e fumaça na boca do canhão. dx/dy é a direção unitária do disparo. */
  | { kind: "muzzle"; x: number; y: number; dx: number; dy: number; at: number }
  /** Flash branco do epicentro. */
  | { kind: "flash"; x: number; y: number; at: number }
  /** Bola de fogo em camadas. radius já inclui o fator do tiro boosted. */
  | { kind: "fireball"; x: number; y: number; radius: number; at: number }
  /** Onda de choque fina até o raio de dano. */
  | { kind: "shockwave"; x: number; y: number; radius: number; at: number }
  /** Fragmento de terreno com gravidade. vx/vy em px/s a partir de (x, y). */
  | { kind: "debris"; x: number; y: number; vx: number; vy: number; size: number; color: string; at: number }
  /** Nuvem de fumaça que sobe. */
  | { kind: "smoke"; x: number; y: number; r: number; at: number }
  /** Faísca com gravidade (explosão). */
  | { kind: "ember"; x: number; y: number; vx: number; vy: number; color: string; at: number }
  /** Texto flutuante. critical: tamanho maior (dano boosted, eliminação, abismo). */
  | { kind: "float"; x: number; y: number; text: string; color: string; critical?: boolean; at: number }
  /** Tremor de tela. ms é a duração. */
  | { kind: "shake"; amount: number; ms: number; at: number }
  /** Flash de dano sobre o personagem atingido. */
  | { kind: "hit"; playerId: string; color: string; at: number }
  /** Anel/flash ciano do avião, na partida e na chegada. Sem dano. */
  | { kind: "ring"; x: number; y: number; color: string; at: number }
  /** Partícula da cura: sobe e se apaga. dx/dy é o deslocamento total. */
  | { kind: "spark"; x: number; y: number; dx: number; dy: number; color: string; at: number };

/** Quadro de efeitos passado ao renderizador. */
export interface EffectsFrame {
  now: number;
  /** Projéteis já lançados e ainda em voo (0, 1 ou 2 por tiro). */
  shots: ShotAnim[];
  fx: Fx[];
}
