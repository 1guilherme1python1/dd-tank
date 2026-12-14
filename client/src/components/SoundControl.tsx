import { useSoundSettings } from "../lib/soundEngine";
import { UiIcon } from "./ItemIcon";

/** Botão de mudo e controle de volume em caixa de madeira e latão. Preferências ficam salvas no navegador. */
export default function SoundControl() {
  const { muted, volume, toggleMute, setVolume } = useSoundSettings();
  return (
    <div className="pixel-panel flex items-center gap-2 px-1.5 py-1">
      <button
        type="button"
        onClick={toggleMute}
        aria-label={muted ? "Ativar som" : "Silenciar som"}
        aria-pressed={muted}
        title={muted ? "Ativar som" : "Silenciar som"}
        className="pixel-slot flex h-7 w-7 items-center justify-center hover:bg-[#3b2012]"
      >
        <UiIcon kind={muted ? "speaker-off" : "speaker"} size={16} />
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={muted ? 0 : volume}
        onChange={(event) => setVolume(Number(event.target.value))}
        aria-label="Volume"
        title={`Volume: ${Math.round((muted ? 0 : volume) * 100)}%`}
        className="pixel-range"
      />
    </div>
  );
}
