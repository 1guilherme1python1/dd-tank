import type { MapId } from "./room.js";
import { MAX_CLIMB_PX, MOVE_STEP_PX, type Facing } from "./match.js";

// ---------------------------------------------------------------------------
// Dimensões fixas do mundo. Servidor e cliente usam a mesma grade de pixels.
// ---------------------------------------------------------------------------

export const WORLD_WIDTH = 1600;
export const WORLD_HEIGHT = 900;

/** Raio do personagem. (x, y) é o CENTRO; os pés ficam em y + PLAYER_RADIUS. */
export const PLAYER_RADIUS = 18;

export interface Crater {
  x: number;
  y: number;
  radius: number;
}

// ---------------------------------------------------------------------------
// Formas dos mapas (funções puras, sem Math.random: mesmo resultado em qualquer lugar)
// ---------------------------------------------------------------------------

/** Campo Verde: colinas suaves que atravessam o mapa, com bordas planas. */
function meadowSurface(x: number): number {
  const raw =
    560 +
    90 * Math.sin(x * 0.006 + 0.8) +
    45 * Math.sin(x * 0.017 + 2.1) +
    18 * Math.sin(x * 0.043 + 0.4);
  // Perto das paredes do mapa a superfície volta para o nível base (bordas seguras).
  const edge = Math.min(1, Math.min(x, WORLD_WIDTH - x) / 140);
  return 560 + (raw - 560) * edge;
}

/** Cânion: dois platôs altos ligados por uma ponte fina sobre o abismo. */
const CANYON_PLATEAU_TOP = 330;
const CANYON_LEFT_EDGE = 540;
const CANYON_RIGHT_EDGE = 1060;
const CANYON_BRIDGE_ENDS_Y = 500;
const CANYON_BRIDGE_ARCH = 90;
const CANYON_BRIDGE_THICKNESS = 22;

function canyonSolid(x: number, y: number): boolean {
  if (x <= CANYON_LEFT_EDGE || x >= CANYON_RIGHT_EDGE) return y >= CANYON_PLATEAU_TOP;
  const t = (x - CANYON_LEFT_EDGE) / (CANYON_RIGHT_EDGE - CANYON_LEFT_EDGE);
  const top = CANYON_BRIDGE_ENDS_Y - CANYON_BRIDGE_ARCH * Math.sin(Math.PI * t);
  return y >= top && y < top + CANYON_BRIDGE_THICKNESS;
}

/** Ilhas flutuantes de tamanhos e alturas diferentes, sem chão contínuo. */
const ISLANDS: readonly { cx: number; cy: number; rx: number; ry: number }[] = [
  { cx: 300, cy: 520, rx: 230, ry: 120 },
  { cx: 640, cy: 700, rx: 170, ry: 95 },
  { cx: 1000, cy: 430, rx: 210, ry: 125 },
  { cx: 1330, cy: 600, rx: 240, ry: 110 },
];

/** Expoente > 2 deixa o topo e a base mais planos, como nas ilhas do DDTank. */
const ISLAND_EXPONENT = 2.6;

function islandsSolid(x: number, y: number): boolean {
  return ISLANDS.some(({ cx, cy, rx, ry }) => {
    const dx = Math.abs(x - cx) / rx;
    const dy = Math.abs(y - cy) / ry;
    return dx ** ISLAND_EXPONENT + dy ** ISLAND_EXPONENT <= 1;
  });
}

function isSolidInMap(mapId: MapId, x: number, y: number): boolean {
  switch (mapId) {
    case "meadow":
      return y >= meadowSurface(x);
    case "canyon":
      return canyonSolid(x, y);
    case "islands":
      return islandsSolid(x, y);
    default:
      return false;
  }
}

/**
 * Máscara do terreno: Uint8Array de WORLD_WIDTH * WORLD_HEIGHT, índice = y * WORLD_WIDTH + x.
 * 1 = sólido, 0 = vazio. Determinística: servidor e cliente geram exatamente os mesmos pixels.
 */
export function generateTerrainMask(mapId: MapId): Uint8Array {
  const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
  for (let y = 0; y < WORLD_HEIGHT; y++) {
    const row = y * WORLD_WIDTH;
    for (let x = 0; x < WORLD_WIDTH; x++) {
      if (isSolidInMap(mapId, x, y)) mask[row + x] = 1;
    }
  }
  return mask;
}

// ---------------------------------------------------------------------------
// Utilitários de terreno (puros; usados pelo servidor e pelo cliente)
// ---------------------------------------------------------------------------

/** Verdadeiro só para pixel sólido dentro do mapa. Fora dos limites laterais ou abaixo do fundo: false. */
export function isSolidPixel(mask: Uint8Array, x: number, y: number): boolean {
  const px = Math.floor(x);
  const py = Math.floor(y);
  if (px < 0 || px >= WORLD_WIDTH || py < 0 || py >= WORLD_HEIGHT) return false;
  return mask[py * WORLD_WIDTH + px] === 1;
}

/** Remove o terreno dentro do círculo da cratera (borda inclusive). */
export function carveCrater(mask: Uint8Array, crater: Crater): void {
  const { x: cx, y: cy, radius: r } = crater;
  const r2 = r * r;
  const minX = Math.max(0, Math.floor(cx - r));
  const maxX = Math.min(WORLD_WIDTH - 1, Math.ceil(cx + r));
  const minY = Math.max(0, Math.floor(cy - r));
  const maxY = Math.min(WORLD_HEIGHT - 1, Math.ceil(cy + r));
  for (let py = minY; py <= maxY; py++) {
    const dy = py - cy;
    for (let px = minX; px <= maxX; px++) {
      const dx = px - cx;
      if (dx * dx + dy * dy <= r2) mask[py * WORLD_WIDTH + px] = 0;
    }
  }
}

/** Primeiro pixel sólido de cima para baixo, a partir de startY. null se a coluna é abismo. */
export function findSurfaceY(mask: Uint8Array, x: number, startY = 0): number | null {
  const px = Math.floor(x);
  if (px < 0 || px >= WORLD_WIDTH) return null;
  for (let py = Math.max(0, Math.floor(startY)); py < WORLD_HEIGHT; py++) {
    if (mask[py * WORLD_WIDTH + px] === 1) return py;
  }
  return null;
}

/** Meia-largura do apoio dos pés: colunas de x - FOOT_HALF_WIDTH até x + FOOT_HALF_WIDTH. */
export const FOOT_HALF_WIDTH = 6;

/**
 * Colunas sob os pés que precisam ser sólidas na mesma linha para contar como apoio.
 * Evita que um pixel isolado na borda de uma cratera segure o personagem no ar.
 */
const MIN_FOOT_SUPPORT = 3;

/** Primeira linha entre fromY e toY com apoio sólido sob os pés em x. null se não houver. */
export function findFootSupportY(mask: Uint8Array, x: number, fromY: number, toY = WORLD_HEIGHT - 1): number | null {
  const cx = Math.floor(x);
  const top = Math.max(0, Math.floor(fromY));
  const bottom = Math.min(WORLD_HEIGHT - 1, Math.floor(toY));
  for (let py = top; py <= bottom; py++) {
    let solid = 0;
    for (let dx = -FOOT_HALF_WIDTH; dx <= FOOT_HALF_WIDTH; dx++) {
      if (isSolidPixel(mask, cx + dx, py)) solid++;
    }
    if (solid >= MIN_FOOT_SUPPORT) return py;
  }
  return null;
}

/**
 * Nova posição y do centro do personagem em x, depois de cair até o apoio.
 * Só desce (nunca sobe). null se não há apoio abaixo até o fundo do mapa.
 */
export function settlePlayerY(mask: Uint8Array, x: number, currentY: number): number | null {
  // Começa uma linha abaixo dos pés: um personagem já apoiado devolve o mesmo y.
  const surface = findFootSupportY(mask, x, Math.floor(currentY) + PLAYER_RADIUS + 1);
  return surface === null ? null : surface - PLAYER_RADIUS - 1;
}

/** Corpo (círculo de raio PLAYER_RADIUS) sem terreno sólido na posição (x, y). */
export function isBodyClear(mask: Uint8Array, x: number, y: number): boolean {
  for (let dy = -PLAYER_RADIUS; dy <= PLAYER_RADIUS; dy++) {
    for (let dx = -PLAYER_RADIUS; dx <= PLAYER_RADIUS; dx++) {
      if (dx * dx + dy * dy > PLAYER_RADIUS * PLAYER_RADIUS) continue;
      if (isSolidPixel(mask, x + dx, y + dy)) return false;
    }
  }
  return true;
}

export interface HorizontalStep {
  moved: boolean;
  x: number;
  y: number;
  /** true se o personagem caiu para fora do mapa (abismo). */
  fellOut: boolean;
}

/**
 * Um passo horizontal de MOVE_STEP_PX. Sobe até MAX_CLIMB_PX, não atravessa parede nem teto.
 * Sem chão na faixa de subida, cai pela nova coluna (ou morre no abismo).
 */
export function stepPlayerHorizontal(mask: Uint8Array, x: number, y: number, direction: Facing): HorizontalStep {
  const dir = direction === "right" ? 1 : -1;
  const nextX = Math.min(WORLD_WIDTH - PLAYER_RADIUS, Math.max(PLAYER_RADIUS, x + dir * MOVE_STEP_PX));
  if (nextX === x) return { moved: false, x, y, fellOut: false };

  const feetY = y + PLAYER_RADIUS;
  const support = findFootSupportY(mask, nextX, feetY + 1 - MAX_CLIMB_PX, feetY + 1 + MAX_CLIMB_PX);
  if (support !== null) {
    const nextY = support - PLAYER_RADIUS - 1;
    if (!isBodyClear(mask, nextX, nextY)) return { moved: false, x, y, fellOut: false };
    return { moved: true, x: nextX, y: nextY, fellOut: false };
  }

  // Sem chão ao alcance: o personagem cai pela nova coluna.
  const fallY = settlePlayerY(mask, nextX, y);
  if (fallY === null) return { moved: true, x: nextX, y: WORLD_HEIGHT + PLAYER_RADIUS, fellOut: true };
  return { moved: true, x: nextX, y: fallY, fellOut: false };
}
