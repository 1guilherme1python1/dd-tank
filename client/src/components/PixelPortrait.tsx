import type { AvatarId, EquippedLoadout } from "@ddtank/shared";
import PirateFigure from "./PirateFigure";

interface Props {
  avatarId: AvatarId;
  equipped?: EquippedLoadout;
  color: string;
  size: number;
}
export default function PixelPortrait({ avatarId, equipped, color, size }: Props) {
  return (
    <div
      className="shrink-0 border-2 border-[#1b0d06] p-[3px]"
      style={{ width: size, height: size, background: "linear-gradient(#f6d27a,#7a4a10)" }}
    >
      <div style={{ background: color + "55" }}>
        <PirateFigure id={avatarId} equipped={equipped} height={size - 10} portrait />
      </div>
    </div>
  );
}
