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

/** Fortaleza: plataformas laterais, muralha central e uma plataforma flutuante sobre ela. */
function fortressSolid(x: number, y: number): boolean {
  if (y >= 540 && ((x >= 110 && x <= 560) || (x >= 1040 && x <= 1490))) return true;
  if (y >= 350 && x >= 735 && x <= 865) return true;
  return y >= 215 && y <= 248 && x >= 700 && x <= 900;
}

/** Ruínas Celestes: ilhas flutuantes em camadas, sem chão contínuo na base. */
function skyruinsSolid(x: number, y: number): boolean {
  if (y >= 520 && y <= 610 && ((x >= 100 && x <= 470) || (x >= 1130 && x <= 1500))) return true;
  if (y >= 620 && y <= 685 && ((x >= 490 && x <= 650) || (x >= 950 && x <= 1110))) return true;
  return y >= 335 && y <= 410 && x >= 690 && x <= 910;
}

/** Caldeira Vulcânica: vale de basalto no centro, bordas altas e dois pilares que sobem do vale. */
function volcanoSolid(x: number, y: number): boolean {
  if (x >= 560 && x <= 1040) {
    if (y >= 660) return true;
    return y >= 370 && ((x >= 675 && x <= 735) || (x >= 865 && x <= 925));
  }
  return y >= 480;
}

function isSolidInMap(mapId: MapId, x: number, y: number): boolean {
  switch (mapId) {
    case "meadow":
      return y >= meadowSurface(x);
    case "canyon":
      return canyonSolid(x, y);
    case "islands":
      return islandsSolid(x, y);
    case "fortress":
      return fortressSolid(x, y);
    case "skyruins":
      return skyruinsSolid(x, y);
    case "volcano":
      return volcanoSolid(x, y);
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
function isFootRowSolid(mask: Uint8Array, x: number, row: number): boolean {
  const cx = Math.floor(x);
  let solid = 0;
  for (let dx = -FOOT_HALF_WIDTH; dx <= FOOT_HALF_WIDTH; dx++) {
    if (isSolidPixel(mask, cx + dx, row)) solid++;
  }
  return solid >= MIN_FOOT_SUPPORT;
}

export function findFootSupportY(mask: Uint8Array, x: number, fromY: number, toY = WORLD_HEIGHT - 1): number | null {
  const top = Math.max(0, Math.floor(fromY));
  const bottom = Math.min(WORLD_HEIGHT - 1, Math.floor(toY));
  for (let py = top; py <= bottom; py++) {
    if (isFootRowSolid(mask, x, py)) return py;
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

/** Há terreno sólido no retângulo de colunas [x0, x1] e linhas [y0, y1] (inclusive). */
function hasSolidInBox(mask: Uint8Array, x0: number, x1: number, y0: number, y1: number): boolean {
  const left = Math.floor(Math.min(x0, x1));
  const right = Math.floor(Math.max(x0, x1));
  for (let py = Math.floor(y0); py <= Math.floor(y1); py++) {
    for (let px = left; px <= right; px++) {
      if (isSolidPixel(mask, px, py)) return true;
    }
  }
  return false;
}

/**
 * Corpo ao caminhar, em duas faixas estreitas em vez do círculo inteiro (que travava em qualquer subida
 * acima de ~32°, porque a borda da frente do círculo batia no chão que ainda não era apoio):
 * - coluna central (x ± 2), do peito até MAX_CLIMB_PX acima dos pés: é a faixa que decide se o degrau ou a
 *   rampa cabe. Os pés assentam na superfície, então a coluna central não enxerga o chão à frente;
 * - faixa da frente (as duas colunas da borda do círculo), da cabeça até o peito: para o corpo em paredes
 *   e tetos antes de encostar no desenho.
 * (x, nextY) é o centro candidato; dir é +1 (direita) ou -1 (esquerda).
 */
export function isWalkShaftClear(mask: Uint8Array, x: number, nextY: number, dir: 1 | -1): boolean {
  void dir;
  const feetY = nextY + PLAYER_RADIUS;
  const chestY = nextY - 0.6 * PLAYER_RADIUS;
  // Só o teto bloqueia: a faixa central (x ± 2) do peito até MAX_CLIMB_PX acima dos pés.
  // A inclinação não é checada aqui: a busca de degrau (MICRO_CLIMB_PX por pixel) recusa o que é mais
  // íngreme que MAX_WALK_SLOPE_DEG. A cabeça não bloqueia, então o personagem encosta nos pés na curva.
  return !hasSolidInBox(mask, x - 2, x + 2, chestY, feetY - MAX_CLIMB_PX);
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
 * Um passo horizontal de MOVE_STEP_PX, feito em micro-passos de 1 px. Em cada um, o personagem assenta
 * na superfície mais alta perto dos pés (no máximo MAX_CLIMB_PX de subida no passo inteiro). Para na
 * primeira parede ou teto (o progresso anterior fica). Sem chão ao alcance, cai pela nova coluna.
 */
export function stepPlayerHorizontal(mask: Uint8Array, x: number, y: number, direction: Facing): HorizontalStep {
  const dir = direction === "right" ? 1 : -1;
  const target = Math.min(WORLD_WIDTH - PLAYER_RADIUS, Math.max(PLAYER_RADIUS, x + dir * MOVE_STEP_PX));
  if (target === x) return { moved: false, x, y, fellOut: false };

  let cx = x;
  let cy = y;
  let moved = false;
  const micro = Math.abs(target - x);
  for (let i = 0; i < micro; i++) {
    const nx = cx + dir;
    const feetY = cy + PLAYER_RADIUS;
    // Janela de degrau: MICRO_CLIMB_PX acima dos pés (inclinação máxima) até MAX_CLIMB_PX abaixo (descida).
    const top = feetY - MICRO_CLIMB_PX;
    const support = findFootSupportY(mask, nx, top, feetY + MAX_CLIMB_PX);
    if (support === null) {
      // Sem chão ao alcance: se o corpo ainda não bate em nada, cai pela nova coluna.
      if (!isWalkShaftClear(mask, nx, cy, dir)) break;
      const fallY = settlePlayerY(mask, nx, cy);
      if (fallY === null) return { moved: true, x: nx, y: WORLD_HEIGHT + PLAYER_RADIUS, fellOut: true };
      return { moved: true, x: nx, y: fallY, fellOut: false };
    }
    // Apoio logo no topo da janela com sólido também acima dele: é uma parede, não um degrau.
    if (support === top && isFootRowSolid(mask, nx, top - 1)) break;
    const nextY = support - PLAYER_RADIUS - 1;
    if (!isWalkShaftClear(mask, nx, nextY, dir)) break;
    cx = nx;
    cy = nextY;
    moved = true;
  }
  return moved ? { moved: true, x: cx, y: cy, fellOut: false } : { moved: false, x, y, fellOut: false };
}

/** Distância horizontal (px) das amostras de terreno em x - dx e x + dx. */
export const SLOPE_SAMPLE_DX = 8;
/** Inclinação máxima que o personagem sobe andando, em graus (acima disso, o terreno é parede). */
export const MAX_WALK_SLOPE_DEG = 75;
/**
 * Subida máxima por pixel andado: tan(MAX_WALK_SLOPE_DEG) arredondado para cima. Como cada passo é de 1 px,
 * é isso que limita a inclinação: um terreno mais íngreme sobe mais que isso por pixel e a busca de degrau
 * não o encontra, então o passo para na parede.
 */
export const MICRO_CLIMB_PX = Math.ceil(Math.tan((MAX_WALK_SLOPE_DEG * Math.PI) / 180));
/** Limite da inclinação do personagem e da mira em terreno íngreme, em graus. */
export const MAX_TERRAIN_SLOPE_DEG = 65;
/** Janela vertical (px) em torno dos pés onde a superfície é procurada. */
const SLOPE_SEARCH_PX = 22;

/** Superfície mais próxima de footY na coluna x: pixel sólido com vazio logo acima. null se não há. */
function nearestSurfaceY(mask: Uint8Array, x: number, footY: number): number | null {
  const px = Math.floor(x);
  for (let d = 0; d <= SLOPE_SEARCH_PX; d++) {
    const candidates = d === 0 ? [footY] : [footY - d, footY + d];
    for (const py of candidates) {
      if (isSolidPixel(mask, px, py) && !isSolidPixel(mask, px, py - 1)) return py;
    }
  }
  return null;
}

/**
 * Inclinação do chão sob o personagem centrado em (x, y), em graus.
 * Positivo = o chão desce para a direita; negativo = sobe para a direita. Limitada a ±MAX_TERRAIN_SLOPE_DEG.
 * Lado sem chão (borda de ilha ou cratera) usa footY como referência. Sem chão nenhum: 0.
 */
export function computeTerrainSlopeDeg(mask: Uint8Array, x: number, y: number): number {
  const footY = Math.floor(y + PLAYER_RADIUS);
  const left = nearestSurfaceY(mask, x - SLOPE_SAMPLE_DX, footY);
  const right = nearestSurfaceY(mask, x + SLOPE_SAMPLE_DX, footY);
  if (left === null && right === null) return 0;

  const yLeft = left ?? footY;
  const yRight = right ?? footY;
  const deg = Math.atan2(yRight - yLeft, 2 * SLOPE_SAMPLE_DX) * (180 / Math.PI);
  const clamped = Math.min(MAX_TERRAIN_SLOPE_DEG, Math.max(-MAX_TERRAIN_SLOPE_DEG, deg));
  // + 0 converte -0 em 0 para o resultado ser estável em comparações.
  return Math.round(clamped * 10) / 10 + 0;
}
