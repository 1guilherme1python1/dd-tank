import type { ReactNode } from "react";
import {
  AVAILABLE_MAPS,
  DEFAULT_ITEM_CHARGES,
  GAME_MODES,
  ITEM_CATALOG,
  TACTICAL_ITEM_IDS,
  TURN_TIME_OPTIONS,
  type GameMode,
  type MatchConfig,
} from "@ddtank/shared";
import { ITEM_KEYS } from "../lib/itemKeys";
import ItemIcon from "./ItemIcon";
import { PixelButton } from "./gameTheme";

const MODE_LABEL: Record<GameMode, string> = { "2v2": "2v2", ffa: "Todos contra Todos" };

interface Props {
  config: MatchConfig;
  editable: boolean;
  onChange(patch: Partial<MatchConfig>): void;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="font-label text-[13px] uppercase tracking-wide text-[#e9d3a6]/90">{label}</span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

/** Seletor segmentado no estilo do jogo. Só o admin altera (editable). */
function Seg({
  active,
  disabled,
  onClick,
  children,
  title,
}: {
  active: boolean;
  disabled: boolean;
  onClick(): void;
  children: ReactNode;
  title?: string;
}) {
  return (
    <PixelButton
      tone={active ? "gold" : "wood"}
      small
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-pressed={active}
    >
      {children}
    </PixelButton>
  );
}

/** Configuração da partida. Visível para todos; só o admin edita. */
export default function ConfigPanel({ config, editable, onChange }: Props) {
  return (
    <section className="pixel-panel lobby-panel flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="pixel-font text-[10px] text-[#fde68a]" style={{ textShadow: "1px 1px 0 #1b0d06" }}>
          Regras da partida
        </span>
        {!editable && <span className="text-xs text-[#e9d3a6]/70">Dono da sala edita</span>}
      </div>

      <Field label="Modo">
        {GAME_MODES.map((mode) => (
          <Seg key={mode} active={config.mode === mode} disabled={!editable} onClick={() => onChange({ mode })}>
            {MODE_LABEL[mode]}
          </Seg>
        ))}
      </Field>

      <Field label="Mapa">
        {AVAILABLE_MAPS.map((map) => (
          <Seg
            key={map.id}
            active={config.mapId === map.id}
            disabled={!editable}
            title={map.description}
            onClick={() => onChange({ mapId: map.id })}
          >
            {map.name}
          </Seg>
        ))}
      </Field>

      <Field label="Tempo de turno">
        {TURN_TIME_OPTIONS.map((seconds) => (
          <Seg
            key={seconds}
            active={config.turnTimeSeconds === seconds}
            disabled={!editable}
            onClick={() => onChange({ turnTimeSeconds: seconds })}
          >
            {seconds}s
          </Seg>
        ))}
      </Field>

      <Field label="Vento">
        <Seg active={config.windEnabled} disabled={!editable} onClick={() => onChange({ windEnabled: true })}>
          Ligado
        </Seg>
        <Seg active={!config.windEnabled} disabled={!editable} onClick={() => onChange({ windEnabled: false })}>
          Desligado
        </Seg>
      </Field>

      {config.mode === "2v2" && (
        <Field label="Fogo amigo">
          <Seg active={config.friendlyFire} disabled={!editable} onClick={() => onChange({ friendlyFire: true })}>
            Ligado
          </Seg>
          <Seg active={!config.friendlyFire} disabled={!editable} onClick={() => onChange({ friendlyFire: false })}>
            Desligado
          </Seg>
        </Field>
      )}

      {/* Mochila: todos os itens do catálogo com a carga inicial de cada um. */}
      <div className="flex flex-col gap-2 border-t-2 border-[#1b0d06] pt-3">
        <span className="font-label text-[13px] uppercase tracking-wide text-[#e9d3a6]/90">Mochila</span>
        <div className="grid grid-cols-3 gap-2">
          {TACTICAL_ITEM_IDS.map((id) => {
            const info = ITEM_CATALOG[id];
            return (
              <div
                key={id}
                title={`${info.name}: ${info.description} (tecla ${ITEM_KEYS[id]})`}
                className="pixel-panel-soft relative flex aspect-square flex-col items-center justify-center gap-1 p-1 text-center"
              >
                <ItemIcon id={id} size={32} />
                <span className="font-label text-[11px] leading-none text-amber-100">{info.name}</span>
                <span className="pixel-font absolute -right-1.5 -top-1.5 border-2 border-[#1b0d06] bg-[#7c2d12] px-1 text-[7px] leading-none text-amber-100">
                  x{DEFAULT_ITEM_CHARGES[id]}
                </span>
              </div>
            );
          })}
        </div>
        <p className="font-label text-[12px] text-[#e9d3a6]/70">Cargas iniciais. Durante seu turno, use as teclas 1 a 8 e Z, X, C, V.</p>
      </div>
    </section>
  );
}
