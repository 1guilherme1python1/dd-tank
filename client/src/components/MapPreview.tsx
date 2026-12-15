import { useEffect, useRef } from "react";
import { WORLD_HEIGHT, WORLD_WIDTH, generateTerrainMask, type MapId } from "@ddtank/shared";
import { SKY } from "../lib/arenaRenderer";
import { usePixelAssets } from "../lib/pixelAssets";

const GROUND: Record<MapId, string> = {
  meadow: "rgb(96,170,64)",
  canyon: "rgb(206,144,96)",
  islands: "rgb(122,146,98)",
  fortress: "rgb(132,128,118)",
  skyruins: "rgb(120,150,140)",
  volcano: "rgb(78,70,72)",
};

const PREVIEW_W = 320;
const PREVIEW_H = 180;

/**
 * Miniatura real do mapa: mesma máscara do servidor, pintada sobre o fundo pixel art do mapa (quando carregou)
 * ou sobre o céu temático.
 */
export default function MapPreview({ mapId }: { mapId: MapId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const assets = usePixelAssets();
  const bg = mapId === "meadow" ? assets.meadowBg : (assets.mapBgs[mapId] ?? null);

  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;

    if (bg) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bg, 0, 0, PREVIEW_W, PREVIEW_H);
    } else {
      const [top, bottom] = SKY[mapId];
      const sky = ctx.createLinearGradient(0, 0, 0, PREVIEW_H);
      sky.addColorStop(0, top);
      sky.addColorStop(1, bottom);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);
    }

    // Terreno: amostra a máscara lógica e desenha faixas verticais contínuas.
    const mask = generateTerrainMask(mapId);
    ctx.fillStyle = GROUND[mapId];
    for (let x = 0; x < PREVIEW_W; x++) {
      const wx = Math.floor(((x + 0.5) * WORLD_WIDTH) / PREVIEW_W);
      let runStart = -1;
      for (let y = 0; y <= PREVIEW_H; y++) {
        const solid =
          y < PREVIEW_H && mask[Math.floor(((y + 0.5) * WORLD_HEIGHT) / PREVIEW_H) * WORLD_WIDTH + wx] === 1;
        if (solid && runStart < 0) runStart = y;
        else if (!solid && runStart >= 0) {
          ctx.fillRect(x, runStart, 1, y - runStart);
          runStart = -1;
        }
      }
    }
  }, [mapId, bg]);

  return (
    <canvas
      ref={ref}
      width={PREVIEW_W}
      height={PREVIEW_H}
      aria-label="Prévia do mapa"
      className="block w-full"
    />
  );
}
