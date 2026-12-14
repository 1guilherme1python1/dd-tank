import {
  BLAST_RADIUS,
  PLAYER_RADIUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type MatchShotFiredPayload,
} from "@ddtank/shared";
import type { EffectsFrame, Fx, ShotAnim } from "./effects";

export const EXPLOSION_MS = 550;
export const SHAKE_MS = 200;
export const FLOAT_MS = 1000;
const SHAKE_AMOUNT = 8;

/** Tempo de vida de cada efeito temporário. */
function lifetime(fx: Fx): number {
  if (fx.kind === "explosion") return EXPLOSION_MS;
  if (fx.kind === "shake") return SHAKE_MS;
  return FLOAT_MS;
}

/**
 * Dirige a animação de um tiro: o projétil voa segundo o relógio do cliente
 * (performance.now) e, ao chegar no impacto, aplica o resultado do servidor
 * (cratera e jogadores). `flush` finaliza na hora, para quando outro evento
 * de partida chegar antes do fim da animação.
 */
export class ShotDirector {
  private shot: ShotAnim | null = null;
  private fx: Fx[] = [];
  private readonly apply: (payload: MatchShotFiredPayload) => void;

  constructor(apply: (payload: MatchShotFiredPayload) => void) {
    this.apply = apply;
  }

  /** Começa um tiro. Se outro ainda estava em voo, ele é finalizado antes. */
  start(payload: MatchShotFiredPayload, now: number): void {
    this.finish(now);
    this.shot = { payload, startedAt: now };
  }

  /** Finaliza o tiro pendente agora (impacto + efeitos). Não faz nada sem tiro. */
  flush(now: number = performance.now()): void {
    this.finish(now);
  }

  /** Descarta tudo sem aplicar nada (saída da arena). */
  cancel(): void {
    this.shot = null;
    this.fx = [];
  }

  /** Avança o relógio: aplica o impacto quando o voo termina e devolve o quadro de efeitos. */
  frame(now: number): EffectsFrame {
    if (this.shot && now - this.shot.startedAt >= this.shot.payload.flightDurationMs) {
      this.finish(now);
    }
    this.fx = this.fx.filter((fx) => now - fx.at < lifetime(fx));
    return { now, shot: this.shot, fx: this.fx };
  }

  private finish(now: number): void {
    const shot = this.shot;
    if (!shot) return;
    this.shot = null;
    this.apply(shot.payload);
    this.spawnEffects(shot.payload, now);
  }

  private spawnEffects(payload: MatchShotFiredPayload, now: number): void {
    const { impact, damages, playersAfter } = payload;

    if (impact.type !== "OUT_OF_BOUNDS") {
      this.fx.push({ kind: "explosion", x: impact.x, y: impact.y, radius: BLAST_RADIUS, at: now });
      this.fx.push({ kind: "shake", amount: SHAKE_AMOUNT, at: now });
    }

    for (const hit of damages) {
      const player = playersAfter.find((p) => p.playerId === hit.playerId);
      if (!player) continue;
      // Textos acima do jogador; quem caiu do mapa tem a posição clampeada para continuar visível.
      const x = Math.min(WORLD_WIDTH - 40, Math.max(40, player.x));
      let y = Math.min(WORLD_HEIGHT - 40, Math.max(40, player.y - PLAYER_RADIUS - 28));
      const push = (text: string, color: string) => {
        this.fx.push({ kind: "float", x, y, text, color, at: now });
        y -= 24;
      };

      if (hit.amount > 0) push(`-${hit.amount}`, "#fca5a5");
      if (hit.fellOut) push("ABISMO!", "#c4b5fd");
      else if (hit.killed) push("ELIMINADO!", "#f87171");
    }
  }
}
