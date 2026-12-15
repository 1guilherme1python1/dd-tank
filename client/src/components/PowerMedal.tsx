import { POWER_MAX_CHARGES } from "@ddtank/shared";

interface Props {
  /** Cargas acumuladas, de 0 a POWER_MAX_CHARGES. */
  charges: number;
  /** Power já armado para o próximo disparo. */
  armed: boolean;
  /** Verdadeiro só na vez do jogador local, em fase de mira e vivo. */
  enabled: boolean;
  onActivate(): void;
}

/** Posições (em %) das chamas que sobem pela borda quando o medalhão está pronto ou armado. */
const FLAME_SLOTS = [6, 24, 42, 60, 78];

/**
 * Medalhão POWER na diagonal. Três estados: carregando (líquido sobe com as cargas),
 * pronto (pisca em chamas, clicável) e armado (dourado, aguardando o disparo).
 */
export default function PowerMedal({ charges, armed, enabled, onActivate }: Props) {
  const ready = !armed && charges >= POWER_MAX_CHARGES;
  const state = armed ? "armed" : ready ? "ready" : "loading";
  const fill = Math.min(1, Math.max(0, charges / POWER_MAX_CHARGES));
  const label = armed ? "PRONTO!" : ready ? "ATIVAR" : `${Math.min(charges, POWER_MAX_CHARGES)}/${POWER_MAX_CHARGES}`;
  const canActivate = enabled && ready;

  return (
    <>
      <div className={`power-medal power-medal--${state} absolute inset-0`}>
        {(ready || armed) &&
          FLAME_SLOTS.map((left, i) => (
            <span key={left} className="power-flame" style={{ left: `${left}%`, animationDelay: `${i * 0.12}s` }} />
          ))}
      </div>
      <button
        type="button"
        aria-label={armed ? "Power armado: dispare com Espaço" : "Ativar POWER (tecla B)"}
        disabled={!canActivate}
        onClick={onActivate}
        className="pixel-medal relative h-full w-full select-none touch-none transition-transform active:translate-y-[3px] disabled:cursor-default"
      >
        <span className="pixel-medal-rim absolute inset-0" />
        <span className="pixel-medal-face absolute inset-[5px] flex flex-col items-center justify-center overflow-hidden">
          <span className="power-liquid absolute inset-x-0 bottom-0" style={{ height: `${fill * 100}%` }} />
          <svg aria-hidden="true" viewBox="0 0 64 32" width="54" height="26" className="relative -mt-1">
            <path
              d="M4 11L24 16L22 23L10 19ZM60 11L40 16L42 23L54 19Z"
              fill="#fffbac"
              stroke="#893310"
              strokeWidth="2"
            />
            <path
              d="M30 2H46L35 12H44L22 31L27 19H17Z"
              stroke="#66210c"
              strokeWidth="3"
              strokeLinejoin="round"
              fill="#ffe021"
            />
            <path d="M31 4H41L31 8L22 17Z M31 14H39L28 24Z" fill="white" />
          </svg>
          <span
            className="pixel-font relative text-[11px] text-[#3b1d05]"
            style={{ transform: "rotate(-7deg)", textShadow: "1px 1px 0 #fff3b0" }}
          >
            POWER
          </span>
          <span className="pixel-label relative mt-1 text-[12px] text-[#5a2d07]" style={{ transform: "rotate(-7deg)" }}>
            {label}
          </span>
        </span>
      </button>
    </>
  );
}
