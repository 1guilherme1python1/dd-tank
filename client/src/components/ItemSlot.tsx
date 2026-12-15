import { ITEM_CATALOG, type ItemId } from "@ddtank/shared";
import { ITEM_KEYS } from "../lib/itemKeys";
import ItemIcon from "./ItemIcon";

interface Props {
  id: ItemId;
  /** Cargas restantes. Omitido nas habilidades de combate, que não têm estoque. */
  count?: number;
  /** Avião ou Gelo armado para o próximo tiro. */
  armed: boolean;
  /** Habilidade de combate já usada neste turno. */
  active: boolean;
  /** Pode ser usado agora (ex.: Kit Médico só com HP faltando e uma vez por turno). */
  usable: boolean;
  /** Custo em energia para armar ou usar o item. */
  energyCost: number;
  /** Delay extra que o item soma ao jogador. */
  delayCost: number;
  /** Falta energia para este item (fica apagado; desarmar continua possível). */
  lacksEnergy: boolean;
  /** Verdadeiro fora da vez do jogador ou durante o carregamento da força. */
  disabled: boolean;
  onToggle(): void;
  /** Tamanho do slot: "sm" na coluna e na faixa inferior, "md" nos itens táticos grandes. */
  size?: "sm" | "md";
  /** Canto onde a tecla aparece. As habilidades da barra lateral usam o direito. */
  keyCorner?: "left" | "right";
}

/* Tudo fica dentro da moldura: tecla no canto superior, cargas e energia na faixa inferior.
   Nada usa offset negativo, então nada vaza do HUD. */
const SLOT_SIZE = {
  sm: { box: "h-[42px] w-[42px]", icon: 38 },
  md: { box: "h-[50px] w-[50px]", icon: 46 },
} as const;

/** Slot quadrado de item em moldura de latão: ícone, tecla, cargas, energia e tooltip curto no hover. */
export default function ItemSlot({
  id,
  count,
  armed,
  active,
  usable,
  energyCost,
  delayCost,
  lacksEnergy,
  disabled,
  onToggle,
  size = "sm",
  keyCorner = "left",
}: Props) {
  const info = ITEM_CATALOG[id];
  const dims = SLOT_SIZE[size];
  const keyClass = keyCorner === "left" ? "left-0" : "right-0";
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled || !usable || lacksEnergy || active}
      aria-pressed={armed || active}
      aria-label={`${info.name}, tecla ${ITEM_KEYS[id]}${count !== undefined ? `, ${count} carga(s)` : ""}`}
      className={`pixel-slot group flex ${dims.box} shrink-0 items-center justify-center overflow-visible rounded-md disabled:opacity-60 ${
        lacksEnergy && !active ? "grayscale" : ""
      } ${armed || active ? "pixel-slot-armed" : ""}`}
    >
      <span
        className={`pixel-font pointer-events-none absolute z-10 top-0 rounded-sm ${keyClass} flex h-[11px] min-w-[11px] items-center justify-center border border-[#1b0d06] bg-[#1a0d06] px-[2px] text-[8px] leading-none text-amber-200`}
      >
        {ITEM_KEYS[id].toUpperCase()}
      </span>
      <span className={`mb-[10px] flex ${active ? "opacity-55" : ""}`}>
        <ItemIcon id={id} size={dims.icon} compact />
      </span>
      <span
        className={`pixel-label pointer-events-none absolute inset-x-0 bottom-0 flex h-[10px] rounded-b-[4px] items-center justify-center border-t border-[#1b0d06] text-[9px] leading-none ${
          lacksEnergy ? "bg-[#4b5563] text-slate-300" : "bg-[#102047] text-sky-100"
        }`}
      >
        {count !== undefined && (
          <span className="mr-0.5 border-r border-slate-500 pr-0.5 text-amber-200">×{count}</span>
        )}
        {energyCost}E
      </span>
      <span className="pixel-label pointer-events-none absolute right-full top-1/2 z-30 mr-2 hidden w-56 -translate-y-1/2 border-2 border-[#1b0d06] bg-[#2a1709] p-2 text-left text-[13px] leading-snug text-amber-50 shadow-[3px_3px_0_#1b0d06] group-hover:block">
        <b className="text-[14px] text-yellow-300">{info.name}</b> · tecla {ITEM_KEYS[id].toUpperCase()}
        <br />
        {info.description}
        <br />
        {active
          ? "Já ativado neste turno."
          : lacksEnergy
            ? `Falta energia: precisa de ${energyCost}E.`
            : `Custa ${energyCost} de energia e soma ${delayCost} de delay.`}
      </span>
    </button>
  );
}
