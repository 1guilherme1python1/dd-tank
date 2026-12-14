import type { MatchPlayerStats } from "@ddtank/shared";

interface Props {
  stats: readonly MatchPlayerStats[];
  mvpPlayerId: string | null;
}

/** Precisão = acertos / tiros disparados. Sem tiro, não há o que medir. */
function precisionText(s: MatchPlayerStats): string {
  if (s.shotsFired === 0) return "—";
  return `${Math.round((s.shotsHit / s.shotsFired) * 100)}% (${s.shotsHit}/${s.shotsFired})`;
}

/** Placar final da partida, com o MVP destacado. */
export default function Scoreboard({ stats, mvpPlayerId }: Props) {
  return (
    <table className="w-full text-left text-sm text-[#3b2314]">
      <thead>
        <tr className="border-b-2 border-[#8a5a2b] text-xs uppercase tracking-wider text-[#8a5a2b]">
          <th className="py-1 pl-2 font-bold">Jogador</th>
          <th className="py-1 text-right font-bold">Dano</th>
          <th className="py-1 text-right font-bold">Abates</th>
          <th className="py-1 text-right font-bold">Precisão</th>
          <th className="py-1 text-right font-bold">Itens</th>
          <th className="py-1 pl-4 font-bold">Situação</th>
        </tr>
      </thead>
      <tbody>
        {stats.map((s) => {
          const isMvp = s.playerId === mvpPlayerId;
          return (
            <tr
              key={s.playerId}
              className={`border-b border-[#c8963e]/40 ${isMvp ? "bg-amber-300/60 font-bold" : ""}`}
            >
              <td className="py-1 pl-2">
                {isMvp && <span className="mr-1" aria-label="MVP">⭐</span>}
                {s.nickname}
                {isMvp && <span className="ml-2 rounded bg-[#3b2314] px-1.5 py-0.5 text-[10px] text-amber-200">MVP</span>}
              </td>
              <td className="py-1 text-right font-mono">{s.damageDealt}</td>
              <td className="py-1 text-right font-mono">{s.kills}</td>
              <td className="py-1 text-right font-mono">{precisionText(s)}</td>
              <td className="py-1 text-right font-mono">{s.itemsUsed}</td>
              <td className="py-1 pl-4">{s.survived ? "Sobreviveu" : "Eliminado"}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
