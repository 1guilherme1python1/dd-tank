import { useLayoutEffect, useState, type RefObject } from "react";

/** Largura e altura lógicas do palco da arena (16:9). Todo o HUD é desenhado nessa escala. */
export const STAGE_WIDTH = 1600;
export const STAGE_HEIGHT = 900;

function initialScale(): number {
  if (typeof window === "undefined") return 1;
  return Math.min(window.innerWidth, (window.innerHeight * 16) / 9) / STAGE_WIDTH;
}

/**
 * Fator de escala do palco lógico 1600×900 dentro do elemento medido.
 * O palco tem proporção fixa, então a escala é só a largura real dividida pela largura lógica.
 */
export function useStageScale(ref: RefObject<HTMLElement | null>): number {
  const [scale, setScale] = useState(initialScale);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setScale(el.getBoundingClientRect().width / STAGE_WIDTH);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return scale;
}
