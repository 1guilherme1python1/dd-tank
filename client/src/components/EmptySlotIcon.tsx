import { useId } from "react";
import type { EquipmentSlot } from "@ddtank/shared";

// Silhueta, relevos, sulcos e reflexos do metal, na mesma escala em todos os espaços.
const marks: Record<EquipmentSlot, readonly [string, string, string, string]> = {
  hat: [
    "M4 28Q9 24 13 14L21 10L26 13L33 9L39 15Q39 20 45 23L40 32Q26 29 15 38L6 35Z",
    "M4 28Q13 30 20 21L26 19L31 20Q40 22 45 17L41 30Q25 30 15 38L7 34Z",
    "M7 31Q16 32 22 25M32 24L41 23M24 19L29 20L32 26L26 30L21 26Z",
    "M12 21L16 15L21 13M26 21L28 25L25 27M35 26L39 25",
  ],
  glasses: [
    "M4 17Q11 13 20 16L24 19L28 16Q38 13 44 17L42 29Q37 37 29 32L25 26H23L19 32Q10 37 6 29Z",
    "M8 20Q14 17 20 20L17 28Q9 34 8 20ZM28 20Q35 17 40 20Q39 34 31 28Z",
    "M8 20Q14 17 20 20L17 28Q9 34 8 20ZM28 20Q35 17 40 20Q39 34 31 28ZM21 23H27",
    "M11 24L14 21M14 26L16 24M31 24L34 21M34 26L36 24",
  ],
  hair: [
    "M6 35L8 27L3 29L9 17L5 16Q13 8 23 10L20 5Q34 5 38 14L43 13L41 21L45 28L40 26L39 39L31 29L25 35L25 27L17 39L14 30L9 41Z",
    "M8 23Q13 11 27 13Q17 16 14 23L21 20L15 30L14 25Z",
    "M9 34Q12 26 19 21M18 32Q24 26 26 19M29 28L32 20L38 29",
    "M13 17Q19 11 26 12M30 12L34 14",
  ],
  clothing: [
    "M5 11L15 7L24 14L33 7L43 11L46 21L38 24L36 38L24 44L12 38L10 24L2 21Z",
    "M5 12L14 9L17 14L9 19L4 18ZM43 12L34 9L31 14L39 19L44 18ZM12 28L24 34L36 28L34 36L24 40L14 36Z",
    "M10 23L17 14L24 19L31 14L38 23M13 25L24 31L35 25M24 20L28 24L24 29L20 24Z",
    "M7 14L13 11M35 11L41 14M14 33L24 38L34 33M24 22V25",
  ],
  weapon: [
    "M12 18L10 13L19 9L22 14A15 15 0 1 1 12 18ZM33 4L36 10L43 12L36 14L33 20L31 14L25 12L31 10Z",
    "M9 27Q10 17 22 17Q13 21 13 30L19 36Q10 36 9 27Z",
    "M14 16L21 13M21 9Q23 4 28 8M15 27L21 26L24 21L26 26L32 27L28 31L29 36L24 33L19 36L20 31Z",
    "M10 26Q11 21 15 20M33 10V14M22 29L24 27",
  ],
  offhand: [
    "M24 4Q33 10 42 10L40 25Q37 37 24 44Q11 37 8 25L6 10Q16 10 24 4Z",
    "M24 10L36 15L34 26L24 37L14 26L12 15Z",
    "M24 10L36 15L34 26L24 37L14 26L12 15ZM24 15L29 22L24 31L19 22Z",
    "M10 13L19 10M38 14L36 22M24 18V26",
  ],
  ring: [
    "M13 9L19 5H29L35 9L39 17L34 22A14 14 0 1 1 14 22L9 17ZM24 26A7 7 0 1 0 24.1 26Z",
    "M11 16L17 9H31L37 16L24 26Z",
    "M11 16L17 9H31L37 16L24 26ZM12 16H36M19 16L24 9L29 16L24 25Z",
    "M15 15L19 11M14 29L16 34M32 33L33 29",
  ],
  wings: [
    "M24 38Q14 40 8 32L13 33Q5 30 3 21L9 24Q3 18 3 7Q13 17 21 18L24 23L27 18Q35 17 45 7Q45 18 39 24L45 21Q43 30 35 33L40 32Q34 40 24 38Z",
    "M5 12Q10 23 20 25L16 19ZM43 12Q38 23 28 25L32 19ZM24 24L30 30L24 40L18 30Z",
    "M7 17L18 26M9 27L17 31M41 17L30 26M39 27L31 31M24 24L30 30L24 40L18 30Z",
    "M9 17L15 21M39 17L33 21M24 28L22 31L24 35",
  ],
};

export default function EmptySlotIcon({ slot }: { slot: EquipmentSlot }) {
  const id = useId();
  const [shape, relief, grooves, glints] = marks[slot];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 48"
      width="38"
      height="38"
      className="-mt-1 drop-shadow-[0_2px_1px_#160905] transition-[filter] group-hover:brightness-125"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          {["#ffe4aa", "#c59965", "#926039", "#bf894b", "#865333"].map((color, i) => (
            <stop key={color} offset={i / 4} stopColor={color} />
          ))}
        </linearGradient>
      </defs>
      <path d={shape} fill={`url(#${id})`} stroke="#180d09" strokeWidth="2.8" fillRule="evenodd" />
      <path d={shape} fill="none" stroke="#ffcf84" strokeWidth=".9" opacity=".75" />
      <path d={relief} fill="#53301c" opacity=".78" />
      <path d={grooves} fill="none" stroke="#3b2011" strokeWidth="1.8" />
      <path d={glints} fill="none" stroke="#ffdda0" strokeWidth="1.8" />
    </svg>
  );
}
