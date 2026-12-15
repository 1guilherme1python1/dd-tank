import { useEffect, useRef } from "react";
import type { AvatarId, EquippedLoadout } from "@ddtank/shared";
import { pirateRenderer } from "../lib/pirate";

export default function PirateFigure({
  id,
  height,
  portrait = false,
  equipped,
  still = false,
}: {
  id: AvatarId;
  equipped?: EquippedLoadout;
  still?: boolean;
  height: number;
  portrait?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx || !canvas) return;
    const renderer = pirateRenderer(ctx, id, equipped);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let last = -Infinity;
    const tick = (time: number) => {
      if (time - last >= 1000 / 30 - 1) {
        last = time;
        ctx.resetTransform();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const scale = canvas.height / (portrait ? 110 : 200);
        ctx.scale(scale, scale);
        ctx.translate(portrait ? -130 : -94, portrait ? -119 : -112);
        renderer.draw(time, { portrait, empty: !equipped?.weapon });
      }
      if (!portrait && !still && !reduced) frame = requestAnimationFrame(tick);
    };
    tick(0);
    return () => cancelAnimationFrame(frame);
  }, [id, portrait, equipped, still]);
  return (
    <canvas
      ref={ref}
      width={portrait ? 220 : 360}
      height={portrait ? 220 : 400}
      className="relative z-[1] block max-w-full object-contain"
      aria-label="Pirata"
      style={{ height, width: portrait ? height : height * 0.9 }}
    />
  );
}
