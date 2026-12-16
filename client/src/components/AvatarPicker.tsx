import { characterLook, pirateId, type AvatarId, type PirateLook } from "@ddtank/shared";
import PirateFigure from "./PirateFigure";

interface Props {
  value: AvatarId;
  onChange(id: AvatarId): void;
  disabled?: boolean;
}

export default function AvatarPicker({ value, onChange, disabled = false }: Props) {
  const look = characterLook(value);
  function change(patch: Partial<PirateLook>) {
    onChange(pirateId({ ...look, ...patch }));
  }

  return (
    <div className="flex flex-col gap-2">
      <fieldset
        disabled={disabled}
        className="rounded-xl border border-amber-800 bg-[#321a11] p-2 text-xs font-bold text-amber-100"
      >
        <div className="flex items-center justify-between">
          <PirateFigure id={value} height={118} />
          <div className="grid gap-1">
            <label>
              Cabelo
              <select
                value={look.style}
                className="block rounded border border-amber-700 bg-[#21110c] p-1"
                onChange={(e) => change({ style: Number(e.target.value) })}
              >
                <option value="0">Clássico</option>
                <option value="2">Rabo alto</option>
                <option value="3">Chanel</option>
              </select>
            </label>
          </div>
        </div>
        <div className="flex justify-around py-2" role="group" aria-label="Cor do cabelo">
          {window.PirateArt.tones.map(([name, color], i) => (
            <button
              key={name}
              type="button"
              aria-label={name}
              title={name}
              aria-pressed={look.tone === i}
              className="h-5 w-5 rounded-full border border-white/50 aria-pressed:outline-2 aria-pressed:outline-offset-2 aria-pressed:outline-amber-300"
              style={{ backgroundColor: color }}
              onClick={() => change({ tone: i })}
            />
          ))}
        </div>
        <div className="flex justify-around pt-1">
          <label>
            <input type="checkbox" checked={look.effects} onChange={(e) => change({ effects: e.target.checked })} />{" "}
            Efeitos
          </label>
        </div>
      </fieldset>
      <p className="text-center text-xs text-[#603417]">Ganhe moedas e pedras nas partidas. Compre equipamentos na loja.</p>
    </div>
  );
}
