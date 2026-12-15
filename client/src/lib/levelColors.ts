import { MAX_LEVEL } from "@ddtank/shared";

export const LEVEL_COLORS = [
  { start: 1, name: "Prata", light: "#f1f6ff", mid: "#9daec4", dark: "#384565" },
  { start: 10, name: "Verde", light: "#9affbf", mid: "#2ddc74", dark: "#055345" },
  { start: 20, name: "Azul", light: "#93edff", mid: "#289fff", dark: "#153985" },
  { start: 30, name: "Violeta", light: "#efbaff", mid: "#b560ff", dark: "#501a92" },
  { start: 40, name: "Laranja", light: "#ffd69a", mid: "#ff9133", dark: "#a3340a" },
  { start: 50, name: "Vermelho", light: "#ffa399", mid: "#ff4057", dark: "#8c0836" },
  { start: MAX_LEVEL, name: "Ouro", light: "#fff7ac", mid: "#ffd033", dark: "#be5804" },
] as const;

export function levelColor(level: number) {
  return LEVEL_COLORS[Math.min(LEVEL_COLORS.length - 1, Math.floor(level / 10))];
}
