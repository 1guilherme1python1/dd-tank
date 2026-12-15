import { AVAILABLE_MAPS, MAP_WIND_LIMITS, type MapId } from "@ddtank/shared";
import MapPreview from "./MapPreview";
import { GameButton, GoldFrame, Plaque } from "./gameTheme";

interface Props {
  currentId: MapId;
  onPick(mapId: MapId): void;
  onClose(): void;
}

/** Grade 3×2 com todos os mapas: fundo pixel art, nome, descrição e vento máximo. */
export default function MapPickerModal({ currentId, onPick, onClose }: Props) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Escolher mapa"
      onClick={onClose}
    >
      <GoldFrame className="w-full max-w-4xl">
        <div className="parchment flex flex-col gap-4 p-5" onClick={(e) => e.stopPropagation()}>
          <Plaque className="self-start">Escolher mapa</Plaque>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {AVAILABLE_MAPS.map((map) => {
              const active = map.id === currentId;
              return (
                <button
                  key={map.id}
                  type="button"
                  onClick={() => onPick(map.id)}
                  aria-pressed={active}
                  className={`flex flex-col gap-2 border-2 bg-[#1b0d06] p-2 text-left ${
                    active ? "border-amber-300" : "border-[#1b0d06] hover:border-amber-500"
                  }`}
                >
                  <div className="border-2 border-[#1b0d06]">
                    <MapPreview mapId={map.id} />
                  </div>
                  <span className="pixel-font text-[10px] text-[#fde68a]">{map.name}</span>
                  <span className="font-label text-[13px] leading-snug text-[#f5e6c4]/85">{map.description}</span>
                  <span className="font-label text-[13px] text-amber-200">Vento até ±{MAP_WIND_LIMITS[map.id].toFixed(1)}</span>
                </button>
              );
            })}
          </div>
          <div className="flex justify-end">
            <GameButton tone="royal" onClick={onClose}>
              Fechar
            </GameButton>
          </div>
        </div>
      </GoldFrame>
    </div>
  );
}
