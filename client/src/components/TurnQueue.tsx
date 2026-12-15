import type { MatchPlayerState } from "@ddtank/shared";

interface Props {
  /** Próximos jogadores pela ordem de menor delay. */
  order: MatchPlayerState[];
  /** Verdadeiro quando o jogador da vez joga de novo logo em seguida. */
  extraTurn: boolean;
}

/** Fila de turnos: quem joga depois, com a cor do time e o delay acumulado. Mostra o aviso de turno extra. */
export default function TurnQueue({ order, extraTurn }: Props) {
  return (
    <div className="pointer-events-none flex flex-col items-center gap-1">
      {extraTurn && (
        <span className="pixel-font animate-pulse border-2 border-[#1b0d06] bg-[#b45309] px-2 py-1 text-[10px] text-amber-50 shadow-[2px_2px_0_#1b0d06]">
          TURNO EXTRA!
        </span>
      )}
      <div className="flex items-center gap-1.5 border-2 border-[#1b0d06] bg-[#24140b]/85 px-2 py-1">
        <span className="pixel-label text-[12px] text-amber-200">Próximos</span>
        {order.length === 0 && <span className="pixel-label text-[12px] text-amber-100/60">—</span>}
        {order.map((p) => (
          <span
            key={p.playerId}
            className="pixel-label flex items-center gap-1 border-2 bg-[#1b0d06] px-1.5 text-[12px] leading-tight text-amber-50"
            style={{ borderColor: p.color }}
            title={`${p.nickname}: delay ${p.delay}`}
          >
            {p.nickname}
            <span className="text-amber-300/80">·{p.delay}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
