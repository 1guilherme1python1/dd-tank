// Treino e combate usam os mesmos atalhos e ritmo de repetição.
export const CONTROL_TICK_MS = 45;
const directions = {
  arrowleft: "left",
  a: "left",
  arrowright: "right",
  d: "right",
  arrowup: "up",
  w: "up",
  arrowdown: "down",
  s: "down",
} as const;

export function directionForKey(key: string) {
  const normalized = key.toLowerCase();
  return Object.hasOwn(directions, normalized) ? directions[normalized as keyof typeof directions] : undefined;
}
