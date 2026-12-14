import {
  WORLD_HEIGHT,
  WORLD_WIDTH,
  carveCrater,
  generateTerrainMask,
  type Crater,
  type MapId,
} from "@ddtank/shared";

type RGB = readonly [number, number, number];

interface Palette {
  /** Camada superior (grama, arenito, musgo). */
  top: RGB;
  /** Subsolo, que escurece com a profundidade. */
  sub: RGB;
  deep: RGB;
  /** Cor da borda chamuscada das craters. */
  charred: string;
}

const PALETTES: Record<MapId, Palette> = {
  meadow: { top: [96, 170, 64], sub: [126, 86, 50], deep: [78, 52, 30], charred: "#2a1d10" },
  canyon: { top: [206, 144, 96], sub: [158, 98, 64], deep: [104, 60, 40], charred: "#2b1608" },
  islands: { top: [122, 146, 98], sub: [98, 102, 114], deep: [58, 60, 70], charred: "#1d1f26" },
};

const TOP_DEPTH = 14;
const DEPTH_FADE = 140;

/** Camada de terreno: máscara (lógica) + canvas offscreen (visual), mesma geometria do servidor. */
export interface TerrainLayer {
  mapId: MapId;
  mask: Uint8Array;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

/** Ruído determinístico em [0, 1): mesma cor em qualquer execução. */
function hash(x: number, y: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function mix(a: RGB, b: RGB, t: number): [number, number, number] {
  // Interpolação linear entre duas cores.
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function paintTerrain(mask: Uint8Array, palette: Palette): ImageData {
  const image = new ImageData(WORLD_WIDTH, WORLD_HEIGHT);
  const data = image.data;

  for (let x = 0; x < WORLD_WIDTH; x++) {
    let surface = -1;
    for (let y = 0; y < WORLD_HEIGHT; y++) {
      const index = y * WORLD_WIDTH + x;
      if (mask[index] !== 1) continue;
      if (surface < 0) surface = y;

      const depth = y - surface;
      const noise = hash(x, y) * 2 - 1; // -1..1
      let color: [number, number, number];
      if (depth < TOP_DEPTH) {
        // Pequena variação de tom na camada superior.
        const [r, g, b] = palette.top;
        color = [r * (1 + noise * 0.08), g * (1 + noise * 0.08), b * (1 + noise * 0.08)];
        // Linha escura marcando a superfície.
        if (depth === 0) color = [color[0] * 0.7, color[1] * 0.7, color[2] * 0.7];
      } else {
        const t = Math.min(1, (depth - TOP_DEPTH) / DEPTH_FADE);
        const base = mix(palette.sub, palette.deep, t);
        color = [base[0] * (1 + noise * 0.06), base[1] * (1 + noise * 0.06), base[2] * (1 + noise * 0.06)];
      }

      const o = index * 4;
      data[o] = color[0];
      data[o + 1] = color[1];
      data[o + 2] = color[2];
      data[o + 3] = 255;
    }
  }
  return image;
}

/** Cria a camada do mapa e aplica as craters já existentes. */
export function createTerrainLayer(mapId: MapId, craters: readonly Crater[]): TerrainLayer {
  const mask = generateTerrainMask(mapId);
  const canvas = document.createElement("canvas");
  canvas.width = WORLD_WIDTH;
  canvas.height = WORLD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponível neste navegador.");

  ctx.putImageData(paintTerrain(mask, PALETTES[mapId]), 0, 0);
  const layer: TerrainLayer = { mapId, mask, canvas, ctx };
  for (const crater of craters) carveTerrainLayer(layer, crater);
  return layer;
}

/** Aplica uma cratera: borda chamuscada + miolo removido, e atualiza a máscara lógica. */
export function carveTerrainLayer(layer: TerrainLayer, crater: Crater): void {
  const { ctx } = layer;
  const { x, y, radius } = crater;

  ctx.save();
  // Borda: desenhada só sobre o terreno que já existe.
  ctx.globalCompositeOperation = "source-atop";
  ctx.strokeStyle = PALETTES[layer.mapId].charred;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(x, y, radius + 1, 0, Math.PI * 2);
  ctx.stroke();

  // Miolo: remove o terreno dentro do raio.
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  carveCrater(layer.mask, crater);
}
