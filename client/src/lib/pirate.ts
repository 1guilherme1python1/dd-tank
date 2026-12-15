import {
  characterLook,
  EQUIPMENT_SLOTS,
  type AvatarId,
  type EquippedLoadout,
  type EquipmentSlot,
} from "@ddtank/shared";

interface Renderer {
  icon(slot: EquipmentSlot): void;
  draw(
    ms: number,
    options?: {
      battle?: boolean;
      portrait?: boolean;
      empty?: boolean;
      step?: number;
      walk?: number;
      brace?: number;
      kick?: number;
      aim?: number;
      view?: number;
      rest?: number;
      wave?: number;
      leap?: number;
    },
  ): void;
}

declare global {
  interface Window {
    PirateArt: {
      create(context: CanvasRenderingContext2D, look: ReturnType<typeof characterLook>): Renderer;
      tones: string[][];
    };
  }
}

// Keep one renderer per live canvas. A battle canvas may alternate between players.
const contexts = new WeakMap<CanvasRenderingContext2D, Map<string, Renderer>>();

export function pirateRenderer(ctx: CanvasRenderingContext2D, id: AvatarId, gear?: EquippedLoadout): Renderer {
  const key = gear ? [id, ...EQUIPMENT_SLOTS.map((slot) => gear[slot])].join("|") : id;
  let cache = contexts.get(ctx);
  if (!cache) {
    cache = new Map();
    contexts.set(ctx, cache);
  }
  let art = cache.get(key);
  if (!art) {
    art = window.PirateArt.create(ctx, characterLook(id, gear));
    if (cache.size >= 8) cache.clear();
    cache.set(key, art);
  }
  return art;
}
