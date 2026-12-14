interface Props {
  /** Cor do personagem (time ou paleta do FFA). */
  color: string;
  size?: number;
  /** Coroa dourada acima do capacete (admin). */
  crowned?: boolean;
}

/** Bonequinho chibi em SVG para os cartões da sala e a identidade do jogador. */
export default function PlayerAvatar({ color, size = 72, crowned = false }: Props) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className="drop-shadow-md">
      {/* corpo */}
      <rect x="20" y="38" width="24" height="18" rx="9" fill={color} stroke="#24140b" strokeWidth="2.5" />
      {/* cabeça */}
      <circle cx="32" cy="28" r="15" fill="#fde7c8" stroke="#24140b" strokeWidth="2.5" />
      {/* capacete na cor do personagem */}
      <path d="M17 24 Q32 6 47 24 L47 27 Q32 18 17 27 Z" fill={color} stroke="#24140b" strokeWidth="2" />
      <path d="M17 27 Q32 18 47 27" fill="none" stroke="#fbbf24" strokeWidth="1.6" />
      {/* olhos com brilho */}
      <circle cx="26" cy="31" r="2.6" fill="#24140b" />
      <circle cx="38" cy="31" r="2.6" fill="#24140b" />
      <circle cx="26.9" cy="30.1" r="0.9" fill="#fff" />
      <circle cx="38.9" cy="30.1" r="0.9" fill="#fff" />
      {/* bochechas e sorriso */}
      <ellipse cx="22" cy="36" rx="2.8" ry="1.8" fill="#fb7185" opacity="0.55" />
      <ellipse cx="42" cy="36" rx="2.8" ry="1.8" fill="#fb7185" opacity="0.55" />
      <path d="M28 37 Q32 40.5 36 37" fill="none" stroke="#24140b" strokeWidth="1.8" strokeLinecap="round" />
      {crowned && (
        <path d="M23 9 L27 15 L32 4 L37 15 L41 9 L41 15 L23 15 Z" fill="#fbbf24" stroke="#7c4a03" strokeWidth="1.5" />
      )}
    </svg>
  );
}
