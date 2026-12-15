import { useId } from "react";
import { COMBAT_POWER_PERCENT, isCombatItem, type ItemId } from "@ddtank/shared";

// Luz, esmalte e fundo de cada habilidade.
const colors: Record<ItemId, [string, string, string]> = {
  power_10: ["#baffcf", "#10de9e", "#024646"],
  power_20: ["#bafaff", "#12bcff", "#092479"],
  power_30: ["#efc9ff", "#b05aff", "#350782"],
  power_40: ["#fff493", "#ffad13", "#922302"],
  power_50: ["#ffdd87", "#ff432c", "#850527"],
  attack_plus_1: ["#fff5aa", "#ffc022", "#863206"],
  attack_plus_2: ["#ffe9ad", "#ff703b", "#9c103b"],
  trident_x3: ["#bbfeff", "#16c4ef", "#103887"],
  heal: ["#ffe3db", "#ff5861", "#8e092b"],
  ice: ["#c5fffd", "#22dcff", "#143d95"],
  invisible: ["#ffdeff", "#ba78ff", "#44218a"],
  teleport: ["#ddffae", "#43e1a2", "#046578"],
};

// Números vetoriais com altura e espessura fixas, inclusive sem fontes instaladas.
const glyphs: Record<string, string> = {
  "0": "M0 6L4 1H13L17 5V19L13 24H4L0 20ZM6 7V18H11V7Z",
  "1": "M1 6L8 1H14V19H17V24H1V19H7V9L1 12Z",
  "2": "M0 9V5L4 1H14L17 4V12L6 19H17V24H0V16L11 9V6H6V9Z",
  "3": "M0 1H14L17 4V10L14 12L17 15V20L13 24H0V19H11V15H4V10H11V6H0Z",
  "4": "M6 1H12L6 14H10V9H16V14H18V19H16V24H10V19H0V14Z",
  "5": "M1 1H17V6H6V10H14L17 13V20L13 24H0V19H11V15H0Z",
  "+": "M6 4H12V10H18V16H12V22H6V16H0V10H6Z",
  "×": "M0 8L4 4L9 9L14 4L18 8L13 13L18 18L14 22L9 17L4 22L0 18L5 13Z",
  "%": "M0 4L2 2H6L8 4V10L6 12H2L0 10ZM3 5V9H5V5ZM10 15L12 13H16L18 15V21L16 23H12L10 21ZM13 16V20H15V16ZM0 23L14 2H18L4 23Z",
};

function Inscription({ label, fill }: { label: string; fill: string }) {
  const percent = label.endsWith("%");
  return (
    <g
      transform={percent ? "translate(7 29) skewX(-10) scale(.96 1)" : "translate(12 28) skewX(-10) scale(1.18 1.05)"}
      fillRule="evenodd"
    >
      {[...label].map((ch, i) => (
        <g key={i} transform={`translate(${20 * i} 0)`}>
          <path d={glyphs[ch]} transform="translate(0 2)" fill="#140921" stroke="#140921" strokeWidth="4" />
          <path d={glyphs[ch]} fill={fill} stroke="#190d28" strokeWidth="3.6" paintOrder="stroke" />
        </g>
      ))}
    </g>
  );
}

function SymbolArt({
  id,
  metal,
  light,
  mid,
  dark,
}: {
  id: ItemId;
  metal: string;
  light: string;
  mid: string;
  dark: string;
}) {
  const ink = "#160f2c";
  const power = isCombatItem(id) && COMBAT_POWER_PERCENT[id];
  if (power)
    return (
      <>
        <path
          d="M10 44Q3 32 10 17L16 26Q17 12 31 5L29 16L46 4L42 21L53 16L50 29L61 25L53 46Z"
          fill={mid}
          stroke={dark}
          strokeWidth="2"
        />
        <path d="M13 39L11 27L21 32Q18 20 25 16L26 25L42 12L37 27L49 23L43 38Z" fill={light} />
        <path d="M30 9L47 8L35 21L45 20L20 43L26 28L17 29Z" fill="#ff9c14" stroke={ink} strokeWidth="3" />
        <path d="M30 9L47 8L35 21L45 20L20 43L26 28L17 29Z" fill="#ffe435" />
        <path d="M31 10L43 9L31 14L21 26Z M32 23L42 21L26 34Z" fill="#fffddb" />
        <Inscription label={power + "%"} fill={metal} />
      </>
    );
  if (isCombatItem(id)) {
    const fan = id === "trident_x3";
    const points = fan
      ? [
          [15, 24],
          [32, 15],
          [46, 27],
        ]
      : id === "attack_plus_1"
        ? [
            [22, 23],
            [38, 16],
          ]
        : [
            [11, 25],
            [24, 20],
            [38, 15],
          ];
    return (
      <>
        {points.map(([x, y], i) => (
          <g key={i}>
            <path
              d={`M${x - 6} ${y - 2}L${fan ? 32 : x - 21} 42L${x + 6} ${y + 3}Z`}
              fill={light}
              stroke={dark}
              strokeWidth="2"
            />
            <circle cx={x} cy={y} r="8" fill={mid} stroke={ink} strokeWidth="2.5" />
            <circle cx={x} cy={y - 1} r="6" fill={metal} />
            <circle cx={x - 2} cy={y - 3} r="2.6" fill="#fff" />
          </g>
        ))}
        <Inscription label={fan ? "×3" : id === "attack_plus_1" ? "+1" : "+2"} fill={metal} />
      </>
    );
  }
  switch (id) {
    case "teleport":
      return (
        <>
          <path d="M7 45L28 36M13 54L28 43" stroke={light} strokeWidth="3" />
          <path d="M6 31L56 11L44 54L31 44L22 52L20 39Z" fill={metal} stroke={ink} strokeWidth="3" />
          <path d="M20 39L53 14L27 40L22 50Z" fill="#3195d4" />
          <path d="M23 49L27 40L32 44Z" fill="#123c84" />
          <path d="M8 31L54 13L19 36Z M28 40L53 16L43 48Z" fill="#fff" />
        </>
      );
    case "heal":
      return (
        <>
          <path d="M22 24V15Q22 12 26 12H38Q42 12 42 15V24" stroke={ink} strokeWidth="9" fill="none" />
          <path d="M22 23V15Q22 12 26 12H38Q42 12 42 15V23" stroke={light} strokeWidth="4" fill="none" />
          <rect x="8" y="20" width="48" height="33" rx="7" fill="#ffdee0" stroke={ink} strokeWidth="3" />
          <rect x="10" y="22" width="44" height="17" rx="5" fill="#fff" />
          <path d="M28 25H36V32H44V40H36V48H28V40H20V32H28Z" fill="#f52a54" stroke="#961038" strokeWidth="1.6" />
          <path d="M29 28H35M23 35H29" stroke="#ffadad" strokeWidth="2" />
        </>
      );
    case "ice":
      return (
        <>
          <path d="M7 23L25 30L32 55L13 44ZM57 23L39 30L32 55L51 44Z" fill={metal} stroke={ink} strokeWidth="3" />
          <path d="M32 6L47 26L40 46L32 56L21 45L17 26Z" fill={mid} stroke={ink} strokeWidth="3" />
          <path d="M32 8L32 53L19 26Z" fill="#eaffff" />
          <path d="M32 9L45 26L32 21L19 26Z" fill="#fff" />
          <path d="M32 21L39 30L32 51L26 30Z" fill="#61edff" />
          <path d="M39 30L45 26L39 45L32 53Z" fill="#3469df" />
        </>
      );
    case "invisible":
      return (
        <>
          <path
            d="M9 51Q15 44 15 29C13 4 50 4 49 29Q48 43 56 49Q51 56 43 49L36 55L28 49L20 55Z"
            fill={metal}
            stroke={ink}
            strokeWidth="3"
          />
          <path d="M18 32Q17 13 34 13Q20 18 21 33Z" fill="white" />
          <path d="M20 26Q32 31 44 26L43 35Q32 46 21 35Z" fill={dark} />
          <path d="M23 30L30 33L29 36L25 35ZM41 30L34 33L35 36L39 35Z" fill="#fff" />
          <path d="M13 43L8 48M9 34L5 38M51 35L56 38" stroke={light} strokeWidth="2.5" />
        </>
      );
  }
}

/** Arte da mochila. Os rastros ocupam a diagonal e deixam o canto livre para o bônus. */
function Comets({ double, gold }: { double: boolean; gold: string }) {
  const heads = double
    ? [
        [24, 13],
        [39, 16],
        [52, 24],
      ]
    : [
        [30, 15],
        [47, 22],
      ];
  return (
    <>
      <path fill="#ffbb19" d="M0 55L9 34L7 47L24 16L16 44L45 9L28 39L59 19L34 43L48 39L15 54L0 64Z" />
      <path fill="#fff7b0" d="M0 61L12 37L9 51L35 19L18 46L49 26L12 56L9 63L8 57Z" />
      {heads.map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(40)`}>
          <path d="M-7 1Q-7 -9 0 -9Q8 -8 7 1L1 33L-3 20L-5 23Z" fill="#a92b0d" stroke="#6e1a04" strokeWidth="1.2" />
          <path d="M-6 0Q-5 -8 1 -7Q8 -6 6 2L1 31L-1 13L-4 18Z" fill="#ff850b" />
          <path d="M-4 1L-1 23L4 2Z" fill="#fffcb2" />
          <ellipse rx="5.5" ry="7" fill={gold} />
          <path d="M-4 1Q-4 -5 0 -5L-2 1Z" fill="white" />
        </g>
      ))}
      <path
        d="M3 13L10 16L13 9L14 16L21 18L14 20L12 28L10 20L3 23L7 18ZM48 3L50 8L56 10L50 11L48 16L47 11L42 10L47 8Z"
        fill="#fff7b0"
      />
      <g transform="translate(20 12) scale(.75 .85)">
        <Inscription label={double ? "+2" : "+1"} fill={gold} />
      </g>
    </>
  );
}

export default function ItemIcon({
  id,
  size = 28,
  compact = false,
  inventory = false,
}: {
  id: ItemId;
  size?: number;
  compact?: boolean;
  inventory?: boolean;
}) {
  const key = useId();
  const [light, mid, dark] = colors[id];
  return (
    <svg
      width={inventory ? "100%" : size}
      height={inventory ? "100%" : compact ? size * 0.75 : size}
      viewBox={compact ? "0 7 64 48" : "0 0 64 64"}
      aria-hidden="true"
      className={inventory ? "block" : "block shrink-0 rounded-[5px]"}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        <radialGradient id={key + "bg"} cx=".48" cy=".46" r=".72">
          <stop stopColor={mid} />
          <stop offset=".77" stopColor={dark} />
          <stop offset="1" stopColor="#11091e" />
        </radialGradient>
        <linearGradient id={key + "metal"} x2="0" y2="1">
          <stop stopColor="#fff" />
          <stop offset=".45" stopColor="#fff" />
          <stop offset=".52" stopColor={light} />
          <stop offset="1" stopColor={mid} />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx={inventory ? 0 : 7} fill={`url(#${key}bg)`} />
      <path
        d="M32 34L0 13L0 22ZM32 34L10 0L20 0ZM32 34L37 0L45 0ZM32 34L64 11L64 22ZM32 34L64 48L64 55ZM32 34L45 64L38 64ZM32 34L13 64L4 64ZM32 34L0 43L0 36Z"
        fill={light}
        opacity=".29"
      />
      <path
        d="M3 15L7 14L8 9L9 14L13 15L9 16L8 21L7 16ZM49 42L54 41L55 35L56 41L61 42L56 43L55 48L54 43Z"
        fill="#fff9b9"
      />
      {inventory && (id === "attack_plus_1" || id === "attack_plus_2") ? (
        <>
          <linearGradient id={key + "gold"} x2="0" y2="1">
            <stop stopColor="#fffece" />
            <stop offset=".43" stopColor="#ffe486" />
            <stop offset=".55" stopColor="#ff9d07" />
            <stop offset="1" stopColor="#ffdf78" />
          </linearGradient>
          <Comets double={id === "attack_plus_2"} gold={`url(#${key}gold)`} />
        </>
      ) : (
        <g transform={compact && !isCombatItem(id) ? "translate(9 4) scale(.85)" : undefined}>
          <SymbolArt id={id} light={light} mid={mid} dark={dark} metal={`url(#${key}metal)`} />
        </g>
      )}
      {!inventory && !compact && (
        <rect x="1" y="1" width="62" height="62" rx="7" fill="none" stroke={light} strokeWidth="2" opacity=".73" />
      )}
    </svg>
  );
}

/** Cores da paleta de ícones: contorno escuro, latão, vermelho, branco e ciano. */
const K = "#1a0d06";
const Y = "#fde047";
const G = "#f59e0b";
const R = "#ef4444";
const W = "#f8fafc";
/** Um retângulo na grade 16×16: x, y, largura, altura (inteiros) e cor. */
type Px = readonly [number, number, number, number, string];

/** Cadeado dourado com argola: slots bloqueados. */
const LOCK: Px[] = [
  [4, 0, 8, 2, K],
  [3, 0, 2, 6, K],
  [11, 0, 2, 6, K],
  [2, 6, 12, 9, K],
  [3, 7, 10, 7, G],
  [7, 9, 2, 3, K],
];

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
