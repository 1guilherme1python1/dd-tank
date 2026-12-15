import { useState, type CSSProperties } from "react";
import { QUICK_CHAT_PHRASES, type Player, type QuickChatId, type TeamColor } from "@ddtank/shared";
import type { QuickChatBubble } from "../lib/quickChat";
import LobbyFigure from "./LobbyFigure";
import { PixelButton } from "./gameTheme";

const TEAMS: TeamColor[] = ["RED", "BLUE"];
const TEAM_NAME: Record<TeamColor, string> = { RED: "TIME VERMELHO", BLUE: "TIME AZUL" };

/** Cor do círculo rúnico: dourado para o admin e nível 5+; time azul ciano; vermelho rubro; FFA dourado suave. */
export function runeColorFor(player: Player, isFfa: boolean): string {
  if (player.isAdmin || player.level >= 5) return "#fef08a";
  if (isFfa) return "#fcd34d";
  return player.team === "BLUE" ? "#38bdf8" : "#f87171";
}

/** Aro do medalhão de nível: bronze 1–2, prata 3–5, ouro 6+. */
export function levelTier(level: number): "bronze" | "silver" | "gold" {
  if (level >= 6) return "gold";
  if (level >= 3) return "silver";
  return "bronze";
}

/** Cantoneira de latão/ouro em cada canto do cartão. */
function CornerOrnaments() {
  return (
    <>
      <span aria-hidden="true" className="lobby-corner lobby-corner--tl" />
      <span aria-hidden="true" className="lobby-corner lobby-corner--tr" />
      <span aria-hidden="true" className="lobby-corner lobby-corner--bl" />
      <span aria-hidden="true" className="lobby-corner lobby-corner--br" />
    </>
  );
}

/** Balão de fala branco estilo quadrinhos, com a pontinha apontando para o personagem. */
function SpeechBubble({ text }: { text: string }) {
  return (
    <div role="status" className="lobby-bubble">
      {text}
    </div>
  );
}

function StatusPlate({ player }: { player: Player }) {
  const plate = !player.connected
    ? { text: "RECONECTANDO", cls: "lobby-plate--off" }
    : player.isReady
      ? { text: "PRONTO!", cls: "lobby-plate--ready" }
      : player.isAdmin
        ? { text: "DONO", cls: "lobby-plate--owner" }
        : { text: "AGUARDANDO", cls: "lobby-plate--wait" };
  return <span className={`lobby-plate ${plate.cls}`}>{plate.text}</span>;
}

function LevelMedal({ level }: { level: number }) {
  return (
    <div className={`lobby-medal lobby-medal--${levelTier(level)}`} aria-label={`Nível ${level}`}>
      NV. {level}
    </div>
  );
}

export interface PlayerCardProps {
  player: Player;
  /** Cor do time (ou do lugar, no FFA). */
  color: string;
  isFfa: boolean;
  isMe: boolean;
  /** Quem olha é o admin da sala. */
  isAdmin: boolean;
  is2v2: boolean;
  bubble?: QuickChatBubble;
  onMove(team: TeamColor): void;
  onKick(): void;
  onQuickChat(phraseId: QuickChatId): void;
}

/** Cartão de jogador da sala de espera, no estilo do DDTank: personagem heroico, rúnas e moldura de latão. */
export default function PlayerCard({
  player,
  color,
  isFfa,
  isMe,
  isAdmin,
  is2v2,
  bubble,
  onMove,
  onKick,
  onQuickChat,
}: PlayerCardProps) {
  const [chatOpen, setChatOpen] = useState(false);
  // Pronto: a moldura fica dourada, em vez da cor do time.
  const frame = player.isReady ? "#fbbf24" : color;

  return (
    <div
      className={`lobby-card lobby-card--ddtank flex min-h-[260px] flex-col ${player.isReady ? "lobby-card--ready" : ""}`}
      style={{ "--team": frame } as CSSProperties}
    >
      <CornerOrnaments />

      <div className="lobby-card-bar relative z-10 flex items-center justify-between gap-2 px-2 py-1.5">
        <span className="flex min-w-0 items-center gap-1.5">
          {player.isAdmin && (
            <img
              src="/assets/icon-crown.png"
              alt="Admin"
              width={18}
              height={18}
              style={{ imageRendering: "pixelated" }}
              className="lobby-crown shrink-0"
            />
          )}
          <span
            className={`pixel-font truncate text-[9px] ${isMe ? "text-[#fde047]" : "text-amber-50"}`}
            title={player.nickname}
          >
            {player.nickname}
          </span>
          {isMe && <span className="font-label shrink-0 text-[13px] text-amber-300">(VOCÊ)</span>}
        </span>
        {isMe && (
          <div className="relative shrink-0">
            <button
              type="button"
              aria-label="Abrir falas rápidas"
              aria-expanded={chatOpen}
              onClick={() => setChatOpen((open) => !open)}
              className="lobby-chat-button"
            >
              💬
            </button>
            {chatOpen && (
              <div className="lobby-chat-menu" role="menu">
                {QUICK_CHAT_PHRASES.map((phrase) => (
                  <button
                    key={phrase.id}
                    type="button"
                    role="menuitem"
                    className="lobby-chat-item"
                    onClick={() => {
                      setChatOpen(false);
                      onQuickChat(phrase.id);
                    }}
                  >
                    {phrase.text}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="relative flex flex-1 items-end justify-center overflow-hidden">
        <div aria-hidden="true" className="lobby-vignette" />
        {bubble && <SpeechBubble key={bubble.key} text={bubble.text} />}
        <div className="relative z-[1] pb-1">
          <LobbyFigure
            avatarId={player.avatarId}
            color={color}
            height={190}
            runeColor={runeColorFor(player, isFfa)}
          />
        </div>
      </div>

      <div className="relative z-10 flex items-end justify-between gap-2 px-2 pb-2">
        <StatusPlate player={player} />
        <LevelMedal level={player.level} />
      </div>

      {isAdmin && !isMe && (
        <div className="relative z-10 flex items-center gap-2 px-2 pb-2">
          {is2v2 && player.team && (
            <select
              aria-label={`Time de ${player.nickname}`}
              value={player.team}
              onChange={(e) => onMove(e.target.value as TeamColor)}
              className="font-label min-w-0 flex-1 border-2 border-[#1b0d06] bg-[#3b2314] px-1 py-1 text-[13px] text-amber-50"
            >
              {TEAMS.map((team) => (
                <option key={team} value={team}>
                  {TEAM_NAME[team]}
                </option>
              ))}
            </select>
          )}
          <PixelButton tone="ruby" small onClick={onKick}>
            Expulsar
          </PixelButton>
        </div>
      )}
    </div>
  );
}
