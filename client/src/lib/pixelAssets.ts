import { useSyncExternalStore } from "react";
import { WORLD_HEIGHT, WORLD_WIDTH, type MapId } from "@ddtank/shared";

/** Altura do personagem no mundo (px). Os pés ficam em y + PLAYER_RADIUS. */
export const CHARACTER_HEIGHT = 64;
/** Lado do bloco de pixel art usado em partículas e terreno. */
export const PIXEL = 4;
const TILE_SIZE = 256;
export const SCENERY: Record<MapId, string> = {
  meadow: "/assets/valley.webp",
  canyon: "/assets/sunset.webp",
  islands: "/assets/moonsea.webp",
};

export interface PixelAssets {
  /** Incrementa quando o conjunto muda; a camada de terreno é refeita ao perceber a mudança. */
  version: number;
  backgrounds: Partial<Record<MapId, HTMLCanvasElement>>;
  /** Textura de terra 256×256, repetível. */
  dirtTile: ImageData | null;
}

/** Caminhos tentados em ordem. Cobre a pasta pixel/ e a raiz de assets, e os formatos .png/.jpg/.jpeg. */
const CANDIDATES = {
  dirtTile: ["/assets/pixel/dirt-tile", "/assets/dirt-tile"],
} as const;
const EXTENSIONS = [".png", ".jpg", ".jpeg", ".svg"];

let current: PixelAssets = {
  version: 0,
  backgrounds: {},
  dirtTile: null,
};
const listeners = new Set<() => void>();
let started = false;
export function getPixelAssets(): PixelAssets {
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Estado reativo dos assets: o componente é redesenhado quando termina o carregamento. */
export function usePixelAssets(): PixelAssets {
  return useSyncExternalStore(subscribe, getPixelAssets, getPixelAssets);
}

/** Ruído determinístico em [0, 1): o mesmo padrão em qualquer execução. */
export function hash01(x: number, y: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** Tenta cada extensão até uma imagem carregar. Resolve null se nenhuma existir ou for decodificável. */
function loadFirst(base: readonly string[]): Promise<HTMLImageElement | null> {
  const urls = base.flatMap((b) => EXTENSIONS.map((ext) => b + ext));
  const attempt = (i: number): Promise<HTMLImageElement | null> => {
    if (i >= urls.length) return Promise.resolve(null);
    return new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = urls[i];
    }).then((img) => (img ? img : attempt(i + 1)));
  };
  return attempt(0);
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Reduz uma imagem para w×h. Reduções grandes são feitas em degraus de metade (evita aliasing),
 * e o último passo é nítido em pixel (smoothing desligado nas dimensões finais).
 */
function resample(src: HTMLCanvasElement, w: number, h: number, smoothFinal: boolean): HTMLCanvasElement {
  let cur = src;
  while (cur.width >= w * 2 && cur.height >= h * 2) {
    const next = makeCanvas(Math.round(cur.width / 2), Math.round(cur.height / 2));
    const nctx = next.getContext("2d");
    if (!nctx) throw new Error("Canvas 2D indisponível.");
    nctx.imageSmoothingEnabled = true;
    nctx.imageSmoothingQuality = "high";
    nctx.drawImage(cur, 0, 0, next.width, next.height);
    cur = next;
  }
  const out = makeCanvas(w, h);
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponível.");
  ctx.imageSmoothingEnabled = smoothFinal;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(cur, 0, 0, w, h);
  return out;
}

function toCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const canvas = makeCanvas(img.naturalWidth, img.naturalHeight);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponível.");
  ctx.drawImage(img, 0, 0);
  return canvas;
}

/** Recorte quadrado (centro) de um canvas. */
function squareCrop(src: HTMLCanvasElement): HTMLCanvasElement {
  const side = Math.min(src.width, src.height);
  const out = makeCanvas(side, side);
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponível.");
  const sx = (src.width - side) / 2;
  const sy = (src.height - side) / 2;
  ctx.drawImage(src, sx, sy, side, side, 0, 0, side, side);
  return out;
}

// Arbustos em planos sucessivos atrás das colinas, visíveis também pelas crateras.
function valleyGrove(c: CanvasRenderingContext2D) {
  const palettes = [
    ["#bfdf71", "#7ac672", "#349e79", "#32847b"],
    ["#a6d742", "#55b052", "#217660", "#1f5c56"],
    ["#8abb40", "#38843d", "#185446", "#12383d"],
  ];
  c.save();
  for (const [layer, colors] of palettes.entries()) {
    const base = 526 + layer * 92;
    c.fillStyle = colors[3];
    c.fillRect(0, base + 48, WORLD_WIDTH, WORLD_HEIGHT);
    for (let x = -30; x < WORLD_WIDTH + 70; x += 29) {
      const y = base + Math.sin(x * 0.016 + layer) * 21 + hash01(x, layer) * 32;
      const r = 40 + hash01(x, layer + 32) * 35;
      const g = c.createLinearGradient(0, y - r, 0, y + r);
      colors.forEach((color, k) => g.addColorStop(k / 3, color));
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
      for (let k = 0; k < 25; k++) {
        const a = Math.PI * (1 + hash01(x + layer, k));
        const u = x + Math.cos(a) * r * 0.88,
          v = y + Math.sin(a) * r * 0.92;
        c.fillStyle = g;
        c.beginPath();
        c.arc(u, v, 6 + hash01(x, k) * 10, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = colors[k % 2];
        c.beginPath();
        c.ellipse(u + 1, v - 8, 5, 2, a, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
  c.restore();
}

function processBackground(img: HTMLImageElement): HTMLCanvasElement {
  return resample(toCanvas(img), WORLD_WIDTH, WORLD_HEIGHT, true);
}

function processTile(img: HTMLImageElement): ImageData {
  const tile = resample(squareCrop(toCanvas(img)), TILE_SIZE, TILE_SIZE, true);
  const ctx = tile.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponível.");
  return ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE);
}

/** Carrega e prepara o fundo e o terreno. Cada um falha sozinho; o que falhar cai no desenho procedural. */
export function preloadPixelAssets(): void {
  if (started) return;
  started = true;

  const safe = <T>(label: string, job: () => Promise<T | null>): Promise<T | null> =>
    job().catch((err: unknown) => {
      console.warn(`[pixel] ${label} não carregou; usando desenho procedural.`, err);
      return null;
    });

  const backgrounds: PixelAssets["backgrounds"] = {};
  const loadBackground = async (map: MapId) => {
    const img = new Image();
    img.src = SCENERY[map];
    await img.decode();
    const canvas = processBackground(img);
    const ctx = canvas.getContext("2d");
    if (ctx && map === "meadow") valleyGrove(ctx);
    backgrounds[map] = canvas;
  };
  Promise.all([
    Promise.all((Object.keys(SCENERY) as MapId[]).map((key) => safe(key, () => loadBackground(key)))),
    safe("dirt-tile", async () => {
      const img = await loadFirst(CANDIDATES.dirtTile);
      return img ? processTile(img) : null;
    }),
  ]).then(([, dirtTile]) => {
    current = { version: current.version + 1, backgrounds, dirtTile };
    for (const listener of listeners) listener();
  });
}
