import type { ItemId } from "@ddtank/shared";

/** Cores da paleta de ícones: contorno escuro, latão, vermelho, branco e ciano. */
const K = "#1a0d06";
const Y = "#fde047";
const G = "#f59e0b";
const R = "#ef4444";
const W = "#f8fafc";
const C = "#38bdf8";

/** Um retângulo na grade 16×16: x, y, largura, altura (inteiros) e cor. */
type Px = readonly [number, number, number, number, string];

/** Alfabeto 3×5 mínimo para os rótulos das habilidades de combate (+, x, P e dígitos). */
const GLYPHS: Record<string, readonly string[]> = {
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"],
  "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "111", "001", "111"],
  "6": ["111", "100", "111", "101", "111"],
  "7": ["111", "001", "010", "010", "010"],
  "8": ["111", "101", "111", "101", "111"],
  "9": ["111", "101", "111", "001", "111"],
  "+": ["000", "010", "111", "010", "000"],
  x: ["000", "101", "010", "101", "000"],
  P: ["110", "101", "110", "100", "100"],
};

/** Escreve um rótulo centralizado na grade 16×16 (linhas 5 a 9), uma cor só. */
function label(text: string, color: string): Px[] {
  const chars = [...text];
  const width = chars.reduce((sum, ch) => sum + (GLYPHS[ch]?.[0].length ?? 0), 0) + (chars.length - 1);
  let x = Math.floor((16 - width) / 2);
  const out: Px[] = [];
  for (const ch of chars) {
    const rows = GLYPHS[ch] ?? [];
    rows.forEach((row, ry) => {
      [...row].forEach((bit, cx) => {
        if (bit === "1") out.push([x + cx, 5 + ry, 1, 1, color]);
      });
    });
    x += (rows[0]?.length ?? 0) + 1;
  }
  return out;
}

/** Placa de habilidade de combate: moldura escura, fundo colorido e rótulo dourado. */
function combatPlate(text: string, fill: string): Px[] {
  return [
    [0, 0, 16, 16, K],
    [1, 1, 14, 14, fill],
    [1, 1, 14, 1, "#fff7c2"],
    ...label(text, Y),
  ];
}

/** Habilidades de combate (barra lateral): +2, +1, x3 e Power de 50% a 10%. */
const ATTACK_PLUS_2: Px[] = combatPlate("+2", "#c2410c");
const ATTACK_PLUS_1: Px[] = combatPlate("+1", "#b45309");
const TRIDENT_X3: Px[] = combatPlate("x3", "#0e7490");
const POWER_PLATE = (percent: number): Px[] => combatPlate(`P${percent}`, "#6d28d9");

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

/** Cristal de gelo azul: losango com faceta central e brilho. */
const ICE_HALF = [1, 2, 3, 4, 5, 5, 6, 6, 5, 5, 4, 3, 2, 1];
const ICE_LIGHT = "#bae6fd";
const ICE_DARK = "#0284c7";
const ICE: Px[] = [
  ...ICE_HALF.map((h, i): Px => [8 - h - 1, 1 + i, 2 * h + 2, 1, K]),
  ...ICE_HALF.flatMap((h, i): Px[] => {
    const y = 1 + i;
    const row: Px[] = [[8 - h, y, 2 * h, 1, C]];
    if (h >= 3) row.push([8 - h, y, 2, 1, ICE_LIGHT]);
    return row;
  }),
  [7, 3, 1, 8, ICE_DARK],
];

/** Fantasma lilás: contorno escuro, corpo, olhos e barra de brilho. Some para os inimigos. */
const GHOST_BODY = "#c084fc";
const GHOST_LIGHT = "#e9d5ff";
const GHOST_DARK = "#6b21a8";
const INVISIBLE: Px[] = [
  [4, 1, 8, 1, K],
  [3, 2, 1, 10, K],
  [12, 2, 1, 10, K],
  [4, 2, 8, 10, GHOST_BODY],
  [5, 3, 2, 1, GHOST_LIGHT],
  [6, 5, 1, 2, GHOST_DARK],
  [9, 5, 1, 2, GHOST_DARK],
  ...[4, 6, 8, 10].map((x): Px => [x, 12, 1, 1, GHOST_BODY]),
  ...[3, 5, 7, 9, 11].map((x): Px => [x, 12, 1, 1, K]),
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
  attack_plus_2: ATTACK_PLUS_2,
  trident_x3: TRIDENT_X3,
  attack_plus_1: ATTACK_PLUS_1,
  power_50: POWER_PLATE(50),
  power_40: POWER_PLATE(40),
  power_30: POWER_PLATE(30),
  power_20: POWER_PLATE(20),
  power_10: POWER_PLATE(10),
  teleport: TELEPORT,
  heal: HEAL,
  ice: ICE,
  invisible: INVISIBLE,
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
