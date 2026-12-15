import { useState } from "react";
import { EQUIPMENT_CATALOG, RARITY_LABEL, type ChestResponse, type EquipmentId } from "@ddtank/shared";
import { ApiError, authApi } from "../lib/authApi";
import EquipmentThumb from "./EquipmentThumb";
import { GameButton } from "./gameTheme";

interface Props {
  token: string;
  matchId: string;
  count?: number;
  disabled?: boolean;
  onBusy?(busy: boolean): void;
  onReward?(reward: ChestResponse): void;
}

export default function ChestReward({ token, matchId, count = 1, disabled, onBusy, onReward }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [itemId, setItemId] = useState<EquipmentId | null>(null);
  const item = itemId && EQUIPMENT_CATALOG[itemId];
  async function open() {
    if (disabled || busy || item) return;
    setBusy(true);
    onBusy?.(true);
    setError("");
    try {
      // O resultado pode chegar antes do commit da partida.
      const reward = await authApi.openChest(token, matchId).catch(async (err) => {
        if (!(err instanceof ApiError && err.status === 404)) throw err;
        await new Promise((resolve) => setTimeout(resolve, 700));
        return authApi.openChest(token, matchId);
      });
      setItemId(reward.itemId);
      onReward?.(reward);
    } catch {
      setError("Não foi possível abrir. Tente de novo.");
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }
  return (
    <div
      aria-live="polite"
      className="flex w-full items-center gap-3 rounded-xl border-2 border-amber-500 bg-gradient-to-r from-[#69360e] to-[#2b160b] px-3 py-2 text-left text-amber-100 shadow-inner"
    >
      {item ? (
        <EquipmentThumb item={item} size={56} />
      ) : (
        <svg
          aria-hidden="true"
          className="w-14 shrink-0 drop-shadow-lg"
          viewBox="0 0 68 56"
          stroke="#381709"
          strokeWidth="2"
          strokeLinejoin="round"
        >
          <path fill="#ac4416" d="M6 48V20Q6 6 19 6H49Q62 6 62 20V48Z" />
          <path fill="#e8812a" d="M7 20Q7 7 19 7H49Q61 7 61 20Z" />
          <path stroke="#ffbb53" d="M14 12H54M10 33H58M10 40H58" />
          <path fill="#ffcc47" d="M11 49V17Q11 6 21 6H27Q19 7 19 17V49ZM57 49V17Q57 6 47 6H41Q49 7 49 17V49Z" />
          <path fill="#ffd55a" d="M4 21H64V28H4ZM5 45H63V51H5Z" />
          <path fill="#ffdf69" d="M24 19H44V32L34 39L24 32Z" />
          <path fill="#36eaff" d="M34 21L40 27L34 34L28 27Z" />
        </svg>
      )}
      <div className="flex-1">
        <strong className="text-amber-300">
          {item ? item.name : count > 1 ? count + " baús de batalha" : "Baú de batalha"}
        </strong>
        <p className="text-xs">
          {error ||
            (item
              ? RARITY_LABEL[item.rarity] + " · Guardado na mochila"
              : onReward
                ? "Um equipamento por baú."
                : "Abra agora ou depois na mochila.")}
        </p>
      </div>
      {!item && (
        <GameButton tone="gold" small disabled={disabled || busy} onClick={open}>
          {busy ? "Abrindo..." : "Abrir baú"}
        </GameButton>
      )}
    </div>
  );
}
