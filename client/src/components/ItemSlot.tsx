import { ITEM_CATALOG, type ItemId } from "@ddtank/shared";
import { ITEM_KEYS } from "../lib/itemKeys";
import ItemIcon from "./ItemIcon";

interface Props {
  id: ItemId;
  /** Cargas restantes. */
  count: number;
  /** Modificador armado para o próximo tiro. */
  armed: boolean;
  /** Pode ser usado agora (ex.: Kit Médico só com HP faltando e uma vez por turno). */
  usable: boolean;
  /** Custo em energia para armar ou usar o item. */
  energyCost: number;
  /** Falta energia para este item (fica apagado; desarmar continua possível). */
  lacksEnergy: boolean;
  /** Verdadeiro fora da vez do jogador. */
  disabled: boolean;
  onToggle(): void;
  /** Tamanho do slot: "sm" na faixa inferior, "md" na coluna direita. */
  size?: "sm" | "md";
}

const SLOT_SIZE = {
  sm: { box: "h-[40px] w-[40px]", icon: 24 },
  md: { box: "h-[48px] w-[48px]", icon: 28 },
} as const;

/** Slot quadrado de item em moldura de latão: ícone, tecla, cargas e tooltip curto no hover. */
export default function ItemSlot({
  id,
  count,
  armed,
  usable,
  energyCost,
  lacksEnergy,
  disabled,
  onToggle,
  size = "md",
}: Props) {
  const info = ITEM_CATALOG[id];
  const dims = SLOT_SIZE[size];
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled || !usable || lacksEnergy}
      aria-pressed={armed}
      aria-label={`${info.name}, tecla ${ITEM_KEYS[id]}, ${count} carga(s)`}
      className={`pixel-slot group flex ${dims.box} shrink-0 items-center justify-center disabled:opacity-40 ${
        lacksEnergy ? "grayscale" : ""
      } ${
        armed ? "pixel-slot-armed" : ""
      }`}
    >
      <span className="pixel-font pointer-events-none absolute left-0.5 top-0.5 flex h-[14px] min-w-[14px] items-center justify-center border border-[#1b0d06] bg-[#1a0d06] px-[2px] text-[8px] leading-none text-amber-200">
        {ITEM_KEYS[id]}
      </span>
      <span
        className={`pixel-label pointer-events-none absolute -left-1.5 -top-1.5 border-2 border-[#1b0d06] px-1 text-[11px] font-bold leading-tight ${
          lacksEnergy ? "bg-[#4b5563] text-slate-300" : "bg-[#1d4ed8] text-sky-100"
        }`}
      >
        {energyCost}E
      </span>
      <ItemIcon id={id} size={dims.icon} />
      <span className="pixel-label pointer-events-none absolute -bottom-1.5 -right-1.5 border-2 border-[#1b0d06] bg-[#7c2d12] px-1 text-[12px] font-bold leading-tight text-amber-100">
        x{count}
      </span>
      <span className="pixel-label pointer-events-none absolute right-full top-1/2 z-30 mr-2 hidden w-52 -translate-y-1/2 border-2 border-[#1b0d06] bg-[#2a1709] p-2 text-left text-[13px] leading-snug text-amber-50 shadow-[3px_3px_0_#1b0d06] group-hover:block">
        <b className="text-[14px] text-yellow-300">{info.name}</b> · tecla {ITEM_KEYS[id]}
        <br />
        {info.description}
        <br />
        {lacksEnergy ? `Falta energia: precisa de ${energyCost}E.` : `Custa ${energyCost} de energia.`}
      </span>
    </button>
  );
}
