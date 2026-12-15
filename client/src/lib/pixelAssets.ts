import { useSyncExternalStore } from "react";
import {
  AVATAR_OPTIONS,
  DEFAULT_AVATAR_ID,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type AvatarId,
  type MapId,
} from "@ddtank/shared";

/** Altura do personagem no mundo (px). Os pés ficam em y + PLAYER_RADIUS. */
export const CHARACTER_HEIGHT = 64;
/** Largura do canhão no mundo. O comprimento pivô→boca vale 0.8 × esta largura (≈ 22 px, igual ao disparo do servidor). */
export const CANNON_WIDTH = 28;
/** Lado do bloco de pixel art usado em partículas e terreno. */
export const PIXEL = 4;
const TILE_SIZE = 256;

/** Sprite já recortado no conteúdo real, com fundo removido e alpha binário. */
export interface PixelSprite {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

export interface PixelAssets {
  /** Incrementa quando o conjunto muda; a camada de terreno é refeita ao perceber a mudança. */
  version: number;
  /** Fundo 1600×900 do mapa meadow. */
  meadowBg: HTMLCanvasElement | null;
  /** Textura de terra 256×256, repetível. */
  dirtTile: ImageData | null;
  /** Os 6 personagens escolhíveis, já recortados e na altura do personagem. */
  avatars: Record<AvatarId, PixelSprite | null>;
  cannon: PixelSprite | null;
  /** Fundos 1600×900 dos mapas novos (pasta mapas/). */
  mapBgs: Partial<Record<MapId, HTMLCanvasElement>>;
  /** Texturas 256×256 dos mapas novos, repetíveis. */
  mapTiles: Partial<Record<MapId, ImageData>>;
}

/** Mapas com fundo e textura próprios em /assets/mapas/. */
const MAP_ASSET_IDS = ["fortress", "skyruins", "volcano"] as const;

/** Carrega fundo e textura de cada mapa novo. Falha de um mapa não derruba os outros. */
async function loadMapAssets(): Promise<{
  bgs: Partial<Record<MapId, HTMLCanvasElement>>;
  tiles: Partial<Record<MapId, ImageData>>;
}> {
  const bgs: Partial<Record<MapId, HTMLCanvasElement>> = {};
  const tiles: Partial<Record<MapId, ImageData>> = {};
  await Promise.all(
    MAP_ASSET_IDS.map(async (map) => {
      try {
        const bgImg = await loadFirst([`/assets/mapas/bg-${map}`]);
        if (bgImg) bgs[map] = processBackground(bgImg);
      } catch (err) {
        console.warn(`[pixel] bg-${map} não carregou; usando céu procedural.`, err);
      }
      try {
        const tileImg = await loadFirst([`/assets/mapas/tile-${map}`]);
        if (tileImg) tiles[map] = processTile(tileImg);
      } catch (err) {
        console.warn(`[pixel] tile-${map} não carregou; usando cor procedural.`, err);
      }
    }),
  );
  return { bgs, tiles };
}

/** Caminhos tentados em ordem. Cobre a pasta pixel/ e a raiz de assets, e os formatos .png/.jpg/.jpeg. */
const CANDIDATES = {
  meadowBg: ["/assets/pixel/bg-meadow", "/assets/bg-meadow"],
  dirtTile: ["/assets/pixel/dirt-tile", "/assets/dirt-tile"],
  cannon: ["/assets/pixel/cannon", "/assets/cannon"],
} as const;
/** Caminhos de um avatar: o nome do arquivo sem extensão, na pasta pixel/ e na raiz. */
const avatarCandidates = (file: string): string[] => {
  const stem = file.replace(/\.[a-z]+$/i, "");
  return [`/assets/pixel/${stem}`, `/assets/${stem}`];
};
const EXTENSIONS = [".png", ".jpg", ".jpeg"];

const EMPTY_AVATARS = Object.fromEntries(AVATAR_OPTIONS.map((o) => [o.id, null])) as Record<AvatarId, null>;

let current: PixelAssets = {
  version: 0,
  meadowBg: null,
  dirtTile: null,
  avatars: EMPTY_AVATARS,
  cannon: null,
  mapBgs: {},
  mapTiles: {},
};
const listeners = new Set<() => void>();
let started = false;

export function getPixelAssets(): PixelAssets {
  return current;
}

/**
 * Sprite de um avatar. Se o avatar não carregou, cai no padrão (gunner-red); só null se nem ele existir,
 * e aí quem desenha usa o desenho procedural ou o avatar SVG.
 */
export function avatarSprite(assets: PixelAssets, id: AvatarId): PixelSprite | null {
  return assets.avatars[id] ?? assets.avatars[DEFAULT_AVATAR_ID] ?? null;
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

/**
 * Limpa o sprite: remove o fundo ligado às bordas (transparente ou liso, como branco ou cinza)
 * por flood-fill, e binariza o alpha (<128 some, ≥128 vira opaco). Depois recorta o conteúdo real.
 */
function cleanSprite(src: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = src;
  const ctx = src.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D indisponível.");
  const image = ctx.getImageData(0, 0, w, h);
  const d = image.data;

  // Cor de fundo: média dos quatro cantos, se forem opacos. Canto transparente → só alpha conta.
  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + (w - 1)) * 4];
  const opaqueCorners = corners.filter((o) => d[o + 3] >= 128);
  const useColor = opaqueCorners.length === corners.length;
  const bgR = opaqueCorners.reduce((s, o) => s + d[o], 0) / corners.length;
  const bgG = opaqueCorners.reduce((s, o) => s + d[o + 1], 0) / corners.length;
  const bgB = opaqueCorners.reduce((s, o) => s + d[o + 2], 0) / corners.length;
  const TOLERANCE = 42;

  const isBackground = (i: number): boolean => {
    const o = i * 4;
    if (d[o + 3] < 128) return true;
    if (!useColor) return false;
    const dr = d[o] - bgR;
    const dg = d[o + 1] - bgG;
    const db = d[o + 2] - bgB;
    return Math.sqrt(dr * dr + dg * dg + db * db) < TOLERANCE;
  };

  const removed = new Uint8Array(w * h);
  const stack: number[] = [];
  const seed = (i: number) => {
    if (!removed[i] && isBackground(i)) {
      removed[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) {
    seed(x);
    seed((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    seed(y * w);
    seed(y * w + w - 1);
  }
  while (stack.length > 0) {
    const i = stack.pop() as number;
    const x = i % w;
    const y = (i - x) / w;
    if (x > 0) seed(i - 1);
    if (x < w - 1) seed(i + 1);
    if (y > 0) seed(i - w);
    if (y < h - 1) seed(i + w);
  }

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (removed[i] || d[o + 3] < 128) {
      d[o + 3] = 0;
      continue;
    }
    d[o + 3] = 255;
    const x = i % w;
    const y = (i - x) / w;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  ctx.putImageData(image, 0, 0);
  if (maxX < 0) throw new Error("Sprite sem conteúdo opaco.");

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const out = makeCanvas(cropW, cropH);
  const octx = out.getContext("2d");
  if (!octx) throw new Error("Canvas 2D indisponível.");
  octx.drawImage(src, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
  return out;
}

/** Reforça bordas duras depois do redimensionamento: alpha binário, sem semitons. */
function hardenAlpha(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = image.data;
  for (let o = 0; o < d.length; o += 4) {
    if (d[o + 3] < 128) {
      d[o] = 0;
      d[o + 1] = 0;
      d[o + 2] = 0;
      d[o + 3] = 0;
    } else {
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

/** Sprite limpo e reduzido para a altura (personagem) ou a largura (canhão) pedida, com nitidez de pixel. */
function processSprite(img: HTMLImageElement, fit: { height: number } | { width: number }): PixelSprite {
  const cleaned = cleanSprite(toCanvas(img));
  const scale = "height" in fit ? fit.height / cleaned.height : fit.width / cleaned.width;
  const width = Math.max(1, Math.round(cleaned.width * scale));
  const height = Math.max(1, Math.round(cleaned.height * scale));
  const canvas = resample(cleaned, width, height, true);
  hardenAlpha(canvas);
  return { canvas, width, height };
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

/** Carrega e prepara os cinco assets. Cada um falha sozinho; o que falhar cai no desenho procedural. */
export function preloadPixelAssets(): void {
  if (started) return;
  started = true;

  const safe = <T>(label: string, job: () => Promise<T | null>): Promise<T | null> =>
    job().catch((err: unknown) => {
      console.warn(`[pixel] ${label} não carregou; usando desenho procedural.`, err);
      return null;
    });

  Promise.all([
    safe("bg-meadow", async () => {
      const img = await loadFirst(CANDIDATES.meadowBg);
      return img ? processBackground(img) : null;
    }),
    safe("dirt-tile", async () => {
      const img = await loadFirst(CANDIDATES.dirtTile);
      return img ? processTile(img) : null;
    }),
    safe("cannon", async () => {
      const img = await loadFirst(CANDIDATES.cannon);
      return img ? processSprite(img, { width: CANNON_WIDTH }) : null;
    }),
  ]).then(async ([meadowBg, dirtTile, cannon]) => {
    const mapAssets = await loadMapAssets();
    const loaded = await Promise.all(
      AVATAR_OPTIONS.map((option) =>
        safe(option.id, async () => {
          const img = await loadFirst(avatarCandidates(option.file));
          return img ? processSprite(img, { height: CHARACTER_HEIGHT }) : null;
        }),
      ),
    );
    const avatars = Object.fromEntries(AVATAR_OPTIONS.map((o, i) => [o.id, loaded[i] ?? null])) as Record<
      AvatarId,
      PixelSprite | null
    >;
    current = {
      version: current.version + 1,
      meadowBg,
      dirtTile,
      avatars,
      cannon,
      mapBgs: mapAssets.bgs,
      mapTiles: mapAssets.tiles,
    };
    for (const listener of listeners) listener();
  });
}
