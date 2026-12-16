import {
  CATEGORY_TABS,
  matchesCategory,
  RARITY_BORDER,
  RARITY_TEXT,
  type CategoryFilter,
} from "../lib/equipmentDisplay";
import EmptySlotIcon from "./EmptySlotIcon";
import { ExperienceBar } from "./Level";
import { useEffect, useMemo, useState } from "react";
import {
  BACKPACK_GRID_SLOTS,
  MATERIAL_NAMES,
  MATERIALS,
  RECYCLE,
  boosted,
  previewGear,
  GLOW,
  combatBonuses,
  computeCharacterStats,
  CRITICAL_BONUS,
  COMBAT_ITEM_IDS,
  DEFAULT_ITEM_CHARGES,
  EQUIPMENT_CATALOG,
  EQUIPMENT_SLOT_LABEL,
  ITEM_CATALOG,
  ITEM_DELAY_COSTS,
  ITEM_ENERGY_COSTS,
  ITEM_IDS,
  LEFT_EQUIPMENT_SLOTS,
  RARITY_LABEL,
  levelProgress,
  requiredLevel,
  RIGHT_EQUIPMENT_SLOTS,
  TACTICAL_ITEM_IDS,
  isCombatItem,
  type AuthUser,
  type BackpackResponse,
  type EquipmentId,
  type EquipmentSlot,
  type EquippedLoadout,
  type ItemId,
} from "@ddtank/shared";
import { ApiError, authApi } from "../lib/authApi";
import { ITEM_KEYS } from "../lib/itemKeys";
import EquipmentThumb from "./EquipmentThumb";
import ChestReward from "./ChestReward";
import type { StoredAccount } from "../lib/session";
import ItemIcon from "./ItemIcon";
import PirateFigure from "./PirateFigure";
import { GameButton, GoldFrame, Plaque } from "./gameTheme";

interface Props {
  account: StoredAccount;
  onClose(): void;
  /** Mantido para compatibilidade com a Praça/App quando o avatar muda. */
  onAvatarChanged?(user: AuthUser): void;
  /** Notifica quem abriu a mochila que o loadout mudou. */
  onEquippedChanged?(equipped: EquippedLoadout): void;
}

type MainTab = "equipment" | "combat";
type CombatFilter = "all" | "skills" | "tactical";

/** Modal da Mochila estilo DDTank: personagem ao vivo ao centro, slots ao redor, atributos e grade de itens. */
export default function BackpackModal({ account, onClose, onEquippedChanged }: Props) {
  const [data, setData] = useState<BackpackResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [notice, setNotice] = useState("");
  const [busySlot, setBusySlot] = useState<EquipmentSlot | null>(null);
  const [mainTab, setMainTab] = useState<MainTab>("equipment");
  const [filter, setFilter] = useState<CategoryFilter>("all");
  const [combatFilter, setCombatFilter] = useState<CombatFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedSkillId, setSelectedSkillId] = useState<ItemId>("attack_plus_2");

  useEffect(() => {
    let alive = true;
    setError(null);
    authApi
      .backpack(account.token)
      .then((res) => {
        if (!alive) return;
        setData(res);
        setSelectedId((prev) => prev ?? res.forge.copies[0]?.uid ?? null);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof ApiError ? err.message : "Não foi possível carregar a mochila.");
      });
    return () => {
      alive = false;
    };
  }, [account.token]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2400);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function applyEquip(slot: EquipmentSlot, itemId: EquipmentId | null, uid?: string) {
    if (busySlot || opening || (itemId && requiredLevel(itemId) > playerLevel)) return;
    setNotice("");
    setBusySlot(slot);
    setError(null);
    try {
      const res = await authApi.equipItem(account.token, { slot, itemId, uid });
      setData(res);
      const removed = data?.equipped[slot];
      if (itemId === null && removed) {
        setSelectedId(data?.forge.worn[slot] ?? null);
        setNotice(EQUIPMENT_CATALOG[removed].name + " voltou à mochila");
      }
      onEquippedChanged?.(res.equipped);
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : "Não foi possível alterar o equipamento.");
    } finally {
      setBusySlot(null);
    }
  }

  const equipped = data?.equipped ?? {};

  const bonuses = data && combatBonuses(data.stats);
  const copies = data?.forge.copies ?? [];
  const selected = copies.find((c) => c.uid === selectedId);
  const base = selected && EQUIPMENT_CATALOG[selected.itemId];
  const selectedItem = base && selected ? { ...base, stats: boosted(base.stats, selected.level) } : null;
  const playerLevel = levelProgress(data?.experience).level;
  const needed = selectedItem ? requiredLevel(selectedItem.id) : 1;
  const locked = needed > playerLevel;
  const selectedIsEquipped = !!selectedItem && data?.forge.worn[selectedItem.slot] === selectedId;
  const swap =
    selectedItem && selected && !selectedIsEquipped && equipped[selectedItem.slot]
      ? computeCharacterStats(previewGear(equipped, selectedItem.slot, selected))
      : null;
  const filtered = copies.filter((c) => matchesCategory(EQUIPMENT_CATALOG[c.itemId], filter));
  const gridCells = Array.from({ length: Math.max(BACKPACK_GRID_SLOTS, filtered.length) }, (_, i) => filtered[i]);
  async function recycle() {
    if (
      !selected ||
      !selectedItem ||
      busySlot ||
      opening ||
      !window.confirm(
        "Reciclar esta cópia +0 de " +
          selectedItem.name +
          "? A peça será consumida e você receberá 150 moedas, 2 pedras II, 1 pedra III e um material aleatório.",
      )
    )
      return;
    setBusySlot(selectedItem.slot);
    try {
      const res = await authApi.recycle(account.token, selected.uid);
      setData(res);
      setSelectedId(res.forge.copies.find((c) => c.itemId === selected.itemId)?.uid ?? null);
      const extra = MATERIALS.find(
        (m) => (res.forge.materials[m] ?? 0) > (data?.forge.materials[m] ?? 0) + (RECYCLE.materials[m] ?? 0),
      );
      setNotice("Reciclado! +150 moedas, 2 pedras II, 1 pedra III" + (extra ? " e " + MATERIAL_NAMES[extra] : ""));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusySlot(null);
    }
  }
  const filteredCombatSkills = useMemo((): readonly ItemId[] => {
    if (combatFilter === "skills") return COMBAT_ITEM_IDS;
    if (combatFilter === "tactical") return TACTICAL_ITEM_IDS;
    return ITEM_IDS;
  }, [combatFilter]);

  const combatGridCells = Array.from(
    { length: Math.max(BACKPACK_GRID_SLOTS, filteredCombatSkills.length) },
    (_, idx) => {
      return filteredCombatSkills[idx] ?? null;
    },
  );

  const selectedSkill = ITEM_CATALOG[selectedSkillId];

  function renderEquipSlot(slot: EquipmentSlot) {
    const itemId = equipped[slot];
    const item = itemId ? EQUIPMENT_CATALOG[itemId] : null;
    const isSelected = item !== null && selectedId === data?.forge.worn[slot];

    return (
      <button
        key={slot}
        type="button"
        disabled={!item || opening || busySlot !== null}
        aria-label={item ? "Desequipar " + item.name : EQUIPMENT_SLOT_LABEL[slot] + " (vazio)"}
        onClick={() => void applyEquip(slot, null)}
        title={
          item
            ? `${item.name} (${EQUIPMENT_SLOT_LABEL[slot]}) — clique para desequipar`
            : `${EQUIPMENT_SLOT_LABEL[slot]} (vazio)`
        }
        className={`group relative flex h-[58px] w-[58px] flex-col items-center justify-center rounded-lg border-2 transition ${
          item
            ? RARITY_BORDER[item.rarity]
            : "border-[#885228] bg-[radial-gradient(circle_at_50%_42%,#502e18,#281409_74%)] shadow-[inset_0_0_6px_#130803]"
        } ${isSelected ? "ring-2 ring-amber-300" : "enabled:hover:border-amber-300/80"} ${busySlot === slot ? "opacity-60" : ""}`}
      >
        {item ? (
          <span className="-mt-1 drop-shadow-[0_2px_2px_#130817]">
            <EquipmentThumb item={item} size={44} level={equipped.levels?.[slot]} />
            {equipped.levels?.[slot] && (
              <b className="absolute top-0 left-0 bg-black/80 text-xs text-amber-200">+{equipped.levels[slot]}</b>
            )}
          </span>
        ) : (
          <EmptySlotIcon slot={slot} />
        )}
        {item && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full border border-amber-200 bg-red-900 text-xs font-black leading-none text-white"
          >
            ×
          </span>
        )}
        <span className="pointer-events-none absolute -bottom-2 rounded bg-[#1b0d06] px-1 text-[9px] font-bold uppercase tracking-wide text-amber-200/90 ring-1 ring-[#7a4a10]">
          {EQUIPMENT_SLOT_LABEL[slot]}
        </span>
      </button>
    );
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-3 md:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Mochila do Personagem"
    >
      <GoldFrame className="w-full max-w-5xl">
        <div className="wood-panel flex max-h-[90vh] flex-col gap-3 overflow-y-auto p-4 text-amber-50 md:p-5">
          {/* Cabeçalho */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Plaque className="text-lg">🎒 Mochila</Plaque>
              {data && (
                <span className="rounded-full border border-amber-400/70 bg-[#24140b]/90 px-3 py-1 text-xs font-black uppercase tracking-wider text-amber-300">
                  Força de combate: {data.stats.power} · {data.forge.gold.toLocaleString("pt-BR")} moedas
                </span>
              )}
            </div>
            <GameButton tone="royal" small onClick={onClose}>
              Fechar
            </GameButton>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-400/70 bg-rose-950/70 px-3 py-2 text-sm font-bold text-rose-100">
              {error}
            </div>
          )}

          {!data ? (
            <div className="flex min-h-[380px] items-center justify-center text-sm font-bold text-amber-200">
              Abrindo mochila...
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_1fr]">
              {/* Coluna esquerda: Personagem + Slots ao redor + Atributos */}
              <div className="flex flex-col gap-3 rounded-xl border-2 border-[#7a4a10] bg-[#2a170c]/90 p-3 shadow-inner">
                <div className="flex items-center justify-between border-b border-[#6b4423] pb-2">
                  <div>
                    <div className="text-sm font-black text-amber-200">{account.user.displayName}</div>
                    <div className="text-[11px] text-amber-200/70">
                      {equipped.clothing ? EQUIPMENT_CATALOG[equipped.clothing].name : "Sem armadura"}
                    </div>
                  </div>
                  <span className="rounded bg-amber-400/20 px-2 py-0.5 text-xs font-black text-amber-300 ring-1 ring-amber-400/50">
                    FC {data.stats.power}
                  </span>
                </div>

                <ExperienceBar xp={data.experience} />
                {/* Palco do personagem com 4 slots à esquerda e 4 à direita */}
                <div className="grid grid-cols-[62px_1fr_62px] items-center gap-2 py-1">
                  <div className="flex flex-col items-center gap-3.5">
                    {LEFT_EQUIPMENT_SLOTS.map((slot) => renderEquipSlot(slot))}
                  </div>

                  <div className="relative flex h-[270px] flex-col items-center justify-end overflow-hidden rounded-xl border-2 border-[#8a5a2b] bg-[radial-gradient(circle_at_50%_40%,#6b4226_0%,#351c0d_62%,#1b0d06_100%)] pb-3">
                    {/* Brilho dourado atrás do personagem */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-10 h-36 w-36 rounded-full bg-amber-300/15 blur-xl"
                    />
                    <div
                      role="status"
                      className="pointer-events-none absolute inset-x-1 top-2 z-10 text-center text-xs font-bold text-amber-100"
                    >
                      {notice && <span className="inline-block rounded-md bg-[#231109]/95 px-2 py-1">{notice}</span>}
                    </div>
                    <PirateFigure id={account.user.avatarId} equipped={equipped} height={210} />
                    {/* Pedestal */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-3 h-4 w-32 rounded-[50%] border border-amber-300/40 bg-gradient-to-b from-[#7a4a10] to-[#2b1606] shadow-md"
                    />
                  </div>

                  <div className="flex flex-col items-center gap-3.5">
                    {RIGHT_EQUIPMENT_SLOTS.map((slot) => renderEquipSlot(slot))}
                  </div>
                </div>

                {/* Atributos somados */}
                <div className="grid grid-cols-5 gap-1.5 pt-1 text-center">
                  {(
                    [
                      ["ATQ", data.stats.attack, "text-rose-300"],
                      ["DEF", data.stats.defense, "text-sky-300"],
                      ["AGI", data.stats.agility, "text-emerald-300"],
                      ["SORTE", data.stats.luck, "text-amber-300"],
                      ["HP", data.stats.hp, "text-lime-300"],
                    ] as const
                  ).map(([label, val, color]) => (
                    <div key={label} className="rounded-lg border border-[#6b4423] bg-[#1e1008]/90 px-1 py-1.5">
                      <div className="text-[10px] font-bold tracking-wider text-amber-200/70">{label}</div>
                      <div className={`text-sm font-black ${color}`}>{val}</div>
                    </div>
                  ))}
                </div>
                {bonuses && (
                  <div className="rounded-lg bg-black/25 px-3 py-2 text-xs text-amber-100">
                    <strong className="text-amber-300">Bônus na arena</strong>
                    <p>
                      Dano +{bonuses.attackPercent.toLocaleString("pt-BR")}% · Dano recebido −
                      {bonuses.defensePercent.toLocaleString("pt-BR")}%
                    </p>
                    <p>
                      Energia +{bonuses.extraEnergy} · Crítico {bonuses.criticalPercent}% (+{CRITICAL_BONUS * 100}% de
                      dano)
                    </p>
                  </div>
                )}
              </div>

              {/* Coluna direita: Abas principais + Filtros + Grade de Itens + Detalhes */}
              <div className="flex flex-col gap-3 rounded-xl border-2 border-[#7a4a10] bg-[#2a170c]/90 p-3 shadow-inner">
                {/* Abas principais: Equipamentos | Combate */}
                <div
                  className="flex flex-wrap items-center gap-2 border-b border-[#6b4423] pb-2"
                  role="tablist"
                  aria-label="Seções da mochila"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mainTab === "equipment"}
                    onClick={() => setMainTab("equipment")}
                    className={`rounded-lg border-2 px-3.5 py-1.5 text-xs font-black uppercase tracking-wider transition ${
                      mainTab === "equipment"
                        ? "border-amber-300 bg-amber-400 text-[#2b1606] shadow"
                        : "border-[#7a4a10] bg-[#1d0f07] text-amber-200 hover:border-amber-300/70"
                    }`}
                  >
                    Equipamentos
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mainTab === "combat"}
                    onClick={() => setMainTab("combat")}
                    className={`rounded-lg border-2 px-3.5 py-1.5 text-xs font-black uppercase tracking-wider transition ${
                      mainTab === "combat"
                        ? "border-amber-300 bg-amber-400 text-[#2b1606] shadow"
                        : "border-[#7a4a10] bg-[#1d0f07] text-amber-200 hover:border-amber-300/70"
                    }`}
                  >
                    Combate ({ITEM_IDS.length})
                  </button>
                </div>

                {mainTab === "equipment" ? (
                  <>
                    {data.chests.length > 0 && (
                      <ChestReward
                        key={data.chests[0]}
                        token={account.token}
                        matchId={data.chests[0]}
                        count={data.chests.length}
                        disabled={!!busySlot}
                        onBusy={setOpening}
                        onReward={({ bundle, backpack }) => {
                          setData(backpack);
                          setNotice("+" + bundle.gold + " moedas · Pedras guardadas no Ferreiro");
                          setFilter("all");
                        }}
                      />
                    )}
                    {!data.inventory.length ? (
                      <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-amber-700 bg-black/20 p-8 text-center text-amber-200">
                        <strong className="text-xl">Mochila vazia</strong>
                        <p className="text-sm">
                          {data.chests.length
                            ? "Abra o baú para ganhar moedas e pedras."
                            : "Compre equipamentos na loja com as moedas das partidas."}
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Abas de categoria */}
                        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Categorias da mochila">
                          {CATEGORY_TABS.map((tab) => (
                            <button
                              key={tab.id}
                              type="button"
                              role="tab"
                              aria-selected={filter === tab.id}
                              onClick={() => setFilter(tab.id)}
                              className={`rounded-md border px-2.5 py-1 text-xs font-black uppercase tracking-wider transition ${
                                filter === tab.id
                                  ? "border-amber-300 bg-amber-400 text-[#2b1606]"
                                  : "border-[#7a4a10] bg-[#1d0f07] text-amber-200 hover:border-amber-300/70"
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>

                        {/* Grade de slots da mochila (6 colunas) */}
                        <div className="grid max-h-[264px] overflow-y-auto p-1 grid-cols-4 gap-2 sm:grid-cols-6">
                          {gridCells.map((copy, index) => {
                            const item = copy && EQUIPMENT_CATALOG[copy.itemId];
                            if (!item) {
                              return (
                                <div
                                  key={`empty-${index}`}
                                  className="flex h-[58px] items-center justify-center rounded-lg border-2 border-[#4c2f18] bg-[#1a0d06]/70"
                                  aria-hidden="true"
                                />
                              );
                            }
                            const isEquipped = data.forge.worn[item.slot] === copy.uid;
                            const isSelected = selectedId === copy.uid;
                            return (
                              <button
                                key={copy.uid}
                                type="button"
                                onClick={() => setSelectedId(copy.uid)}
                                onDoubleClick={() => void applyEquip(item.slot, isEquipped ? null : item.id, copy.uid)}
                                title={
                                  requiredLevel(item.id) > playerLevel
                                    ? "Exige Nv. " + requiredLevel(item.id)
                                    : `${item.name} · ${RARITY_LABEL[item.rarity]} — clique duplo para ${isEquipped ? "desequipar" : "equipar"}`
                                }
                                className={`relative flex h-[58px] items-center justify-center overflow-hidden rounded-lg border-2 transition ${
                                  RARITY_BORDER[item.rarity]
                                } ${isSelected ? "scale-[1.03] ring-2 ring-amber-300" : "hover:border-amber-200"}`}
                              >
                                <EquipmentThumb item={item} size={46} level={copy.level} />
                                <span
                                  className="absolute bottom-0 left-1 rounded bg-black/75 px-1 text-xs font-black"
                                  style={{ color: GLOW[copy.level] || "#ffdf98" }}
                                >
                                  +{copy.level}
                                </span>
                                {requiredLevel(item.id) > playerLevel && (
                                  <span className="absolute right-1 top-1 rounded bg-black/80 px-1 text-[10px] text-orange-300">
                                    Nv. {requiredLevel(item.id)}
                                  </span>
                                )}
                                {isEquipped && (
                                  <span className="absolute right-1 top-1 rounded bg-emerald-500 px-1 text-[9px] font-black leading-tight text-slate-950 shadow">
                                    E
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {/* Painel de detalhes do equipamento selecionado */}
                        <div className="mt-auto rounded-xl border-2 border-[#7a4a10] bg-[#1d0f07]/95 p-3">
                          {selectedItem ? (
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                              <div className="flex items-start gap-3">
                                <div
                                  className={`flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border-2 ${RARITY_BORDER[selectedItem.rarity]}`}
                                >
                                  <EquipmentThumb item={selectedItem} size={48} />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className={`text-sm font-black ${RARITY_TEXT[selectedItem.rarity]}`}>
                                      {selectedItem.name} +{selected?.level}
                                    </span>
                                    <span className="rounded bg-[#3b2314] px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                                      {EQUIPMENT_SLOT_LABEL[selectedItem.slot]} · {RARITY_LABEL[selectedItem.rarity]}
                                      {selectedItem.family && " · Nv. " + needed}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-xs text-amber-100/80">{selectedItem.description}</p>
                                  <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] font-bold">
                                    {selectedItem.stats.attack > 0 && (
                                      <span className="text-rose-300">+{selectedItem.stats.attack} ATQ</span>
                                    )}
                                    {selectedItem.stats.defense > 0 && (
                                      <span className="text-sky-300">+{selectedItem.stats.defense} DEF</span>
                                    )}
                                    {selectedItem.stats.agility > 0 && (
                                      <span className="text-emerald-300">+{selectedItem.stats.agility} AGI</span>
                                    )}
                                    {selectedItem.stats.luck > 0 && (
                                      <span className="text-amber-300">+{selectedItem.stats.luck} SORTE</span>
                                    )}
                                    {selectedItem.stats.hp > 0 && (
                                      <span className="text-lime-300">+{selectedItem.stats.hp} HP</span>
                                    )}
                                  </div>
                                  {swap && (
                                    <div className="mt-1 text-xs text-amber-100">
                                      Ao trocar
                                      {(["attack", "defense", "agility", "luck", "hp"] as const).map((key, i) => {
                                        const delta = Math.round((swap[key] - data.stats[key]) * 100) / 100;
                                        return (
                                          delta !== 0 && (
                                            <span
                                              key={key}
                                              className={delta > 0 ? "ml-2 text-emerald-300" : "ml-2 text-rose-300"}
                                            >
                                              {delta > 0 ? "+" : ""}
                                              {delta} {["ATQ", "DEF", "AGI", "SORTE", "HP"][i]}
                                            </span>
                                          )
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-2">
                                {selected &&
                                  !selected.level &&
                                  !selectedIsEquipped &&
                                  (data.quantities[selected.itemId] ?? 0) > 1 && (
                                    <GameButton tone="ruby" small disabled={opening || !!busySlot} onClick={recycle}>
                                      Reciclar
                                    </GameButton>
                                  )}
                                <GameButton
                                  tone={selectedIsEquipped ? "royal" : "gold"}
                                  small
                                  disabled={locked || opening || busySlot !== null}
                                  onClick={(event) => {
                                    if (event.detail > 1) return;
                                    void applyEquip(
                                      selectedItem.slot,
                                      selectedIsEquipped ? null : selectedItem.id,
                                      selected?.uid,
                                    );
                                  }}
                                >
                                  {locked
                                    ? "Exige Nv. " + needed
                                    : busySlot === selectedItem.slot
                                      ? "Salvando..."
                                      : selectedIsEquipped
                                        ? "Desequipar"
                                        : "Equipar"}
                                </GameButton>
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs text-amber-200/70">
                              Selecione um item na grade para ver os detalhes e equipar no personagem.
                            </p>
                          )}
                        </div>
                      </>
                    )}{" "}
                  </>
                ) : (
                  <>
                    {/* Subfiltros da aba Combate */}
                    <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Categorias de combate">
                      {(
                        [
                          ["all", "Todas"],
                          ["skills", "Habilidades (1–8)"],
                          ["tactical", "Itens Táticos (Z–V)"],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          role="tab"
                          aria-selected={combatFilter === id}
                          onClick={() => setCombatFilter(id)}
                          className={`rounded-md border px-2.5 py-1 text-xs font-black uppercase tracking-wider transition ${
                            combatFilter === id
                              ? "border-amber-300 bg-amber-400 text-[#2b1606]"
                              : "border-[#7a4a10] bg-[#1d0f07] text-amber-200 hover:border-amber-300/70"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {/* Grade de habilidades e itens de combate */}
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(59px,100%),1fr))] gap-2">
                      {combatGridCells.map((skillId, index) => {
                        if (!skillId) {
                          return (
                            <div
                              key={`combat-empty-${index}`}
                              className="aspect-square rounded-lg border-2 border-[#4c2f18] bg-[#1a0d06]/70"
                              aria-hidden="true"
                            />
                          );
                        }
                        const info = ITEM_CATALOG[skillId];
                        const combat = isCombatItem(skillId);
                        const isSelected = selectedSkillId === skillId;
                        return (
                          <button
                            key={skillId}
                            type="button"
                            onClick={() => setSelectedSkillId(skillId)}
                            aria-pressed={isSelected}
                            title={`${info.name} (tecla ${ITEM_KEYS[skillId].toUpperCase()})`}
                            className={`relative aspect-square w-full overflow-hidden rounded-lg border-2 transition ${
                              combat ? "border-amber-400 bg-[#2b160a]" : "border-sky-400 bg-[#102235]"
                            } ${isSelected ? "ring-2 ring-amber-200 ring-offset-1 ring-offset-[#2a170c]" : "hover:border-amber-200"}`}
                          >
                            <ItemIcon id={skillId} inventory />
                          </button>
                        );
                      })}
                    </div>

                    {/* Detalhes do item de combate selecionado */}
                    <div className="mt-auto rounded-xl border-2 border-[#7a4a10] bg-[#1d0f07]/95 p-3">
                      <div className="flex items-start gap-3">
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border-2 border-amber-400 bg-[#2b160a]">
                          <ItemIcon id={selectedSkill.id} inventory />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-black text-amber-300">{selectedSkill.name}</span>
                            <span className="rounded bg-[#3b2314] px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                              Tecla {ITEM_KEYS[selectedSkill.id].toUpperCase()} ·{" "}
                              {isCombatItem(selectedSkill.id) ? "Habilidade Fixa" : "Item Tático"}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-amber-100/85">{selectedSkill.description}</p>
                          <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] font-bold">
                            <span className="text-sky-300">Energia: {ITEM_ENERGY_COSTS[selectedSkill.id]}E</span>
                            <span className="text-amber-300">Delay: +{ITEM_DELAY_COSTS[selectedSkill.id]}</span>
                            <span className="text-emerald-300">
                              {isCombatItem(selectedSkill.id)
                                ? "Uso livre (1x por turno)"
                                : `Cargas por partida: ${DEFAULT_ITEM_CHARGES[selectedSkill.id]}`}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </GoldFrame>
    </div>
  );
}
