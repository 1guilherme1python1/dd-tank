import {
  WORLD_HEIGHT,
  WORLD_WIDTH,
  carveCrater,
  generateTerrainMask,
  type Crater,
  type MapId,
} from "@ddtank/shared";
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
  fortress: { top: [132, 128, 118], sub: [96, 92, 88], deep: [58, 56, 60], charred: "#1d1c1f" },
  skyruins: { top: [120, 150, 140], sub: [88, 110, 118], deep: [52, 64, 80], charred: "#1a2230" },
  volcano: { top: [78, 70, 72], sub: [60, 52, 54], deep: [34, 28, 30], charred: "#0c0a0a" },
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

/**
 * Faixa de grama em blocos de 4 px sobre a superfície voltada para o ar.
 * source-atop: só pinta sobre o terreno, então os blocos nunca vazam para o ar.
 */
function paintGrass(ctx: CanvasRenderingContext2D, mask: Uint8Array): void {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (let bx = 0; bx * PIXEL < WORLD_WIDTH; bx++) {
    const x = bx * PIXEL + 2;
    let surface = -1;
    for (let y = 0; y < WORLD_HEIGHT; y++) {
      if (mask[y * WORLD_WIDTH + x] === 1) {
        surface = y;
        break;
      }
    }
    if (surface < 0) continue;
    const top = Math.floor(surface / PIXEL) * PIXEL;
    const px = bx * PIXEL;

    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = hash01(bx, 7) > 0.3 ? "#8cd644" : "#7cc73a";
    ctx.fillRect(px, top, PIXEL, PIXEL);
    ctx.fillStyle = "#4ea832";
    ctx.fillRect(px, top + PIXEL, PIXEL, PIXEL);
    if (hash01(bx, 11) > 0.6) {
      ctx.fillStyle = "#2b6e24";
      ctx.fillRect(px, top + 2 * PIXEL, PIXEL, PIXEL);
    }

    // Tufo de flor ocasional, sobre a grama (fica no ar, por isso source-over).
    if (hash01(bx, 31) > 0.93) {
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#fde047";
      ctx.fillRect(px, top - PIXEL, PIXEL, PIXEL);
      ctx.fillStyle = "#fb7185";
      ctx.fillRect(px - PIXEL, top - PIXEL, PIXEL, PIXEL);
    }
  }
  ctx.restore();
}

/** Pinta a base do mapa (sem craters) a partir da máscara. */
function paintBase(layer: TerrainLayer, assets: PixelAssets): void {
  layer.mask = generateTerrainMask(layer.mapId);
  layer.ctx.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  const tile = layer.mapId === "meadow" ? assets.dirtTile : (assets.mapTiles[layer.mapId] ?? null);
  const pixel = tile !== null;
  if (tile) {
    layer.ctx.putImageData(paintPixelTerrain(layer.mask, tile), 0, 0);
    // A faixa de grama é exclusiva do Campo Verde.
    if (layer.mapId === "meadow") paintGrass(layer.ctx, layer.mask);
  } else {
    layer.ctx.putImageData(paintTerrain(layer.mask, PALETTES[layer.mapId]), 0, 0);
  }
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
    applyCraterVisual(layer, crater);
    carveCrater(layer.mask, crater);
  }
}

/** Borda chamuscada em blocos 4×4, irregular, só sobre o terreno que já existe (source-atop). */
function paintCharredBlocks(ctx: CanvasRenderingContext2D, crater: Crater): void {
  const { x, y, radius } = crater;
  const reach = radius + 6;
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

/** Parte visual de uma cratera: miolo removido e borda chamuscada. Não mexe na máscara. */
function applyCraterVisual(layer: TerrainLayer, crater: Crater): void {
  const { ctx } = layer;
  const { x, y, radius } = crater;

  if (layer.pixelStyle) {
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    paintCharredBlocks(ctx, crater);
    return;
  }

  ctx.save();
  // Borda: desenhada só sobre o terreno que já existe.
  ctx.globalCompositeOperation = "source-atop";
  ctx.strokeStyle = PALETTES[layer.mapId].charred;
  // Traço proporcional ao raio: uma cratera pequena não ganha borda escura grossa demais.
  ctx.lineWidth = Math.max(2, Math.min(5, radius * 0.12));
  ctx.beginPath();
  ctx.arc(x, y, radius + 1, 0, Math.PI * 2);
  ctx.stroke();

  // Miolo: remove o terreno dentro do raio.
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Aplica uma cratera: visual (miolo + borda) e máscara lógica. */
export function carveTerrainLayer(layer: TerrainLayer, crater: Crater): void {
  layer.craters.push(crater);
  applyCraterVisual(layer, crater);
  carveCrater(layer.mask, crater);
}
