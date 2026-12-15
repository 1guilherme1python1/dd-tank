import { useEffect, useRef } from "react";
import type { AvatarId } from "@ddtank/shared";
import { avatarSprite, usePixelAssets, type PixelSprite } from "../lib/pixelAssets";
import PlayerAvatar from "./PlayerAvatar";

interface Props {
  /** Avatar do jogador: o sprite de corpo inteiro que fica de pé no pedestal. */
  avatarId: AvatarId;
  /** Cor do personagem, usada pelo avatar SVG de reserva (só se o carregamento falhar). */
  color: string;
  /** Altura em pixels da figura. */
  height: number;
}

/** Desenha o personagem inteiro, de pé, sem suavização. Preserva a proporção do sprite. */
function drawFull(canvas: HTMLCanvasElement, sprite: PixelSprite, height: number): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const scale = height / sprite.height;
  canvas.width = Math.round(sprite.width * scale);
  canvas.height = height;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(sprite.canvas, 0, 0, sprite.width, sprite.height, 0, 0, canvas.width, canvas.height);
}

/**
 * Personagem de corpo inteiro para o pedestal do cartão, com sombra oval sob as botas.
 * Enquanto os sprites carregam, reserva o espaço em branco (nunca mostra o SVG antigo por engano).
 */
export default function LobbyFigure({ avatarId, color, height }: Props) {
  const assets = usePixelAssets();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const image = avatarSprite(assets, avatarId);
  const loading = assets.version === 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas && image) drawFull(canvas, image, height);
  }, [image, height]);

  if (loading) return <div aria-hidden="true" style={{ height, width: Math.round(height * 0.8) }} />;
  // Carregou e o avatar não existe em lugar nenhum: só então usa o desenho de reserva.
  if (!image) return <PlayerAvatar color={color} size={height} />;

  return (
    <div className="relative flex flex-col items-center" style={{ height }}>
      <canvas ref={canvasRef} aria-hidden="true" className="lobby-figure block" />
      <span
        aria-hidden="true"
        className="absolute bottom-[-4px] h-[8px] w-[70%] rounded-[50%] bg-black/45 blur-[1px]"
      />
    </div>
  );
}
