import type { ItemId } from "@ddtank/shared";

/** Cores da paleta de ícones: contorno escuro, latão, vermelho, branco e ciano. */
const K = "#1a0d06";
const Y = "#fde047";
const G = "#f59e0b";
const S = "#94a3b8";
const R = "#ef4444";
const RH = "#fecaca";
const W = "#f8fafc";
const C = "#38bdf8";
const O = "#fb923c";
const BR = "#a16207";

/** Um retângulo na grade 16×16: x, y, largura, altura (inteiros) e cor. */
type Px = readonly [number, number, number, number, string];

/** Dois projéteis dourados com rastro. */
const DOUBLE_SHOT: Px[] = [
  ...[3, 9].flatMap((bx): Px[] => [
    [bx - 1, 1, 6, 9, K],
    [bx, 2, 4, 5, Y],
    [bx, 7, 4, 2, S],
    [bx + 1, 2, 1, 1, "#fff7c2"],
    [bx + 1, 11, 2, 2, O],
  ]),
];

/** Bomba com pavio e faísca: +50% de dano. */
const DAMAGE_BOOST: Px[] = [
  [3, 6, 10, 9, K],
  [4, 7, 8, 7, R],
  [5, 8, 2, 2, RH],
  [9, 4, 1, 3, BR],
  [10, 1, 2, 2, Y],
  [11, 2, 1, 1, "#fff7c2"],
];

/** Aviãozinho de papel voando para cima, com rastro ciano. */
const TELEPORT: Px[] = [
  [2, 9, 2, 2, C],
  [4, 7, 2, 2, C],
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i): Px => [3 + i, 12 - i, 3, 2, W]),
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i): Px => [4 + i, 11 - i, 1, 1, C]),
];

/** Maleta médica branca com cruz vermelha. */
const HEAL: Px[] = [
  [5, 0, 6, 2, K],
  [5, 0, 1, 4, K],
  [10, 0, 1, 4, K],
  [1, 4, 14, 10, K],
  [2, 5, 12, 8, W],
  [7, 5, 2, 6, R],
  [5, 7, 6, 2, R],
];

/** Cadeado dourado com argola: slots bloqueados. */
const LOCK: Px[] = [
  [4, 0, 8, 2, K],
  [3, 0, 2, 6, K],
  [11, 0, 2, 6, K],
  [2, 6, 12, 9, K],
  [3, 7, 10, 7, G],
  [7, 9, 2, 3, K],
];

const ICONS: Record<ItemId, Px[]> = {
  double_shot: DOUBLE_SHOT,
  damage_boost: DAMAGE_BOOST,
  teleport: TELEPORT,
  heal: HEAL,
};

/** Seta apontando para a esquerda (1) ou para a direita (-1), em degraus de pixel. */
function arrow(dir: 1 | -1): Px[] {
  // A ponta fica do lado da seta; a base (coluna mais alta) fica do lado oposto.
  const out: Px[] = [];
  for (let c = 0; c < 6; c++) {
    const x = dir === 1 ? 5 + c : 10 - c;
    out.push([x, 7 - c, 1, 3 + 2 * c, K]);
  }
  for (let c = 0; c < 5; c++) {
    const x = dir === 1 ? 6 + c : 9 - c;
    out.push([x, 8 - c, 1, 1 + 2 * c, W]);
  }
  return out;
}

/** Alto-falante: ligado (com ondas) ou mudo (com X). */
function speaker(muted: boolean): Px[] {
  const base: Px[] = [
    [1, 5, 4, 7, K],
    [2, 6, 2, 5, W],
    [5, 2, 2, 11, K],
    [6, 3, 1, 9, W],
  ];
  if (muted) {
    const x: Px[] = [];
    for (let i = 0; i < 5; i++) {
      x.push([10 + i, 5 + i, 1, 1, R], [14 - i, 5 + i, 1, 1, R]);
    }
    return [...base, ...x];
  }
  return [...base, [9, 5, 1, 7, Y], [12, 3, 1, 11, Y]];
}

/** Desenha uma lista de retângulos na grade 16×16 com bordas nítidas. */
function PixelGrid({ rects, size }: { rects: readonly Px[]; size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      shapeRendering="crispEdges"
      className="shrink-0"
      style={{ imageRendering: "pixelated" }}
    >
      {rects.map(([x, y, w, h, fill], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} fill={fill} />
      ))}
    </svg>
  );
}

/** Ícone pixel art 16×16 de um item do catálogo. */
export default function ItemIcon({ id, size = 28 }: { id: ItemId; size?: number }) {
  return <PixelGrid rects={ICONS[id]} size={size} />;
}

/** Ícones de interface: cadeado, alto-falante (ligado/mudo) e setas. */
export type UiIconKind = "lock" | "speaker" | "speaker-off" | "arrow-left" | "arrow-right";

export function UiIcon({ kind, size = 16 }: { kind: UiIconKind; size?: number }) {
  const rects =
    kind === "lock"
      ? LOCK
      : kind === "speaker"
        ? speaker(false)
        : kind === "speaker-off"
          ? speaker(true)
          : arrow(kind === "arrow-left" ? 1 : -1);
  return <PixelGrid rects={rects} size={size} />;
}
