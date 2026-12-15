import { AVATAR_OPTIONS, type AvatarId } from "@ddtank/shared";

interface Props {
  value: AvatarId;
  onChange(id: AvatarId): void;
  disabled?: boolean;
}

/** Seletor visual de avatar: grade 3×2 em madeira e latão, com o sprite pixelado e o nome do escolhido. */
export default function AvatarPicker({ value, onChange, disabled = false }: Props) {
  const selected = AVATAR_OPTIONS.find((o) => o.id === value);
  return (
    <div className="flex flex-col gap-2">
      <div className="mx-auto grid w-full max-w-[240px] grid-cols-3 gap-2" role="radiogroup" aria-label="Escolha seu personagem">
        {AVATAR_OPTIONS.map((option) => {
          const on = option.id === value;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={option.label}
              title={option.label}
              disabled={disabled}
              onClick={() => onChange(option.id)}
              className={`pixel-panel-soft flex h-[68px] w-full items-center justify-center p-1 transition-transform active:translate-y-[2px] disabled:opacity-60 ${
                on ? "border-[#fde047] ring-2 ring-[#fde047]" : ""
              }`}
              style={on ? { borderColor: "#fde047" } : undefined}
            >
              <img
                src={`/assets/${option.file}`}
                alt=""
                className="h-full w-full object-contain"
                style={{ imageRendering: "pixelated" }}
                draggable={false}
              />
            </button>
          );
        })}
      </div>
      <p className="pixel-font text-center text-[9px] leading-relaxed text-[#3b2314]">{selected?.label ?? ""}</p>
    </div>
  );
}
