import { CONTROL_TICK_MS, directionForKey } from "./directionKeys";
import { useEffect, useRef } from "react";
import { clampAimToBounds, type AimBounds, type Facing, type ItemId } from "@ddtank/shared";
import { itemForKey } from "./itemKeys";

interface Options {
  /** Verdadeiro só na vez do jogador local, em fase de mira e vivo. */
  enabled: boolean;
  /** Ângulo atual confirmado pelo servidor. */
  aimAngle: number;
  /** Cone de mira do personagem (depende da inclinação do terreno). */
  aimBounds: AimBounds;
  move(direction: Facing): Promise<string | null>;
  aim(angle: number): Promise<string | null>;
  pass(): Promise<string | null>;
  /** Teclas 1 a 4: arma o modificador ou usa o Kit Médico. */
  toggleItem(id: ItemId): Promise<string | null>;
  /** Tecla B: arma o Power com o medalhão cheio. */
  activatePower(): Promise<string | null>;
  /** Avisa quando W/S começam ou param de ser segurados. */
  onAimHold(held: boolean): void;
  /** Mostra o passo de mira na tela na hora, antes da confirmação do servidor. */
  onLocalAim(angle: number): void;
  onError(message: string): void;
}

export interface TurnControls {
  holdMove(direction: Facing | null): void;
  /** Mira mais recente enviada (ou confirmada), inclusive a que ainda não voltou do servidor. */
  getAimAngle(): number;
}

/** Campo de texto: teclas de atalho não devem disparar ações do jogo. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;
}

/** Teclado do turno: A/D (ou setas) andam, W/S (ou setas) mudam a mira, P passa a vez, 1-6 usam itens. */
export function useTurnControls({
  enabled,
  aimAngle,
  aimBounds,
  move,
  aim,
  pass,
  toggleItem,
  activatePower,
  onAimHold,
  onLocalAim,
  onError,
}: Options): TurnControls {
  const latest = useRef({ move, aim, pass, toggleItem, activatePower, onAimHold, onLocalAim, onError, aimBounds });
  const angleRef = useRef(aimAngle);
  const pointer = useRef<Facing | null>(null);
  const nextMove = useRef(0);

  function step(direction: Facing) {
    nextMove.current = performance.now() + CONTROL_TICK_MS;
    void latest.current.move(direction).then((message) => {
      if (message && !/rápido/.test(message)) latest.current.onError(message);
    });
  }

  function holdMove(direction: Facing | null) {
    pointer.current = enabled ? direction : null;
    if (enabled && direction) step(direction);
  }

  useEffect(() => {
    latest.current = { move, aim, pass, toggleItem, activatePower, onAimHold, onLocalAim, onError, aimBounds };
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
      const direction = directionForKey(key);
      if (!direction) return false;
      if (value && !held[direction] && (direction === "left" || direction === "right")) {
        if (!held.left && !held.right && !pointer.current) step(direction);
      }
      held[direction] = value;
      return true;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (setKey(key, true)) {
        if (key.startsWith("arrow")) event.preventDefault();
        return;
      }
      if (key === "p" && !event.repeat) {
        report(latest.current.pass());
        return;
      }
      if (key === "b" && !event.repeat && !isTypingTarget(event.target)) {
        report(latest.current.activatePower());
        return;
      }
      // 1–8 (combate) e Z X C V (táticos) usam itens. Não com Ctrl/Alt/Meta (Ctrl+C etc.) nem em campo de texto.
      const item = itemForKey(key);
      const withModifier = event.ctrlKey || event.altKey || event.metaKey;
      if (item && !event.repeat && !withModifier && !isTypingTarget(event.target)) {
        report(latest.current.toggleItem(item));
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      setKey(event.key.toLowerCase(), false);
    };
    const release = () => {
      pointer.current = null;
      held.left = held.right = held.up = held.down = false;
    };

    const timer = window.setInterval(() => {
      const left = held.left || pointer.current === "left";
      const right = held.right || pointer.current === "right";
      if (left !== right && performance.now() >= nextMove.current) report(latest.current.move(left ? "left" : "right"));

      const aimingNow = held.up !== held.down;
      if (aimingNow !== aimHeld) {
        aimHeld = aimingNow;
        latest.current.onAimHold(aimingNow);
      }
      if (aimingNow) {
        // Mesmo clamp do servidor. Sem flags de envio pendente: cada tique manda o passo, e o servidor
        // responde com o estado. Walk e mira são canais separados (move e aim não se bloqueiam).
        const next = clampAimToBounds(angleRef.current + (held.up ? 1 : -1), latest.current.aimBounds);
        if (next !== angleRef.current) {
          angleRef.current = next;
          latest.current.onLocalAim(next);
          report(latest.current.aim(next));
        }
      }
    }, CONTROL_TICK_MS);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", release);
    return () => {
      release();
      window.clearInterval(timer);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", release);
      if (aimHeld) latest.current.onAimHold(false);
    };
  }, [enabled]);

  return { holdMove, getAimAngle: () => angleRef.current };
}
