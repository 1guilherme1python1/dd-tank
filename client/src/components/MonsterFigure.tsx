import { useEffect, useRef } from "react";
import { MONSTERS, type MonsterId } from "@ddtank/shared";
import { drawMonster } from "../lib/monsters";

export default function MonsterFigure({ id }: { id: MonsterId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current?.getContext("2d");
    if (!c) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0,
      last = -Infinity;
    const animate = (time: number) => {
      if (time - last >= 32) {
        last = time;
        c.resetTransform();
        c.clearRect(0, 0, 400, 320);
        c.translate(200, 300);
        c.scale(2, 2);
        drawMonster(c, id, time);
      }
      if (!reduced) frame = requestAnimationFrame(animate);
    };
    animate(0);
    return () => cancelAnimationFrame(frame);
  }, [id]);
  return (
    <canvas
      ref={ref}
      aria-label={MONSTERS[id].name}
      className="relative min-w-0 object-contain"
      width={400}
      height={320}
      style={{ width: id === "kraken" ? 200 : id === "bud" ? 178 : "49%" }}
    />
  );
}
