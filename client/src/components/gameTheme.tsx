import type { ButtonHTMLAttributes, ReactNode } from "react";

/** Painel de madeira escura com moldura de bronze. */
export function WoodPanel({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`wood-panel ${className}`}>{children}</div>;
}

/** Moldura dourada externa, usada em volta de telas inteiras (praça, arena). */
export function GoldFrame({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`gold-frame ${className}`}>{children}</div>;
}

/** Placa de texto estilo jogo. */
export function Plaque({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`plaque ${className}`}>{children}</div>;
}

export type GameTone = "gold" | "green" | "ruby" | "royal";

/** Botão chanfrado 3D. Tipo "button" por padrão (passe type="submit" quando for o caso). */
export function GameButton({
  tone = "gold",
  small = false,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: GameTone; small?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={`game-btn btn-${tone} ${small ? "btn-small" : ""} ${className}`}
    />
  );
}

export type PixelTone = "gold" | "royal" | "ruby" | "wood" | "emerald" | "amber";

/** Botão arcade pixel art (chanfro duro, afunda ao clicar). Usado no HUD da arena. */
export function PixelButton({
  tone = "gold",
  small = false,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: PixelTone; small?: boolean }) {
  const toneClass = tone === "gold" ? "" : `pixel-btn-${tone}`;
  return (
    <button
      type="button"
      {...props}
      className={`pixel-btn ${toneClass} ${small ? "pixel-btn-small" : ""} ${className}`}
    />
  );
}
