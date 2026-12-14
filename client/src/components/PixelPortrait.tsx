import { useEffect, useRef } from "react";
import { usePixelAssets, type PixelSprite } from "../lib/pixelAssets";
import PlayerAvatar from "./PlayerAvatar";

interface Props {
  /** Time do jogador; decide qual sprite (vermelho ou azul) aparece. Sem time (FFA), usa a cor do jogador. */
  team: "RED" | "BLUE" | null;
  /** Cor do jogador, usada no fundo quando não há sprite e no selo do FFA. */
  color: string;
  size: number;
}

/** Recorte quadrado da cabeça do sprite, com zoom inteiro e sem suavização. */
function drawHead(canvas: HTMLCanvasElement, sprite: PixelSprite): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const side = sprite.width;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(sprite.canvas, 0, 0, side, side, 0, 0, canvas.width, canvas.height);
}

/** Retrato em moldura de latão, com o rosto do próprio sprite do jogador (ou o chibi SVG antigo). */
export default function PixelPortrait({ team, color, size }: Props) {
  const assets = usePixelAssets();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sprite = team === "BLUE" ? assets.gunnerBlue : assets.gunnerRed;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas && sprite) drawHead(canvas, sprite);
  }, [sprite]);

  return (
    <div
      className="relative shrink-0 border-2 border-[#1b0d06] p-[3px]"
      style={{
        width: size,
        height: size,
        background: "linear-gradient(180deg, #f6d27a, #c98a3b 55%, #7a4a10)",
        boxShadow: "inset 0 0 0 1px #1b0d06",
      }}
    >
      <div className="relative h-full w-full overflow-hidden" style={{ background: `${color}55` }}>
        {sprite ? (
          <canvas
            ref={canvasRef}
            width={size - 6}
            height={size - 6}
            className="block h-full w-full"
            style={{ imageRendering: "pixelated" }}
            aria-hidden="true"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <PlayerAvatar color={color} size={size - 6} />
          </div>
        )}
      </div>
    </div>
  );
}
