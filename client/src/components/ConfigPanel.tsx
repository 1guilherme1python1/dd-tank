import type { ReactNode } from "react";
import {
  AVAILABLE_MAPS,
  GAME_MODES,
  TURN_TIME_OPTIONS,
  type GameMode,
  type MatchConfig,
} from "@ddtank/shared";
import { Card, Option } from "./ui";

const MODE_LABEL: Record<GameMode, string> = { "2v2": "2v2", ffa: "Todos contra Todos" };

interface Props {
  config: MatchConfig;
  editable: boolean;
  onChange(patch: Partial<MatchConfig>): void;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium uppercase tracking-wider text-slate-500">{label}</span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

/** Configuração visível para todos; só o admin (editable) altera. */
export default function ConfigPanel({ config, editable, onChange }: Props) {
  return (
    <Card
      title="Configuração da partida"
      right={!editable && <span className="text-xs text-slate-500">Somente o admin edita</span>}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Modo">
          {GAME_MODES.map((mode) => (
            <Option key={mode} active={config.mode === mode} disabled={!editable} onClick={() => onChange({ mode })}>
              {MODE_LABEL[mode]}
            </Option>
          ))}
        </Field>

        <Field label="Mapa">
          {AVAILABLE_MAPS.map((map) => (
            <Option
              key={map.id}
              active={config.mapId === map.id}
              disabled={!editable}
              title={map.description}
              onClick={() => onChange({ mapId: map.id })}
            >
              {map.name}
            </Option>
          ))}
        </Field>

        <Field label="Tempo de turno">
          {TURN_TIME_OPTIONS.map((seconds) => (
            <Option
              key={seconds}
              active={config.turnTimeSeconds === seconds}
              disabled={!editable}
              onClick={() => onChange({ turnTimeSeconds: seconds })}
            >
              {seconds}s
            </Option>
          ))}
        </Field>

        <Field label="Vento">
          <Option active={config.windEnabled} disabled={!editable} onClick={() => onChange({ windEnabled: true })}>
            Ligado
          </Option>
          <Option active={!config.windEnabled} disabled={!editable} onClick={() => onChange({ windEnabled: false })}>
            Desligado
          </Option>
        </Field>

        {config.mode === "2v2" && (
          <Field label="Fogo amigo">
            <Option active={config.friendlyFire} disabled={!editable} onClick={() => onChange({ friendlyFire: true })}>
              Ligado
            </Option>
            <Option active={!config.friendlyFire} disabled={!editable} onClick={() => onChange({ friendlyFire: false })}>
              Desligado
            </Option>
          </Field>
        )}
      </div>
    </Card>
  );
}
