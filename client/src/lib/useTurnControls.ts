import { useEffect, useRef } from "react";
import { MAX_AIM_ANGLE, MIN_AIM_ANGLE, type Facing } from "@ddtank/shared";

interface Options {
  /** Verdadeiro só na vez do jogador local, em fase de mira e vivo. */
  enabled: boolean;
  /** Ângulo atual confirmado pelo servidor. */
  aimAngle: number;
  move(direction: Facing): Promise<string | null>;
  aim(angle: number): Promise<string | null>;
  pass(): Promise<string | null>;
  /** Avisa quando W/S começam ou param de ser segurados. */
  onAimHold(held: boolean): void;
  onError(message: string): void;
}

export interface TurnControls {
  /** Mira mais recente enviada (ou confirmada), inclusive a que ainda não voltou do servidor. */
  getAimAngle(): number;
}

const KEYS = {
  left: ["arrowleft", "a"],
  right: ["arrowright", "d"],
  up: ["arrowup", "w"],
  down: ["arrowdown", "s"],
} as const;

/** Intervalo entre envios enquanto a tecla está pressionada (acima do mínimo de 35 ms do servidor). */
const TICK_MS = 45;

/** Teclado do turno: A/D (ou setas) andam, W/S (ou setas) mudam a mira, P passa a vez. */
export function useTurnControls({ enabled, aimAngle, move, aim, pass, onAimHold, onError }: Options): TurnControls {
  const latest = useRef({ move, aim, pass, onAimHold, onError });
  const angleRef = useRef(aimAngle);

  useEffect(() => {
    latest.current = { move, aim, pass, onAimHold, onError };
  });

  useEffect(() => {
    angleRef.current = aimAngle;
  }, [aimAngle]);

  useEffect(() => {
    if (!enabled) return;

    const held = { left: false, right: false, up: false, down: false };
    let aimHeld = false;
    const report = (pending: Promise<string | null>) => {
      void pending.then((message) => {
        // Passos rápidos demais são normais ao segurar a tecla: não polui a tela.
        if (message && !/rápido/.test(message)) latest.current.onError(message);
      });
    };

    const setKey = (key: string, value: boolean): boolean => {
      for (const name of Object.keys(KEYS) as (keyof typeof KEYS)[]) {
        if ((KEYS[name] as readonly string[]).includes(key)) {
          held[name] = value;
          return true;
        }
      }
      return false;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (setKey(key, true)) {
        if (key.startsWith("arrow")) event.preventDefault();
        return;
      }
      if (key === "p" && !event.repeat) report(latest.current.pass());
    };
    const onKeyUp = (event: KeyboardEvent) => {
      setKey(event.key.toLowerCase(), false);
    };
    const release = () => {
      held.left = held.right = held.up = held.down = false;
    };

    const timer = window.setInterval(() => {
      if (held.left !== held.right) report(latest.current.move(held.left ? "left" : "right"));

      const aimingNow = held.up !== held.down;
      if (aimingNow !== aimHeld) {
        aimHeld = aimingNow;
        latest.current.onAimHold(aimingNow);
      }
      if (aimingNow) {
        const next = Math.min(MAX_AIM_ANGLE, Math.max(MIN_AIM_ANGLE, angleRef.current + (held.up ? 1 : -1)));
        if (next !== angleRef.current) {
          angleRef.current = next;
          report(latest.current.aim(next));
        }
      }
    }, TICK_MS);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", release);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", release);
      if (aimHeld) latest.current.onAimHold(false);
    };
  }, [enabled]);

  return { getAimAngle: () => angleRef.current };
}
