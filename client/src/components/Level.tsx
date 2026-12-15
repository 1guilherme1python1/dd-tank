import { useId, type CSSProperties } from "react";
import { levelProgress, MAX_LEVEL, XP_REWARDS } from "@ddtank/shared";
import { LEVEL_COLORS, levelColor } from "../lib/levelColors";

export function LevelBadge({ level, size = 32 }: { level: number; size?: number }) {
  const { light, mid, dark, name } = levelColor(level);
  const max = level === MAX_LEVEL;
  const clip = useId();
  const rim = max ? "#fff3a3" : light;
  const shield = "M30 3L49 11L47 31L39 40L30 45L21 40L13 31L11 11Z";
  const glow = {
    "--aura": mid,
    "--shine": light,
    "--intensity": max ? 1 : 0.52 + level * 0.006,
    "--cycle": (max ? 2.4 : 4.6 - level * 0.028) + "s",
    "--offset": -(level % 7) * 0.45 + "s",
  } as CSSProperties;
  const title = `Nível ${level} · ${name}`;
  return (
    <span
      className={`level-gem inline-flex shrink-0 items-center align-middle ${max ? "level-gold" : ""}`}
      style={glow}
      title={title}
    >
      <svg
        width={size * 1.25}
        height={size}
        viewBox="0 0 60 48"
        role="img"
        aria-label={title}
        className="level-shield"
        strokeLinejoin="round"
      >
        <defs>
          <clipPath id={clip}>
            <path d={shield} />
          </clipPath>
        </defs>
        {[0, 1].map((i) => (
          <g key={i} transform={i ? "translate(60 0) scale(-1 1)" : ""}>
            <path d="M18 17L2 12L5 22L10 23L7 24L12 31L21 34Z" fill={rim} stroke="#442310" strokeWidth="2" />
            <path d="M6 16L16 20L19 28L9 25L15 25L8 21Z" fill={mid} />
          </g>
        ))}
        <path d={shield} fill={rim} stroke={mid} strokeWidth="1.7" />
        <path d="M30 7L45 14L43 30L36 38L30 41L24 38L17 30L15 14Z" fill={dark} stroke="#4a2619" strokeWidth="1.4" />
        <path d="M30 8L44 14L43 22L30 19L17 22L16 14Z" fill={mid} />
        <path d="M16 14L30 8L44 14L30 12Z" fill={light} />
        <path d="M19 30L30 36L41 30L30 40Z" fill={mid} />
        {max && <path d="M18 1L25 6L30 0L35 6L42 1L39 11H21Z" fill="#ffd742" stroke="#5b2405" strokeWidth="1.6" />}
        <g clipPath={`url(#${clip})`}>
          <g className="level-glint">
            <path d="M5 0H10L-12 48H-17Z" fill="white" opacity=".78" />
            <path d="M12 0H22L0 48H-10Z" fill={light} opacity=".46" />
          </g>
        </g>
        <text
          x="30"
          y="31"
          textAnchor="middle"
          fontFamily="Arial,sans-serif"
          fontSize="20"
          fontWeight="1000"
          stroke="#180f22"
          strokeWidth="3.6"
          paintOrder="stroke"
          fill="white"
        >
          {level}
        </text>
        {[
          [46, 10, 1],
          [14, 33, 0.75],
          [7, 13, 0.65],
          [43, 37, 0.7],
        ]
          .slice(0, max ? 4 : level >= 30 ? 2 : 1)
          .map(([x, y, k], i) => (
            <g key={i} transform={`translate(${x} ${y}) scale(${k})`}>
              <path
                className="level-spark"
                style={{ animationDelay: -(i * 0.76 + level * 0.07) + "s" }}
                d="M0 -10L1.9 -2L8 0L1.9 2L0 10L-1.9 2L-8 0L-1.9 -2Z"
                fill="white"
                stroke={light}
                strokeWidth="0.75"
              />
            </g>
          ))}
      </svg>
    </span>
  );
}

export function ExperienceBar({ xp = 0, gained }: { xp?: number; gained?: number }) {
  const { level, required, current, total, percent } = levelProgress(xp);
  const { mid, light } = levelColor(level);
  const up = gained !== undefined && levelProgress(total - gained).level < level;
  const max = level === MAX_LEVEL;
  return (
    <div
      className="flex min-w-[180px] items-center gap-1.5 rounded-lg border border-[#98612b] bg-[#241308] px-2 py-1 text-left text-xs font-bold text-amber-50 shadow-inner"
      title={`${total.toLocaleString("pt-BR")} XP acumulados`}
    >
      <span className={up ? "level-up" : ""}>
        <LevelBadge size={36} level={level} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span style={{ color: light }}>
            {up ? "Subiu para o nível " + level : max ? "Nível máximo" : "Nv. " + level}
          </span>
          {gained !== undefined && gained > 0 && <span className="text-amber-300">+{gained} XP</span>}
          <span className="text-[11px] tabular-nums">
            {max ? total.toLocaleString("pt-BR") + " XP" : current + " / " + required + " XP"}
          </span>
        </div>
        <div
          className="mt-1 h-2 overflow-hidden rounded-full bg-[#0e0906] ring-1 ring-[#74502b]"
          role="progressbar"
          aria-label="Experiência do nível"
          aria-valuenow={Math.floor(percent)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full motion-safe:transition-[width] motion-safe:duration-700"
            style={{ width: percent + "%", background: `linear-gradient(${light},${mid} 54%,${mid} 65%,${light})` }}
          />
        </div>
      </div>
    </div>
  );
}

export function LevelGuide() {
  const r = XP_REWARDS;
  return (
    <details className="rounded-lg border border-amber-800/40 bg-amber-50/70 p-2 text-xs font-bold">
      <summary className="cursor-pointer text-[#774319]">Cores dos níveis e como ganhar XP</summary>
      <div className="my-2 flex flex-wrap justify-center gap-1">
        {LEVEL_COLORS.map(({ start, name }, i) => (
          <div key={start} className="flex w-[69px] flex-col items-center rounded-lg bg-[#29180f] py-1 text-amber-50">
            <LevelBadge level={start} size={36} />
            <span style={{ color: levelColor(start).light }}>{name}</span>
            {start === MAX_LEVEL ? "60" : start + "–" + (LEVEL_COLORS[i + 1].start - 1)}
          </div>
        ))}
      </div>
      <p>
        Vitória +{r.win} XP · Empate +{r.draw} XP · Derrota +{r.loss} XP
      </p>
      <p>
        Cada abate +{r.kill} XP · MVP +{r.mvp} XP
      </p>
    </details>
  );
}
