import { useEffect, useRef } from "react";
import type { MapId } from "@ddtank/shared";
import { SCENERY, usePixelAssets } from "../lib/pixelAssets";
import { createTerrainLayer } from "../lib/terrainLayer";

/** A prévia usa a mesma pintura e a mesma máscara da partida. */
export default function MapPreview({ mapId }: { mapId: MapId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const assets = usePixelAssets();
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const layer = createTerrainLayer(mapId, []);
    ctx.clearRect(0, 0, 480, 270);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(layer.canvas, 0, 0, 480, 270);
  }, [mapId, assets.version]);
  return (
    <canvas
      ref={ref}
      width={480}
      height={270}
      aria-label="Prévia do mapa"
      className="block w-full bg-cover bg-center"
      style={{ backgroundImage: "url(" + SCENERY[mapId] + ")" }}
    />
  );
}
