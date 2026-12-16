import { useId, useState } from "react";
import { CHEST_GOLD, STONES, MATERIAL_NAMES, type ChestResponse } from "@ddtank/shared";
import { ApiError, authApi } from "../lib/authApi";
import { MaterialIcon } from "./ForgeArt";
import { GameButton } from "./gameTheme";
import "./chest.css";

export function ChestArt() {
  const id = useId();
  const gold = "url(#" + id + "g)",
    wood = "url(#" + id + "w)";
  return (
    <svg
      className="reward-art"
      viewBox="0 0 128 112"
      aria-hidden="true"
      stroke="#35131c"
      strokeWidth="2.5"
      strokeLinejoin="round"
    >
      <defs>
        <linearGradient id={id + "g"} x2="0" y2="1">
          <stop stopColor="#fff8b7" />
          <stop offset=".28" stopColor="#ffca3c" />
          <stop offset=".7" stopColor="#ce650d" />
          <stop offset="1" stopColor="#ffbc19" />
        </linearGradient>
        <linearGradient id={id + "w"} x2="0" y2="1">
          <stop stopColor="#ff923a" />
          <stop offset=".37" stopColor="#be4219" />
          <stop offset="1" stopColor="#66152a" />
        </linearGradient>
      </defs>
      <ellipse cx="64" cy="99" rx="54" ry="7" fill="#120511" opacity=".5" stroke="none" />
      <g className="treasure-box">
        <path fill={wood} d="M17 60H111L106 96H22Z" />
        <g className="treasure-lid">
          <path fill={wood} d="M16 60V49Q16 28 35 28H93Q112 28 112 49V60Z" />
          <path d="M19 45H109M18 53H110" stroke="#862111" />
          <path d="M18 42Q20 29 36 29H93Q105 29 110 41" fill="none" stroke="#ffb855" strokeWidth="4" />
          <path fill={gold} d="M26 60V44Q26 29 39 27H48Q39 32 39 46V60ZM102 60V44Q102 29 89 27H80Q89 32 89 46V60Z" />
          <path fill={gold} d="M13 53H115V62H13Z" />
        </g>
        <g className="treasure-inside">
          <path fill="#471321" d="M16 60 25 39H103L112 60Z" />
          <path d="M20 58Q30 47 44 51Q65 30 83 50Q100 45 109 59Z" fill="#ffce24" stroke="#fff79d" />
          <path d="M33 58 38 43 48 40 54 48 50 59Z" fill="#43ed9c" stroke="#fff4a2" />
          <path d="M62 59 58 41 71 29 79 43 76 59Z" fill="#63dfff" stroke="#fffeaf" />
          <path d="M70 32 67 52M42 43 39 52" stroke="white" />
        </g>
        <g className="treasure-burst" stroke="none">
          {Array.from({ length: 12 }, (_, i) => (
            <g key={i} transform={`rotate(${i * 25 - 135} 64 57)`}>
              <path d="M62 49 59 1 69 1 66 49Z" fill="#fff49b" opacity=".55" />
              <path d="M64 0 66 6 72 8 66 10 64 16 62 10 56 8 62 6Z" fill="white" />
            </g>
          ))}
        </g>
        <g className="treasure-coins">
          {[0, 1, 2].map((i) => (
            <g key={i} transform={`translate(${35 + 29 * i},${i === 1 ? 12 : 26})`}>
              <circle r="9" fill={gold} stroke="#924005" />
              <path d="M0 -5 4 0 0 5 -4 0Z" fill="#fff5b0" stroke="none" />
            </g>
          ))}
        </g>
        <path d="M21 71H108M21 82H107" stroke="#6c1c18" />
        <path d="M21 68H108M21 79H107" stroke="#f27432" strokeWidth="1.5" />
        <path fill={gold} d="M24 60H37L39 94H27ZM104 60H91L89 94H101Z" />
        <path fill={gold} d="M14 57H114V65H14ZM18 89H110V98H18Z" />
        <path fill={gold} d="M49 53H79V73L64 83 49 73Z" />
        <path fill="#18ceff" d="M54 63 64 55 74 63 64 76Z" />
        <path fill="white" stroke="none" d="M57 63 64 58 62 64Z" />
      </g>
    </svg>
  );
}
interface Props {
  token: string;
  matchId: string;
  count?: number;
  disabled?: boolean;
  onBusy?(busy: boolean): void;
  onReward?(reward: ChestResponse): void;
}
export default function ChestReward({ token, matchId, count = 1, disabled, onBusy, onReward }: Props) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [reward, setReward] = useState<ChestResponse>();
  async function open() {
    if (disabled || busy || reward) return;
    setBusy(true);
    onBusy?.(true);
    setError("");
    try {
      // The match summary can arrive just before the database commit.
      const [receipt] = await Promise.all([
        authApi.openChest(token, matchId).catch(async (err) => {
          if (!(err instanceof ApiError && err.status === 404)) throw err;
          await new Promise((resolve) => setTimeout(resolve, 700));
          return authApi.openChest(token, matchId);
        }),
        new Promise((resolve) => setTimeout(resolve, 420)),
      ]);
      setReward(receipt);
      if (onReward) {
        await new Promise((resolve) => setTimeout(resolve, 1550));
        onReward(receipt);
      }
    } catch {
      setError("Não foi possível abrir. Tente de novo.");
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }
  return (
    <div aria-live="polite" className={"reward-panel " + (reward ? "revealed" : busy ? "unlocking" : "")}>
      <button
        type="button"
        aria-label="Abrir tesouro"
        className="enabled:cursor-pointer enabled:hover:brightness-125"
        disabled={busy || disabled || !!reward}
        onClick={open}
      >
        <ChestArt />
      </button>
      <div className="min-w-0 flex-1">
        <strong className="text-amber-300">
          {reward
            ? (reward.victory ? "Vitória! " : "") + "+" + reward.bundle.gold + " moedas"
            : count > 1
              ? count + " baús de batalha"
              : "Baú de batalha"}
        </strong>
        {reward ? (
          <div className="flex flex-wrap items-center gap-2 text-xs font-black">
            {STONES.map(
              (id) =>
                reward.bundle.materials[id] && (
                  <span
                    key={id}
                    className="flex items-center gap-0.5"
                    title={MATERIAL_NAMES[id]}
                    aria-label={reward.bundle.materials[id] + " × " + MATERIAL_NAMES[id]}
                  >
                    <span className="block h-8 w-8">
                      <MaterialIcon id={id} />
                    </span>
                    ×{reward.bundle.materials[id]}
                  </span>
                ),
            )}
            {reward.bonus && <span className="text-amber-200">5º baú · Pedra V extra</span>}
          </div>
        ) : (
          <p className="text-xs">
            {error || `Pedras e ${CHEST_GOLD.participation} moedas · ${CHEST_GOLD.win} na vitória`}
          </p>
        )}
      </div>
      {!reward && (
        <GameButton tone="gold" small disabled={disabled || busy} onClick={open}>
          {busy ? "Abrindo…" : "Abrir baú"}
        </GameButton>
      )}
    </div>
  );
}
