import { useEffect, useRef, useState } from "react";
import {
  shopPrice,
  boosted,
  computeCharacterStats,
  levelProgress,
  requiredLevel,
  RARITIES,
  WEAPON_VARIANTS,
  WEAPON_TIERS,
  MATERIAL_NAMES,
  type BackpackResponse,
  type ProductId,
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
import { authApi } from "../lib/authApi";
import { MaterialIcon } from "./ForgeArt";
import EquipmentThumb from "./EquipmentThumb";
import PirateFigure from "./PirateFigure";
import { GameButton, GoldFrame, Plaque } from "./gameTheme";

const catalog = EQUIPMENT_IDS.map((id) => EQUIPMENT_CATALOG[id]);
const money = (n: number) => n.toLocaleString("pt-BR") + " moedas";
const labels = { attack: "ATQ", defense: "DEF", agility: "AGI", luck: "SORTE", hp: "HP" } as const;

const signed = new Intl.NumberFormat("pt-BR", { signDisplay: "exceptZero", maximumFractionDigits: 2 });
function deltaColor(value: number) {
  return value > 0 ? "text-emerald-300" : value < 0 ? "text-rose-300" : "text-amber-100/50";
}

interface Props {
  token: string;
  avatarId: AvatarId;
  equipped?: EquippedLoadout;
  onClose(): void;
}

export default function ShopModal({ token, avatarId, equipped, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [filter, setFilter] = useState<CategoryFilter>("all");
  const [selected, setSelected] = useState(
    catalog.find((item) => item.slot === "clothing" && item.rarity === "common") ?? catalog[0],
  );
  const [data, setData] = useState<BackpackResponse>();
  const [amulet, setAmulet] = useState<"luck" | "protection" | null>(null);
  const [busy, setBusy] = useState(false),
    [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState("");
  const product: ProductId = amulet ?? selected.id;
  const name = amulet ? MATERIAL_NAMES[amulet] : selected.name;
  const price = shopPrice(product);
  const owned = amulet ? (data?.forge.materials[amulet] ?? 0) : (data?.quantities[selected.id] ?? 0);
  const gold = data?.forge.gold ?? 0;
  const playerLevel = levelProgress(data?.experience).level;
  const family = amulet ? undefined : selected.family;
  const needed = family ? requiredLevel(selected.id) : 1;
  const locked = playerLevel < needed;
  function reset() {
    setConfirming(false);
    setNotice("");
  }
  useEffect(() => {
    let live = true;
    authApi
      .backpack(token)
      .then((res) => {
        if (live) setData(res);
      })
      .catch((e) => {
        if (live) setNotice(e.message);
      });
    return () => {
      live = false;
    };
  }, [token]);
  async function buy() {
    if (!data || busy || locked || gold < price) return;
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setBusy(true);
    try {
      const updated = await authApi.buy(token, product, data.forge.purchases ?? 0);
      setData(updated);
      setNotice(name + (amulet ? " guardado no Ferreiro!" : " +0 na mochila!"));
    } catch (e) {
      setNotice((e as Error).message);
      await authApi
        .backpack(token)
        .then(setData)
        .catch(() => undefined);
    } finally {
      setConfirming(false);
      setBusy(false);
    }
  }
  const items = catalog.filter((item) => matchesCategory(item, filter));
  const current = data?.equipped ?? equipped;
  const preview = { ...current, [selected.slot]: selected.id, levels: { ...current?.levels, [selected.slot]: 0 } };
  const wornId = current?.[selected.slot];
  const wornLevel = current?.levels?.[selected.slot] ?? 0;
  const worn = wornId ? EQUIPMENT_CATALOG[wornId] : undefined;
  const previous = worn ? boosted(worn.stats, wornLevel) : undefined;
  const powerDelta = computeCharacterStats(preview).power - computeCharacterStats(current ?? {}).power;
  // Deixa o cabelo visível mesmo quando o jogador usa um chapéu.
  if (selected.slot === "hair") {
    delete preview.hat;
    delete preview.levels.hat;
  }
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label="Loja"
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else onClose();
      }}
      className="m-auto w-[96vw] max-w-5xl max-h-[98dvh] overflow-visible bg-transparent p-2 text-amber-50 backdrop:bg-black/70"
    >
      <GoldFrame>
        <div className="wood-panel flex max-h-[92dvh] flex-col gap-4 overflow-y-auto p-3 md:p-5">
          <header className="flex items-center gap-3">
            <Plaque className="text-xl">Loja</Plaque>
            <span className="flex-1 text-sm font-bold text-amber-200">
              {data ? "Nv. " + playerLevel + " · ◆ " + money(gold) : "Carregando saldo…"}
            </span>
            <GameButton tone="royal" small disabled={busy} onClick={onClose}>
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
                    disabled={busy}
                    aria-pressed={!amulet && filter === tab.id}
                    className="rounded-lg border border-amber-600/70 bg-[#241309] px-3 py-2 text-xs font-bold text-amber-100 aria-pressed:bg-amber-400 aria-pressed:text-amber-950 hover:border-amber-200"
                    onClick={() => {
                      const first = catalog.find((item) => matchesCategory(item, tab.id));
                      if (!first) return;
                      reset();
                      setAmulet(null);
                      setFilter(tab.id);
                      if (!matchesCategory(selected, tab.id)) setSelected(first);
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
                <button
                  disabled={busy}
                  aria-pressed={!!amulet}
                  onClick={() => {
                    reset();
                    setAmulet("luck");
                  }}
                  className="rounded-lg border border-amber-600/70 bg-[#241309] px-3 py-2 text-xs font-bold text-amber-100 aria-pressed:bg-amber-400 aria-pressed:text-amber-950"
                >
                  Amuletos
                </button>
              </div>
              <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-wider text-amber-200">
                {amulet ? "2 amuletos" : items.length + " equipamentos"}{" "}
                <span className="h-px flex-1 bg-amber-700/70" />
              </div>
              <div
                key={filter}
                role="group"
                aria-label="Equipamentos da loja"
                className="grid max-h-[30dvh] grid-cols-2 content-start gap-2 overflow-y-auto p-1 sm:grid-cols-4 md:max-h-[min(59dvh,428px)]"
              >
                {amulet
                  ? (["luck", "protection"] as const).map((id) => (
                      <button
                        key={id}
                        disabled={busy}
                        aria-pressed={id === amulet}
                        className="flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-amber-700 bg-[#32170c] p-2 text-xs font-bold aria-pressed:border-yellow-300"
                        onClick={() => {
                          reset();
                          setAmulet(id);
                        }}
                      >
                        <span className="block h-16 w-16">
                          <MaterialIcon id={id} />
                        </span>
                        {MATERIAL_NAMES[id]}
                        <span className="text-amber-300">◆ {shopPrice(id).toLocaleString("pt-BR")}</span>
                      </button>
                    ))
                  : items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={item.id === selected.id}
                        title={
                          item.family
                            ? item.name + " · " + RARITY_LABEL[item.rarity] + " · Nv. " + requiredLevel(item.id)
                            : item.name
                        }
                        disabled={busy}
                        aria-label={item.family ? item.name + " · " + RARITY_LABEL[item.rarity] : item.name}
                        onClick={() => {
                          reset();
                          setSelected(item);
                        }}
                        className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border-2 p-1 transition hover:brightness-125 aria-pressed:ring-2 aria-pressed:ring-white aria-pressed:ring-offset-1 aria-pressed:ring-offset-amber-400 ${RARITY_BORDER[item.rarity]}`}
                      >
                        <EquipmentThumb item={item} size={64} />
                        <span className="flex min-h-8 items-center text-xs font-bold leading-4 text-white [text-shadow:0_1px_3px_black]">
                          {item.name}
                        </span>
                        {item.family && (
                          <span className={"text-[11px] font-bold " + RARITY_TEXT[item.rarity]}>
                            {playerLevel < requiredLevel(item.id) ? "🔒 " : ""}
                            {RARITY_LABEL[item.rarity]} · Nv. {requiredLevel(item.id)}
                          </span>
                        )}
                        <span className="text-xs font-black text-amber-300">
                          ◆ {shopPrice(item.id).toLocaleString("pt-BR")}
                        </span>
                      </button>
                    ))}
              </div>
            </section>
            <section
              aria-label="Prévia"
              className="rounded-xl border-2 border-amber-700/70 bg-[#211008] p-3 text-center"
            >
              {amulet ? (
                <div className="mb-4">
                  <span className="mx-auto block h-28 w-28">
                    <MaterialIcon id={amulet} />
                  </span>
                  <h2 className="text-lg font-black text-amber-200">{name}</h2>
                  <p className="mt-2 text-sm">
                    {amulet === "luck"
                      ? "Soma 10 pontos percentuais à chance de sucesso."
                      : "Evita a perda de nível em caso de falha."}{" "}
                    Uso único no Ferreiro.
                  </p>
                </div>
              ) : (
                <>
                  <div className="max-md:flex max-md:items-center max-md:gap-3">
                    <div className="flex items-center justify-center rounded-lg bg-[radial-gradient(ellipse_at_center,#97562c,#33190b_75%)] max-md:w-20 max-md:shrink-0 max-md:[&>canvas]:!h-24">
                      <PirateFigure id={avatarId} equipped={preview} height={family ? 120 : 162} />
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
                  {family && (
                    <div className="mt-2 grid grid-cols-4 gap-1" role="group" aria-label="Raridade">
                      {RARITIES.map((tier, i) => (
                        <button
                          key={tier}
                          disabled={busy}
                          aria-pressed={tier === selected.rarity}
                          className={
                            "rounded-md border py-1 text-[11px] font-black aria-pressed:ring-2 aria-pressed:ring-white " +
                            RARITY_BORDER[tier] +
                            " " +
                            RARITY_TEXT[tier]
                          }
                          onClick={() => {
                            reset();
                            setSelected(EQUIPMENT_CATALOG[WEAPON_VARIANTS[family][i]]);
                          }}
                        >
                          {RARITY_LABEL[tier]}
                          <br />
                          Nv. {WEAPON_TIERS[tier].level}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="my-2 text-left text-xs leading-4 text-amber-100/90">{selected.description}</p>
                  <div className="my-2 rounded-lg border border-amber-800/80 bg-black/30 p-2 text-xs tabular-nums">
                    <div className="flex items-center justify-between gap-1 text-amber-200">
                      <span className="truncate">
                        {worn
                          ? worn.name + " +" + wornLevel + (worn.family ? " · " + RARITY_LABEL[worn.rarity] : "")
                          : "Sem item equipado"}
                      </span>
                      <strong className={"shrink-0 " + deltaColor(powerDelta)}>FC {signed.format(powerDelta)}</strong>
                    </div>
                    <table className="mt-1 w-full text-right" aria-label="Comparação de atributos">
                      <thead className="text-[11px] text-amber-200">
                        <tr>
                          <th className="text-left">Atributo</th>
                          <th>Atual</th>
                          <th>Loja +0</th>
                          <th>Diferença</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(Object.keys(labels) as Array<keyof typeof labels>).map((key) => {
                          const value = previous?.[key] ?? 0;
                          const delta = Math.round((selected.stats[key] - value) * 100) / 100;
                          return (
                            <tr key={key} className="border-t border-amber-900/40 leading-4">
                              <th className="text-left text-[11px] text-amber-100">{labels[key]}</th>
                              <td className="text-amber-50/80">{value.toLocaleString("pt-BR")}</td>
                              <td className="font-bold text-white">{selected.stats[key]}</td>
                              <td className={"font-black " + deltaColor(delta)}>
                                {delta ? signed.format(delta) : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              <p className="mb-2 text-xs text-amber-200">
                {amulet ? "No Ferreiro" : "Na mochila"} · {owned}{" "}
                {confirming ? " · Após a compra, " + money(gold - price) : ""}
              </p>
              <GameButton disabled={busy || locked || !data || gold < price} small className="w-full" onClick={buy}>
                {busy ? "Comprando…" : (confirming ? "Confirmar" : "Comprar") + " · " + money(price)}
              </GameButton>
              {confirming && (
                <button className="mt-2 text-xs text-amber-200 underline" disabled={busy} onClick={reset}>
                  Cancelar
                </button>
              )}
              <p role="status" className="mt-2 text-xs text-amber-100">
                {locked && (
                  <strong className="block text-orange-300">
                    Exige Nv. {needed} · Seu nível é {playerLevel}
                  </strong>
                )}
                {notice ||
                  (data && gold < price
                    ? "Faltam " + money(price - gold) + ". Abra baús de partida na mochila."
                    : locked
                      ? ""
                      : "Moedas ganhas nas partidas. Sem compras em dinheiro real.")}
              </p>
            </section>
          </div>
        </div>
      </GoldFrame>
    </dialog>
  );
}
