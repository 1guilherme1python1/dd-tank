import { useEffect, useRef } from "react";
import { chargePower } from "../lib/power";

interface Props {
  /** performance.now() do início da carga local, ou null quando não está carregando. */
  startedAt: number | null;
  /** Força do último tiro do PRÓPRIO jogador (tiros dos outros não entram aqui). */
  myLastPower: number | null;
}

/** Marcações a cada 10 unidades (0..100). */
const TICKS = [10, 20, 30, 40, 50, 60, 70, 80, 90];

/**
 * Barra de força. Durante a carga local, o preenchimento sobe a cada quadro (width direto, sem
 * transição CSS, que travaria as atualizações do requestAnimationFrame). Fora dela, fica zerado
 * e mostra só o pino e o número do último tiro do próprio jogador.
 */
export default function PowerBar({ startedAt, myLastPower }: Props) {
  const fillRef = useRef<HTMLDivElement>(null);
  const valueRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (startedAt === null) {
      if (fillRef.current) fillRef.current.style.width = "0%";
      return;
    }
    let raf = 0;
    const paint = () => {
      const power = chargePower(performance.now() - startedAt);
      if (fillRef.current) fillRef.current.style.width = `${power}%`;
      if (valueRef.current) valueRef.current.textContent = String(power);
      raf = window.requestAnimationFrame(paint);
    };
    paint();
    return () => window.cancelAnimationFrame(raf);
  }, [startedAt]);

  const charging = startedAt !== null;

  return (
    <div className="flex w-full flex-col gap-1">
      <div className="pixel-label flex items-center justify-between text-[13px] uppercase tracking-wide text-amber-100">
        <span className="pixel-outline">{charging ? "Carregando força" : "Força"}</span>
        <span className="pixel-font border-2 border-[#1b0d06] bg-[#1a0d07] px-1.5 py-0.5 text-[9px] text-amber-200">
          {/* Durante a carga o valor vem do quadro de animação; fora dela, mostra o último tiro próprio. */}
          <span ref={valueRef}>{charging ? "" : (myLastPower ?? "—")}</span>
        </span>
      </div>

      <div className="pixel-bar-track h-[22px] w-full">
        {/* Preenchimento direto: largura em % do trilho, acima do fundo e abaixo das marcações. */}
        <div
          ref={fillRef}
          className="absolute bottom-0 left-0 top-0 z-[1]"
          style={{
            width: "0%",
            background: "linear-gradient(90deg, #b91c1c 0%, #ef4444 35%, #f97316 65%, #facc15 100%)",
          }}
        >
          {/* Brilho pixelado de 2 px no topo e textura de blocos. */}
          <div className="absolute left-0 right-0 top-0 h-[2px] bg-white/60" />
          <div
            className="absolute inset-0"
            style={{ background: "repeating-linear-gradient(90deg, transparent 0 7px, rgba(0,0,0,0.3) 7px 8px)" }}
          />
        </div>
        {TICKS.map((t) => (
          <div key={t} className="absolute top-0 z-[2] h-full w-[2px] bg-[#1a0d06]/70" style={{ left: `${t}%` }} />
        ))}
        {myLastPower !== null && !charging && (
          <div
            className="absolute -top-[3px] bottom-[-3px] z-[3] w-[4px] border border-[#1a0d06] bg-[#fde047]"
            style={{ left: `calc(${myLastPower}% - 2px)` }}
            title={`Seu último tiro: ${myLastPower}`}
          />
        )}
      </div>

      {/* Números das marcações, alinhados às linhas da barra. */}
      <div className="pixel-label relative h-3 w-full text-[11px] text-amber-100/90">
        {TICKS.map((t) => (
          <span key={t} className="absolute top-0 -translate-x-1/2" style={{ left: `${t}%` }}>
            {t}
          </span>
        ))}
        <span className="absolute right-0 top-0">100</span>
      </div>
    </div>
  );
}
