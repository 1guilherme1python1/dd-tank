import { useEffect, useRef, useState } from "react";
import { WORLD_HEIGHT, WORLD_WIDTH, type MatchState } from "@ddtank/shared";
import { SKY } from "../lib/arenaRenderer";
import type { TerrainLayer } from "../lib/terrainLayer";

/** Resolução real de pixel art do minimapa. É ampliada pelo CSS sem suavização. */
const W = 120;
const H = 68;
const INK = "#1a0d06";

interface Props {
  state: MatchState;
  layer: TerrainLayer;
  localPlayerId: string | null;
}

/** Mistura duas cores hexadecimais (#rrggbb) por t em [0, 1]. */
function lerpHex(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/**
 * Minimapa em pixel art: céu em faixas do mapa, o terreno reamostrado em baixa resolução,
 * e um bloco 4×4 por jogador vivo. O jogador local ganha um quadro branco que pisca.
 */
export default function MiniMap({ state, layer, localPlayerId }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Só para o quadro do jogador local piscar: repinta a cada 400 ms.
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setBlink((b) => !b), 400);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    // Céu em faixas de 4 px, do topo ao chão, na cor do mapa.
    const [top, bottom] = SKY[state.mapId];
    for (let y = 0; y < H; y += 4) {
      ctx.fillStyle = lerpHex(top, bottom, y / H);
      ctx.fillRect(0, y, W, 4);
    }
    ctx.drawImage(layer.canvas, 0, 0, WORLD_WIDTH, WORLD_HEIGHT, 0, 0, W, H);

    const viewer = state.players.find((q) => q.playerId === localPlayerId) ?? null;
    for (const p of state.players) {
      if (!p.alive) continue;
      // Invisível some do minimapa para inimigos (o próprio jogador e aliados continuam vendo).
      const friendly =
        viewer !== null && (p.playerId === viewer.playerId || (viewer.team !== null && p.team === viewer.team));
      if (p.invisibleTurns > 0 && !friendly) continue;
      const x = Math.round((p.x / WORLD_WIDTH) * W);
      const y = Math.round((p.y / WORLD_HEIGHT) * H);
      // Bloco 4×4: contorno escuro de 1 px e miolo na cor do jogador.
      ctx.fillStyle = INK;
      ctx.fillRect(x - 2, y - 2, 4, 4);
      ctx.fillStyle = p.color;
      ctx.fillRect(x - 1, y - 1, 2, 2);
      if (p.playerId === localPlayerId && blink) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x - 4, y - 4, 8, 1);
        ctx.fillRect(x - 4, y + 3, 8, 1);
        ctx.fillRect(x - 4, y - 4, 1, 8);
        ctx.fillRect(x + 3, y - 4, 1, 8);
      }
    }
  }, [state, layer, localPlayerId, blink]);

  return (
    <canvas
      ref={canvasRef}
      width={W}
      height={H}
      aria-label="Minimapa"
      className="block"
      style={{ width: W * 1.4, height: H * 1.4, imageRendering: "pixelated" }}
    />
  );
}
