import { useEffect, useRef } from "react";
import type { AvatarId } from "@ddtank/shared";
import { avatarSprite, usePixelAssets, type PixelSprite } from "../lib/pixelAssets";
import PlayerAvatar from "./PlayerAvatar";

interface Props {
  /** Avatar escolhido pelo jogador: decide o rosto mostrado. */
  avatarId: AvatarId;
  /** Cor do jogador, usada no fundo e no avatar SVG de reserva. */
  color: string;
  size: number;
}

/** Recorte quadrado da cabeça do sprite (topo), com zoom inteiro e sem suavização. */
function drawHead(canvas: HTMLCanvasElement, sprite: PixelSprite): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const side = Math.min(sprite.width, sprite.height);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(sprite.canvas, 0, 0, side, side, 0, 0, canvas.width, canvas.height);
}

/** Retrato em moldura de latão, com o rosto do avatar escolhido (ou o chibi SVG se nada carregou). */
export default function PixelPortrait({ avatarId, color, size }: Props) {
  const assets = usePixelAssets();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sprite = avatarSprite(assets, avatarId);
  const loading = assets.version === 0;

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
        {loading ? (
          <div className="h-full w-full" />
        ) : sprite ? (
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
