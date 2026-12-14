import { useCallback, useEffect, useRef, useState } from "react";
import type { FireShotPayload } from "@ddtank/shared";
import { chargePower } from "./power";
import { startPowerCharge, stopPowerCharge, updatePowerCharge } from "./soundEngine";

interface Options {
  /** Verdadeiro só na vez do jogador local, em fase de mira e vivo. */
  enabled: boolean;
  getAimAngle(): number;
  fire(payload: FireShotPayload): Promise<string | null>;
  /** Chamado quando o servidor aceita o tiro. */
  onFired(power: number): void;
  onError(message: string): void;
}

export interface PowerCharge {
  /** performance.now() do início da carga, ou null se não está carregando. */
  startedAt: number | null;
  /** Começa a carregar (Space ou botão). Ignorado fora da vez. */
  start(): void;
  /** Solta a carga e atira com a força atual. */
  release(): void;
}

/**
 * Carga de força do tiro. Espaço (ou o botão "Segurar para Atirar") começa,
 * soltar atira. Blur da janela ou fim da vez cancelam sem atirar.
 */
export function usePowerCharge(options: Options): PowerCharge {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const startRef = useRef<number | null>(null);
  const latest = useRef(options);

  useEffect(() => {
    latest.current = options;
  });

  const start = useCallback(() => {
    if (!latest.current.enabled || startRef.current !== null) return;
    const now = performance.now();
    startRef.current = now;
    setStartedAt(now);
    startPowerCharge();
  }, []);

  const cancel = useCallback(() => {
    // Sempre silencia o zumbido, mesmo sem carga ativa: cancelar é idempotente.
    stopPowerCharge();
    if (startRef.current === null) return;
    startRef.current = null;
    setStartedAt(null);
  }, []);

  // Som da carga acompanha a força enquanto o botão/tecla estiver segurado.
  useEffect(() => {
    if (startedAt === null) return;
    let frame = 0;
    const tick = () => {
      updatePowerCharge(chargePower(performance.now() - startedAt));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [startedAt]);

  // Ao desmontar a arena, o zumbido não pode continuar.
  useEffect(() => () => stopPowerCharge(), []);

  const release = useCallback(() => {
    const started = startRef.current;
    if (started === null) return;
    cancel();

    const power = chargePower(performance.now() - started);
    const { fire, getAimAngle, onFired, onError } = latest.current;
    void fire({ power, angle: getAimAngle() }).then((message) => {
      if (message) onError(message);
      else onFired(power);
    });
  }, [cancel]);

  // Fim da vez (tempo, passe, fim de partida) cancela a carga em andamento.
  useEffect(() => {
    if (!options.enabled) cancel();
  }, [options.enabled, cancel]);

  useEffect(() => {
    if (!options.enabled) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      // Evita rolar a página e acionar botões focados com a barra de espaço.
      event.preventDefault();
      if (!event.repeat) start();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      event.preventDefault();
      release();
    };
    const onPointerUp = () => release();
    const onPointerCancel = () => cancel();

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("blur", cancel);
    };
  }, [options.enabled, start, release, cancel]);

  return { startedAt, start, release };
}
