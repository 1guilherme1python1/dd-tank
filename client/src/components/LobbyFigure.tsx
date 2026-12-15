import { useEffect, useRef } from "react";
import type { AvatarId } from "@ddtank/shared";
import { avatarSprite, usePixelAssets, type PixelSprite } from "../lib/pixelAssets";
import PlayerAvatar from "./PlayerAvatar";

/** Sprites de 2048px com canhão na mão (gunner). Os demais avatares são 256px com arte própria. */
const CANNON_AVATARS: readonly AvatarId[] = ["red", "blue"];

/** Mão que segura o canhão, em fração do sprite do gunner (medido sobre gunner-red.png). */
const HAND = { x: 0.709, y: 0.497 };
/** Empunhadura e ponta do canhão, em fração de cannon.png. */
const CANNON_GRIP = { x: 0.104, y: 0.647 };
const CANNON_MUZZLE = { x: 0.906, y: 0.398 };
/** Inclinação final do canhão, para cima. */
const AIM_DEG = -20;
/** Comprimento do canhão em fração da altura da figura. */
const CANNON_LENGTH = 0.42;

interface Props {
  /** Avatar do jogador: o sprite de corpo inteiro que fica de pé no pedestal. */
  avatarId: AvatarId;
  /** Cor do personagem, usada pelo avatar SVG de reserva (só se o carregamento falhar). */
  color: string;
  /** Altura em pixels da figura (o palco ocupa a altura do card). */
  height: number;
  /** Cor do círculo rúnico atrás do personagem. */
  runeColor: string;
}

/** Desenha o personagem, e o canhão na mão quando o sprite tem uma. Sem suavização: pixel art. */
function drawFull(
  canvas: HTMLCanvasElement,
  sprite: PixelSprite,
  cannon: PixelSprite | null,
  withCannon: boolean,
  height: number,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const scale = height / sprite.height;
  const width = Math.round(sprite.width * scale);
  canvas.width = width;
  canvas.height = height;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(sprite.canvas, 0, 0, sprite.width, sprite.height, 0, 0, width, height);

  if (!withCannon || !cannon) return;
  // Ângulo natural do canhão no sprite; gira só o necessário para a mira ficar em AIM_DEG.
  const dx = (CANNON_MUZZLE.x - CANNON_GRIP.x) * cannon.width;
  const dy = (CANNON_MUZZLE.y - CANNON_GRIP.y) * cannon.height;
  const naturalDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const length = Math.hypot(dx, dy);
  const k = (CANNON_LENGTH * height) / length;

  ctx.save();
  ctx.translate(HAND.x * width, HAND.y * height);
  ctx.rotate(((AIM_DEG - naturalDeg) * Math.PI) / 180);
  ctx.scale(k, k);
  ctx.drawImage(
    cannon.canvas,
    0,
    0,
    cannon.width,
    cannon.height,
    -CANNON_GRIP.x * cannon.width,
    -CANNON_GRIP.y * cannon.height,
    cannon.width,
    cannon.height,
  );
  ctx.restore();
}

/** Círculo rúnico em pixel art atrás do personagem: gira devagar, com pontos e traços geométricos. */
function RuneCircle({ color }: { color: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      className="lobby-rune pointer-events-none absolute inset-0 h-full w-full"
      shapeRendering="crispEdges"
      style={{ filter: `drop-shadow(0 0 4px ${color})` }}
    >
      <circle cx="50" cy="50" r="46" fill="none" stroke={color} strokeWidth="1.5" opacity="0.85" />
      <circle cx="50" cy="50" r="38" fill="none" stroke={color} strokeWidth="1" strokeDasharray="3 3" opacity="0.7" />
      <circle cx="50" cy="50" r="28" fill="none" stroke={color} strokeWidth="2" opacity="0.5" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i * Math.PI) / 6;
        const x = 50 + Math.cos(a) * 46;
        const y = 50 + Math.sin(a) * 46;
        return <rect key={i} x={x - 1.5} y={y - 1.5} width="3" height="3" fill={color} />;
      })}
      {Array.from({ length: 4 }, (_, i) => {
        const a = (i * Math.PI) / 2;
        const x = 50 + Math.cos(a) * 28;
        const y = 50 + Math.sin(a) * 28;
        return <rect key={`d${i}`} x={x - 2} y={y - 2} width="4" height="4" fill={color} />;
      })}
    </svg>
  );
}

/**
 * Personagem de corpo inteiro sobre um círculo rúnico, com o canhão na mão e sombra oval nas botas.
 * Enquanto os sprites carregam, reserva o espaço em branco (nunca mostra o SVG antigo por engano).
 */
export default function LobbyFigure({ avatarId, color, height, runeColor }: Props) {
  const assets = usePixelAssets();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const image = avatarSprite(assets, avatarId);
  const loading = assets.version === 0;
  const withCannon = CANNON_AVATARS.includes(avatarId);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas && image) drawFull(canvas, image, assets.cannon, withCannon, height);
  }, [image, assets.cannon, withCannon, height]);

  if (loading) return <div aria-hidden="true" style={{ height, width: height }} />;
  // Carregou e o avatar não existe em lugar nenhum: só então usa o desenho de reserva.
  if (!image) return <PlayerAvatar color={color} size={height} />;

  return (
    <div className="relative flex items-end justify-center" style={{ height, width: height }}>
      <RuneCircle color={runeColor} />
      <canvas ref={canvasRef} aria-hidden="true" className="lobby-figure lobby-breathe relative block" />
      <span
        aria-hidden="true"
        className="absolute bottom-[-2px] h-[10px] w-[60%] rounded-[50%] bg-black/50 blur-[1px]"
      />
    </div>
  );
}
