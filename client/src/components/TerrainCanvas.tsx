import type { CharacterMotion } from "../lib/characterMotion";
import { useEffect, useRef } from "react";
import { WORLD_HEIGHT, WORLD_WIDTH, type MatchState } from "@ddtank/shared";
import { preloadPixelAssets, usePixelAssets } from "../lib/pixelAssets";
import { renderArena } from "../lib/arenaRenderer";
import type { ShotDirector } from "../lib/shotDirector";
import type { TerrainLayer } from "../lib/terrainLayer";

interface Props {
  state: MatchState;
  layer: TerrainLayer;
  localPlayerId: string | null;
  /** serverTime - Date.now(): usado para as animações seguirem o relógio do servidor. */
  clockOffset: number;
  /** Dirige o voo do projétil, o impacto e os efeitos de cada tiro. */
  effects: ShotDirector;
  charging: boolean;
}

/** Canvas 16:9 da arena, redesenhado a cada quadro para animar o marcador do turno e os tiros. */
export default function TerrainCanvas({ state, layer, localPlayerId, clockOffset, effects, charging }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Assets pixel carregam uma vez; o laço de desenho lê a versão mais recente a cada quadro.
  const assets = usePixelAssets();
  // Última versão recebida. O laço de animação lê daqui sem reiniciar a cada atualização.
  const frame = useRef({ state, layer, localPlayerId, clockOffset, effects, assets, charging });

  useEffect(() => {
    preloadPixelAssets();
  }, []);

  useEffect(() => {
    frame.current = { state, layer, localPlayerId, clockOffset, effects, assets, charging };
  });

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;

    const motions = new Map<string, CharacterMotion>();
    let raf = 0;
    const draw = () => {
      const f = frame.current;
      // frame() pode aplicar um impacto (setState), por isso roda antes de desenhar.
      const fx = f.effects.frame(performance.now());
      renderArena(
        ctx,
        f.state,
        f.layer,
        f.localPlayerId,
        Date.now() + f.clockOffset,
        fx,
        f.assets,
        motions,
        f.charging,
      );
      raf = window.requestAnimationFrame(draw);
    };
    raf = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(raf);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={WORLD_WIDTH}
      height={WORLD_HEIGHT}
      className="pixel-canvas block h-full w-full bg-slate-950"
    />
  );
}
