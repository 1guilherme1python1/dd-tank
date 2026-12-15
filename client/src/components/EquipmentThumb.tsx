import { useEffect, useRef } from "react";
import type { EquipmentItem } from "@ddtank/shared";
import { pirateRenderer } from "../lib/pirate";

// Reduz a arte das peças com suavização, preservando os detalhes em telas pequenas.
export default function EquipmentThumb({ item, size = 38 }: { item: EquipmentItem; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pixels = Math.round(size * (window.devicePixelRatio || 1));
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const art = document.createElement("canvas");
    art.width = art.height = Math.max(192, pixels);
    const source = art.getContext("2d");
    if (!source) return;
    pirateRenderer(source, "pirate", { [item.slot]: item.id }).icon(item.slot);
    ctx.clearRect(0, 0, pixels, pixels);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(art, 0, 0, pixels, pixels);
  }, [item, pixels]);
  return (
    <canvas
      ref={ref}
      width={pixels}
      height={pixels}
      aria-hidden="true"
      style={{ width: size, height: size, imageRendering: "auto" }}
    />
  );
}
