import { getAimAngleBounds, type Facing } from "@ddtank/shared";

const SIZE = 88;
const C = 44;
const R = 31;
const INK = "#1a0d06";

/** Ponto na circunferência para um ângulo em graus (0 = direita, 90 = cima), já espelhado pela direção. */
function point(deg: number, facing: Facing, radius: number): [number, number] {
  const a = (facing === "right" ? deg : 180 - deg) * (Math.PI / 180);
  return [C + radius * Math.cos(a), C - radius * Math.sin(a)];
}

/** Octógono regular de raio r: aro de latão em vez de círculo liso. */
function octagon(r: number): string {
  return Array.from({ length: 8 }, (_, k) => {
    const a = ((22.5 + 45 * k) * Math.PI) / 180;
    return `${(C + r * Math.cos(a)).toFixed(1)},${(C - r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
}

/** Transferidor de mira em latão pixel art: aro octogonal, marcações em degraus, zona verde e ponteiro. */
export default function AngleDial({
  angle,
  facing,
  slopeAngle,
}: {
  angle: number;
  facing: Facing;
  /** Inclinação do terreno sob o personagem: gira a zona de mira permitida. */
  slopeAngle: number;
}) {
  const [nx, ny] = point(angle, facing, R - 3);
  const bounds = getAimAngleBounds(facing, slopeAngle);
  // Zona permitida: arco verde do mínimo ao máximo do cone, em degraus de pixel.
  const zoneSteps = 24;
  const zone = Array.from({ length: zoneSteps + 1 }, (_, i) => {
    const deg = bounds.min + ((bounds.max - bounds.min) * i) / zoneSteps;
    const [px, py] = point(deg, facing, R + 2);
    return `${Math.round(px)},${Math.round(py)}`;
  }).join(" ");

  // Setor sombreado do lado para onde a mira aponta.
  const sector =
    facing === "right"
      ? `M${C} ${C} L${C + 34} ${C + 12} A36 36 0 0 0 ${C + 12} ${C - 34} Z`
      : `M${C} ${C} L${C - 34} ${C + 12} A36 36 0 0 1 ${C - 12} ${C - 34} Z`;

  return (
    <div className="relative shrink-0 select-none" style={{ width: SIZE, height: SIZE }}>
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="h-full w-full"
        shapeRendering="crispEdges"
        aria-label={`Mira: ${angle} graus`}
      >
        {/* Aro de latão: octógono externo claro/escuro e miolo escuro */}
        <polygon points={octagon(43)} fill="#c98a3b" stroke={INK} strokeWidth="2" />
        <polygon points={octagon(41)} fill="#f6d27a" />
        <polygon points={octagon(37)} fill="#1f1008" stroke={INK} strokeWidth="2" />

        <path d={sector} fill="rgba(250, 204, 21, 0.22)" />
        <polyline
          points={zone}
          fill="none"
          stroke="#4ade80"
          strokeWidth="3"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        <line x1="8" y1={C} x2="80" y2={C} stroke="rgba(246,210,122,0.2)" strokeWidth="1" />
        <line x1={C} y1="8" x2={C} y2="80" stroke="rgba(246,210,122,0.2)" strokeWidth="1" />
        {Array.from({ length: 12 }).map((_, i) => {
          const [x1, y1] = point(i * 30, facing, R + 1);
          const [x2, y2] = point(i * 30, facing, R + 6);
          const major = i % 3 === 0;
          return (
            <line
              key={i}
              x1={Math.round(x1)}
              y1={Math.round(y1)}
              x2={Math.round(x2)}
              y2={Math.round(y2)}
              stroke={major ? "#f6d27a" : "#c98a3b"}
              strokeWidth={major ? 2 : 1}
            />
          );
        })}
        <line
          x1={C}
          y1={C}
          x2={Math.round(nx)}
          y2={Math.round(ny)}
          stroke="#fde047"
          strokeWidth="3"
          strokeLinecap="square"
        />
        <rect x={Math.round(nx) - 1} y={Math.round(ny) - 1} width="3" height="3" fill="#ffffff" />
        <rect x={C - 4} y={C - 4} width="8" height="8" fill="#c98a3b" stroke={INK} strokeWidth="2" />
      </svg>
      <span
        className="pixel-font pointer-events-none absolute inset-x-0 bottom-[14px] text-center text-[9px] leading-none text-amber-100 pixel-outline"
      >
        {angle}°
      </span>
    </div>
  );
}
