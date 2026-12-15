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
          <span
            className="pixel-font relative text-[11px] text-[#3b1d05]"
            style={{ transform: "rotate(-14deg)", textShadow: "1px 1px 0 #fff3b0" }}
          >
            POWER
          </span>
          <span
            className="pixel-label relative mt-1 text-[12px] text-[#5a2d07]"
            style={{ transform: "rotate(-14deg)" }}
          >
            {label}
          </span>
        </span>
      </button>
    </>
  );
}
