import { useEffect, useState } from "react";
import {
  BONUS,
  RARITY_LABEL,
  type EquipmentItem,
  MAX_FORGE,
  MATERIALS,
  MATERIAL_NAMES,
  STONES,
  STONE_POWER,
  quote,
  boosted,
  computeCharacterStats,
  previewGear,
  EQUIPMENT_CATALOG,
  GLOW,
  type EquippedLoadout,
  type ForgeResult,
  type BackpackResponse,
  type Material,
  type Stone,
} from "@ddtank/shared";
import { authApi } from "../lib/authApi";
import { CATEGORY_TABS, matchesCategory, RARITY_BORDER, type CategoryFilter } from "../lib/equipmentDisplay";
import EquipmentThumb from "./EquipmentThumb";
import { GoldFrame, GameButton, Plaque } from "./gameTheme";
import { Workshop, MaterialIcon } from "./ForgeArt";
import "./forge.css";

const labels = { attack: "ATQ", defense: "DEF", agility: "AGI", luck: "Sorte", hp: "HP" };
const description = (id: Material) =>
  id === "transfer"
    ? "Reservada para transferência futura"
    : id === "luck"
      ? "+10 pontos de chance"
      : id === "protection"
        ? "Evita queda de nível"
        : "Poder " + STONE_POWER[id];
export default function Forge({
  token,
  onGear,
  onClose,
}: {
  token: string;
  onGear: (gear: EquippedLoadout) => void;
  onClose: () => void;
}) {
  const [data, setData] = useState<BackpackResponse>();
  const [uid, select] = useState("");
  const [filter, setFilter] = useState<CategoryFilter>("all");
  const [stones, setStones] = useState<Stone[]>([]);
  const [luck, setLuck] = useState(false),
    [protect, setProtect] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [result, setResult] = useState<ForgeResult>();
  const [info, setInfo] = useState(false);
  useEffect(() => {
    let live = true;
    authApi
      .backpack(token)
      .then((d) => {
        if (live) {
          setData(d);
          select(d.forge.copies[0]?.uid ?? "");
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [token]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (!busy && e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [busy, onClose]);
  const forge = data?.forge;
  const copy = forge?.copies.find((c) => c.uid === uid);
  const level = copy?.level ?? 0;
  const max = level === MAX_FORGE;
  const item = copy && EQUIPMENT_CATALOG[copy.itemId];
  const next = Math.min(MAX_FORGE, level + 1);
  const before = item && boosted(item.stats, level),
    after = item && boosted(item.stats, next);
  const power = (l: number) =>
    copy && item && data
      ? computeCharacterStats(previewGear(data.equipped, item.slot, { ...copy, level: l })).power
      : 0;
  const noLuck = copy && quote(copy, { stones, luck: false, protection: false });
  const useLuck = luck && !!noLuck && noLuck.chance < 100;
  const q = copy && quote(copy, { stones, luck: useLuck, protection: protect });
  const useProtection = protect && !!q?.risk;
  const available = (m: Material) => (forge?.materials[m] ?? 0) - stones.filter((s) => s === m).length;
  const copies = forge?.copies.filter((c) => matchesCategory(EQUIPMENT_CATALOG[c.itemId], filter)) ?? [];
  function clear() {
    setStones([]);
    setLuck(false);
    setProtect(false);
    setError("");
    setResult(undefined);
  }
  function add(id: Material) {
    setResult(undefined);
    setError("");
    if (id === "luck") setLuck(!useLuck);
    else if (id === "protection") setProtect(!useProtection);
    else if (id !== "transfer" && stones.length < 3) setStones([...stones, id]);
  }
  async function attempt() {
    if (!copy || busy || !stones.length || max) return;
    setBusy(true);
    setError("");
    setResult(undefined);
    try {
      const [res] = await Promise.all([
        authApi.strengthen(token, { uid, stones, luck: useLuck, protection: useProtection, attempts: copy.attempts }),
        new Promise((resolve) => setTimeout(resolve, 1050)),
      ]);
      setData(res.backpack);
      onGear(res.backpack.equipped);
      clear();
      setResult({ success: res.success, before: res.before, after: res.after, chance: res.chance });
    } catch (e) {
      clear();
      setError((e as Error).message);
      try {
        const fresh = await authApi.backpack(token);
        setData(fresh);
        onGear(fresh.equipped);
      } catch {
        /* keep the original error */
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <div role="dialog" aria-modal="true" aria-label="Ferreiro" className="forge-overlay">
      <GoldFrame className="w-full max-w-[1020px]">
        <div className="forge wood-panel">
          <header className="flex items-center gap-3">
            <Plaque className="text-lg">Ferreiro</Plaque>
            <span className="hidden text-sm font-black uppercase tracking-widest text-amber-300 sm:block">
              Fortalecimento
            </span>
            <strong className="ml-auto rounded-full border border-amber-600 bg-black/50 px-3 py-1 text-sm text-amber-300">
              ◆ {forge?.gold.toLocaleString("pt-BR") ?? "—"} moedas
            </strong>
            <GameButton tone="royal" small onClick={onClose} disabled={busy}>
              Fechar
            </GameButton>
          </header>
          <div className="forge-layout">
            <section className="forge-panel">
              <div className="flex items-center justify-between px-1 pb-2">
                <strong>{item ? forgeName(item) + " +" + level : "Bancada do ferreiro"}</strong>
                <button className="text-xs text-amber-300 underline" onClick={() => setInfo(!info)}>
                  {info ? "Ocultar" : "Como funciona?"}
                </button>
              </div>
              {info && (
                <p className="mb-2 text-xs">
                  Use 1 a 3 pedras. A primeira unidade de poder ativa a chance base. Cada ponto extra soma 1 ponto
                  percentual. Sorte soma 10 e cada falha seguida soma 5 até o próximo sucesso. Cada tentativa consome
                  moedas e materiais. Na falha, o risco de perder um nível é 25% nas tentativas de +6 a +9 e 50% de +10
                  a +12. Proteção evita essa perda. A peça nunca é destruída. A vida é arredondada após somar o
                  equipamento.
                </p>
              )}
              <div
                className={"forge-stage " + (busy ? "striking" : result?.success ? "forged" : result ? "smoked" : "")}
              >
                <Workshop />
                <div className="forge-center">
                  {item ? <EquipmentThumb item={item} level={level} size={81} /> : <span>?</span>}
                </div>
                {result &&
                  Array.from({ length: 16 }, (_, i) => (
                    <i key={i} className="burst" style={{ rotate: i * 22.5 + "deg" }} />
                  ))}
                {(["luck", "protection"] as const).map((id, i) => (
                  <button
                    key={id}
                    className={"charm-slot " + (i ? "right-3" : "left-3")}
                    aria-pressed={i ? useProtection : useLuck}
                    disabled={busy || !copy || max || !forge?.materials[id] || (i ? !q?.risk : noLuck?.chance === 100)}
                    onClick={() => add(id)}
                  >
                    <MaterialIcon id={id} />
                    <span>{i ? "Proteção" : "Sorte"}</span>
                  </button>
                ))}
                <div className="forge-stones">
                  {[0, 1, 2].map((i) => (
                    <button
                      key={i}
                      disabled={busy || !stones[i]}
                      aria-label={"Remover pedra " + (i + 1)}
                      onClick={() => setStones(stones.filter((_, j) => j !== i))}
                    >
                      {stones[i] ? <MaterialIcon id={stones[i]} /> : "+"}
                    </button>
                  ))}
                </div>
              </div>
              <div aria-live="polite" className="min-h-7 py-1 text-center text-sm font-black text-amber-200">
                {error ||
                  (busy
                    ? "Fortalecendo…"
                    : result
                      ? result.success
                        ? "Sucesso! +" + result.before + " → +" + level
                        : result.after < result.before
                          ? "Falhou. Nível caiu para +" + level
                          : "Falhou. Nível mantido em +" + level
                      : max
                        ? "Nível máximo atingido"
                        : !copy
                          ? "Escolha um equipamento"
                          : !stones.length
                            ? "Selecione até três pedras abaixo"
                            : "+" + level + " → +" + next + "  ·  Bônus de " + BONUS[next] + "%")}
              </div>
              <div className="grid grid-cols-4 gap-1 sm:grid-cols-8">
                {MATERIALS.map((id) => {
                  const disabled =
                    busy ||
                    !copy ||
                    max ||
                    available(id) <= 0 ||
                    id === "transfer" ||
                    (id === "luck"
                      ? noLuck?.chance === 100
                      : id === "protection"
                        ? !q?.risk
                        : stones.length >= 3 || (!!stones.length && noLuck?.chance === 100));
                  return (
                    <button
                      key={id}
                      className="material"
                      title={MATERIAL_NAMES[id] + " · " + description(id)}
                      aria-label={MATERIAL_NAMES[id]}
                      aria-pressed={id === "luck" ? useLuck : id === "protection" ? useProtection : false}
                      disabled={disabled}
                      onClick={() => add(id)}
                    >
                      <MaterialIcon id={id} />
                      <small>{available(id)}</small>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-amber-100/80">
                Pedras I–V · Poder {STONES.map((s) => STONE_POWER[s]).join(" / ")}. Sorte +10 pontos. Proteção evita
                queda. Transferência indisponível.
              </p>
              {q && !max && (
                <>
                  <div className="mt-3 flex flex-wrap justify-between text-sm font-bold">
                    <span>Sucesso {q.chance}%</span>
                    <span className="text-xs text-amber-200">
                      Base {q.base} · Pedras +{q.boost} · Sorte +{useLuck ? 10 : 0} · Falhas +{q.pity}
                    </span>
                  </div>
                  <div className="chance">
                    <div style={{ width: q.chance + "%" }} />
                  </div>
                </>
              )}
              <div className="mt-3 flex items-center justify-between gap-2">
                <p className="text-xs text-amber-200">
                  {!copy
                    ? "Compre peças na loja."
                    : max
                      ? "Bônus máximo de 55%"
                      : q?.drop
                        ? "Se falhar, " + q.drop + "% de risco de perder 1 nível."
                        : "Sem risco de perder nível."}
                </p>
                <GameButton
                  disabled={busy || !q || max || !stones.length || (forge?.gold ?? 0) < q.gold}
                  onClick={attempt}
                >
                  {max ? "Máximo" : q && forge && forge.gold < q.gold ? "Moedas insuficientes" : "Fortalecer"}
                  {q && !max ? " · " + q.gold + " moedas" : ""}
                </GameButton>
              </div>
            </section>
            <section className="forge-panel flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <strong>Mochila</strong>
                <span className="text-xs text-amber-300">
                  Evento · {forge ? 5 - (forge.opened % 5) : "—"} baús até o bônus
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {CATEGORY_TABS.map((tab) => (
                  <button
                    className="forge-filter"
                    key={tab.id}
                    aria-pressed={tab.id === filter}
                    onClick={() => {
                      setFilter(tab.id);
                      if (item && !matchesCategory(item, tab.id)) {
                        clear();
                        select(
                          forge?.copies.find((c) => matchesCategory(EQUIPMENT_CATALOG[c.itemId], tab.id))?.uid ?? "",
                        );
                      }
                    }}
                    disabled={busy}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="forge-bag">
                {copies.map((c) => {
                  const it = EQUIPMENT_CATALOG[c.itemId];
                  return (
                    <button
                      key={c.uid}
                      title={forgeName(it) + " +" + c.level}
                      aria-label={forgeName(it) + " +" + c.level}
                      aria-pressed={c.uid === uid}
                      disabled={busy}
                      className={"relative grid place-items-center rounded-lg border-2 " + RARITY_BORDER[it.rarity]}
                      onClick={() => {
                        clear();
                        select(c.uid);
                      }}
                    >
                      <EquipmentThumb item={it} size={48} level={c.level} />
                      <small style={{ color: GLOW[c.level] || "#ffe697" }}>+{c.level}</small>
                      {forge?.worn[it.slot] === c.uid && <b>E</b>}
                    </button>
                  );
                })}
                {!copies.length && (
                  <p className="col-span-full m-auto p-4 text-center text-sm text-amber-100">
                    {!data
                      ? "Carregando…"
                      : forge?.copies.length
                        ? "Nenhum item nesta categoria."
                        : "Abra os baús na mochila e use as moedas para comprar equipamentos na loja."}
                  </p>
                )}
              </div>
              <div className="forge-summary">
                <strong>{item ? forgeName(item) : "Prévia de atributos"}</strong>
                {item && before && after ? (
                  <>
                    <p className="mb-2 text-xs text-amber-300">
                      {max ? "Nível máximo" : "Se equipado · +" + level + " → +" + next} · {BONUS[level]}% →{" "}
                      {BONUS[next]}%
                    </p>
                    {(Object.keys(labels) as (keyof typeof labels)[])
                      .filter((k) => before[k])
                      .map((k) => (
                        <div key={k}>
                          <span>{labels[k]}</span>
                          <span>{before[k].toLocaleString("pt-BR")}</span>
                          <span>→</span>
                          <strong>{after[k].toLocaleString("pt-BR")}</strong>
                        </div>
                      ))}
                    <div className="mt-1 border-t border-amber-800 pt-1">
                      <span>FC</span>
                      <span>{power(level)}</span>
                      <span>→</span>
                      <strong>{power(next)}</strong>
                    </div>
                  </>
                ) : (
                  <p className="my-2 text-sm">Selecione uma peça para comparar os atributos.</p>
                )}
              </div>
              <p className="text-xs leading-5 text-amber-100/80">
                A cada 5 baús, ganhe uma Pedra V extra. Compre amuletos na loja ou recicle peças repetidas +0 na
                mochila.
              </p>
            </section>
          </div>
        </div>
      </GoldFrame>
    </div>
  );
}

function forgeName(item: EquipmentItem) {
  return item.family ? item.name + " · " + RARITY_LABEL[item.rarity] : item.name;
}
