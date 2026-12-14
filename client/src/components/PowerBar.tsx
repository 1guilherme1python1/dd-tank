import { useEffect, useRef } from "react";
import { chargePower } from "../lib/power";

interface Props {
  /** performance.now() do início da carga, ou null quando não está carregando. */
  startedAt: number | null;
  /** Última força disparada, mostrada como marcador na barra. */
  lastPower: number | null;
}

/** Barra de força. Enquanto carrega, atualiza o DOM a cada quadro sem re-renderizar a arena. */
export default function PowerBar({ startedAt, lastPower }: Props) {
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
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-500">
        <span>Força</span>
        <span className="font-mono text-slate-200">
          {/* Durante a carga o valor vem do quadro de animação; fora dela, mostra o último tiro. */}
          <span ref={valueRef}>{charging ? "" : (lastPower ?? "—")}</span>
        </span>
      </div>
      <div className="relative h-4 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          ref={fillRef}
          className="h-full bg-gradient-to-r from-emerald-500 via-yellow-400 to-rose-500"
          style={{ width: "0%" }}
        />
        {lastPower !== null && !charging && (
          <div className="absolute top-0 h-full w-0.5 bg-white/90" style={{ left: `${lastPower}%` }} />
        )}
      </div>
    </div>
  );
}
