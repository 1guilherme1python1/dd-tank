import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_EQUIPPED_LOADOUT,
  EQUIPMENT_CATALOG,
  EQUIPMENT_IDS,
  EQUIPMENT_SLOT_LABEL,
  RARITY_LABEL,
  type AvatarId,
  type EquippedLoadout,
} from "@ddtank/shared";
import {
  CATEGORY_TABS,
  matchesCategory,
  RARITY_BORDER,
  RARITY_TEXT,
  type CategoryFilter,
} from "../lib/equipmentDisplay";
import EquipmentThumb from "./EquipmentThumb";
import PirateFigure from "./PirateFigure";
import { GameButton, GoldFrame, Plaque } from "./gameTheme";

const defaults = new Set(Object.values(DEFAULT_EQUIPPED_LOADOUT));
const catalog = EQUIPMENT_IDS.filter((id) => !defaults.has(id)).map((id) => EQUIPMENT_CATALOG[id]);
const labels = { attack: "ATQ", defense: "DEF", agility: "AGI", luck: "SORTE", hp: "HP" } as const;

interface Props {
  avatarId: AvatarId;
  equipped?: EquippedLoadout;
  onClose(): void;
}

export default function ShopModal({ avatarId, equipped, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [filter, setFilter] = useState<CategoryFilter>("all");
  const [selected, setSelected] = useState(catalog.find((item) => item.slot === "clothing") ?? catalog[0]);
  const items = catalog.filter((item) => matchesCategory(item, filter));
  const preview = { ...equipped, [selected.slot]: selected.id };
  // Deixa o cabelo visível mesmo quando o jogador usa um chapéu.
  if (selected.slot === "hair") delete preview.hat;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label="Loja"
      onCancel={onClose}
      className="m-auto w-[96vw] max-w-5xl max-h-[98dvh] overflow-visible bg-transparent p-2 text-amber-50 backdrop:bg-black/70"
    >
      <GoldFrame>
        <div className="wood-panel flex max-h-[92dvh] flex-col gap-4 overflow-y-auto p-3 md:p-5">
          <header className="flex items-center gap-3">
            <Plaque className="text-xl">Loja</Plaque>
            <span className="flex-1 text-sm font-bold text-amber-200">Compras indisponíveis</span>
            <GameButton tone="royal" small onClick={onClose}>
              Fechar
            </GameButton>
          </header>
          <div className="grid shrink-0 gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
            <section className="flex min-h-0 flex-col gap-3">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categorias">
                {CATEGORY_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={filter === tab.id}
                    className="rounded-lg border border-amber-600/70 bg-[#241309] px-3 py-2 text-xs font-bold text-amber-100 aria-pressed:bg-amber-400 aria-pressed:text-amber-950 hover:border-amber-200"
                    onClick={() => {
                      const first = catalog.find((item) => matchesCategory(item, tab.id));
                      if (!first) return;
                      setFilter(tab.id);
                      if (!matchesCategory(selected, tab.id)) setSelected(first);
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-wider text-amber-200">
                {items.length} equipamentos <span className="h-px flex-1 bg-amber-700/70" />
              </div>
              <div
                key={filter}
                role="group"
                aria-label="Equipamentos da loja"
                className="grid max-h-[30dvh] grid-cols-3 content-start gap-2 overflow-y-auto p-1 sm:grid-cols-4 md:max-h-[min(55dvh,450px)] lg:grid-cols-5"
              >
                {items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={item.id === selected.id}
                    title={item.name}
                    onClick={() => setSelected(item)}
                    className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border-2 p-1 transition hover:brightness-125 aria-pressed:ring-2 aria-pressed:ring-white aria-pressed:ring-offset-1 aria-pressed:ring-offset-amber-400 ${RARITY_BORDER[item.rarity]}`}
                  >
                    <EquipmentThumb item={item} size={64} />
                    <span className="flex min-h-8 items-center text-xs font-bold leading-4 text-white [text-shadow:0_1px_3px_black]">
                      {item.name}
                    </span>
                  </button>
                ))}
              </div>
            </section>
            <section
              aria-label="Prévia"
              className="rounded-xl border-2 border-amber-700/70 bg-[#211008] p-3 text-center"
            >
              <div className="max-md:flex max-md:items-center max-md:gap-3">
                <div className="flex items-center justify-center rounded-lg bg-[radial-gradient(ellipse_at_center,#97562c,#33190b_75%)] max-md:w-20 max-md:shrink-0 max-md:[&>canvas]:!h-24">
                  <PirateFigure id={avatarId} equipped={preview} height={190} />
                </div>
                <div className="flex items-center gap-2 text-left md:mt-3" aria-live="polite">
                  <div className={`hidden shrink-0 rounded-lg border-2 md:block ${RARITY_BORDER[selected.rarity]}`}>
                    <EquipmentThumb item={selected} size={50} />
                  </div>
                  <div>
                    <h2 className={`font-black ${RARITY_TEXT[selected.rarity]}`}>{selected.name}</h2>
                    <p className="text-xs font-semibold text-amber-200">
                      {EQUIPMENT_SLOT_LABEL[selected.slot]} · {RARITY_LABEL[selected.rarity]}
                    </p>
                  </div>
                </div>
              </div>
              <p className="my-3 min-h-10 text-left text-sm text-amber-100/90">{selected.description}</p>
              <dl className="mb-4 grid grid-cols-5 gap-1">
                {(Object.keys(labels) as Array<keyof typeof labels>).map((key) => (
                  <div key={key} className="rounded-md border border-amber-800/80 bg-black/30 py-2">
                    <dt className="text-[10px] font-bold text-amber-200">{labels[key]}</dt>
                    <dd className="font-black text-emerald-300">
                      {selected.stats[key] ? "+" + selected.stats[key] : "—"}
                    </dd>
                  </div>
                ))}
              </dl>
              <GameButton disabled className="w-full">
                Comprar em breve
              </GameButton>
              <p className="mt-3 text-xs text-amber-100/80">Você pode encontrar esta peça nos baús após as partidas.</p>
            </section>
          </div>
        </div>
      </GoldFrame>
    </dialog>
  );
}
