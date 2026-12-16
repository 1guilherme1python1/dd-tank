import { finishTerrain } from "./landscape";
import { WORLD_HEIGHT, WORLD_WIDTH, carveCrater, generateTerrainMask, type Crater, type MapId } from "@ddtank/shared";
import { PIXEL, getPixelAssets, hash01, type PixelAssets } from "./pixelAssets";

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
  /** Craters aplicadas, na ordem. Permitem refazer a camada quando os assets pixel chegam. */
  craters: Crater[];
  /** Versão dos assets com que a camada foi pintada. */
  assetVersion: number;
  /** true quando a camada usa a textura pixel (meadow com dirt-tile carregado). */
  pixelStyle: boolean;
}

function mix(a: RGB, b: RGB, t: number): [number, number, number] {
  // Interpolação linear entre duas cores.
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Pintura procedural (fallback): gradiente de cor pela profundidade, com ruído leve. */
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
      const noise = hash01(x, y) * 2 - 1; // -1..1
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

/** Textura pixel: a terra repetida (tile 256×256), escurecendo com a profundidade. */
function paintPixelTerrain(mask: Uint8Array, tile: ImageData): ImageData {
  const image = new ImageData(WORLD_WIDTH, WORLD_HEIGHT);
  const data = image.data;
  const src = tile.data;
  const tw = tile.width;
  const th = tile.height;

  for (let x = 0; x < WORLD_WIDTH; x++) {
    let surface = -1;
    for (let y = 0; y < WORLD_HEIGHT; y++) {
      const index = y * WORLD_WIDTH + x;
      if (mask[index] !== 1) continue;
      if (surface < 0) surface = y;

      const depth = y - surface;
      const shade = 1 - Math.min(0.4, depth / 500);
      const s = ((y % th) * tw + (x % tw)) * 4;
      const o = index * 4;
      data[o] = src[s] * shade;
      data[o + 1] = src[s + 1] * shade;
      data[o + 2] = src[s + 2] * shade;
      data[o + 3] = 255;
    }
  }
  return image;
}

/** Pinta a base do mapa (sem craters) a partir da máscara. */
function paintBase(layer: TerrainLayer, assets: PixelAssets): void {
  layer.mask = generateTerrainMask(layer.mapId);
  layer.ctx.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  const pixel = layer.mapId === "meadow" && assets.dirtTile !== null;
  if (pixel && assets.dirtTile) {
    layer.ctx.putImageData(paintPixelTerrain(layer.mask, assets.dirtTile), 0, 0);
  } else {
    layer.ctx.putImageData(paintTerrain(layer.mask, PALETTES[layer.mapId]), 0, 0);
  }
  finishTerrain(layer.ctx, layer.mask, layer.mapId);
  layer.pixelStyle = pixel;
  layer.assetVersion = assets.version;
}

/** Cria a camada do mapa e aplica as craters já existentes. */
export function createTerrainLayer(mapId: MapId, craters: readonly Crater[]): TerrainLayer {
  const canvas = document.createElement("canvas");
  canvas.width = WORLD_WIDTH;
  canvas.height = WORLD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponível neste navegador.");

  const layer: TerrainLayer = {
    mapId,
    mask: new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT),
    canvas,
    ctx,
    craters: [],
    assetVersion: -1,
    pixelStyle: false,
  };
  paintBase(layer, getPixelAssets());
  for (const crater of craters) carveTerrainLayer(layer, crater);
  return layer;
}

/**
 * Refaz a camada inteira se os assets mudaram desde a pintura (ex.: carregaram depois da partida começar).
 * Mantém o mesmo objeto e canvas, então quem já referencia a camada continua válido.
 */
export function syncTerrainLayer(layer: TerrainLayer, assets: PixelAssets): void {
  if (layer.assetVersion === assets.version) return;
  paintBase(layer, assets);
  for (const crater of layer.craters) {
    applyCrater(layer, crater);
  }
}

/** Borda chamuscada em blocos 4×4, irregular, só sobre o terreno que já existe (source-atop). */
function paintCharredBlocks(ctx: CanvasRenderingContext2D, crater: Crater): void {
  const { x, y, radius } = crater;
  const reach = radius + 12;
  const x0 = Math.floor((x - reach) / PIXEL) * PIXEL;
  const y0 = Math.floor((y - reach) / PIXEL) * PIXEL;
  ctx.save();
  ctx.globalCompositeOperation = "source-atop";
  for (let gy = y0; gy <= y + reach; gy += PIXEL) {
    for (let gx = x0; gx <= x + reach; gx += PIXEL) {
      const d = Math.hypot(gx + 2 - x, gy + 2 - y);
      if (d < radius - 2 || d >= radius + 10) continue;
      if (hash01(gx, gy) < 0.25) continue; // buracos na borda: fica irregular
      ctx.fillStyle = d < radius + 4 ? "#24140d" : "#3d2417";
      ctx.fillRect(gx, gy, PIXEL, PIXEL);
    }
  }
  ctx.restore();
}

/** Usa a máscara final para recortar a arte sem suavizar a borda da cratera. */
function applyCrater(layer: TerrainLayer, crater: Crater): void {
  const { ctx, mask } = layer;
  const { x, y, radius } = crater;
  carveCrater(mask, crater);
  if (layer.pixelStyle) {
    paintCharredBlocks(ctx, crater);
  } else {
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    ctx.strokeStyle = PALETTES[layer.mapId].charred;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y, radius + 1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const left = Math.max(0, Math.ceil(x - radius));
  const right = Math.min(WORLD_WIDTH - 1, Math.floor(x + radius));
  const bottom = Math.min(WORLD_HEIGHT - 1, Math.floor(y + radius));
  for (let row = Math.max(0, Math.ceil(y - radius)); row <= bottom; row++) {
    let col = left;
    while (col <= right) {
      if (mask[row * WORLD_WIDTH + col]) {
        col++;
        continue;
      }
      const start = col;
      while (col <= right && !mask[row * WORLD_WIDTH + col]) col++;
      ctx.clearRect(start, row, col - start, 1);
    }
  }
}

/** Aplica uma cratera: visual (miolo + borda) e máscara lógica. */
export function carveTerrainLayer(layer: TerrainLayer, crater: Crater): void {
  layer.craters.push(crater);
  applyCrater(layer, crater);
}
