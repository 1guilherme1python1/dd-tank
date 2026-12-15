import { useEffect, useState } from "react";
import { computeLevelProgress, type MatchProgressEntry } from "@ddtank/shared";
import { playLevelUp } from "../lib/soundEngine";

/** Selo dourado "NV. X" em pixel art. */
export function LevelBadge({ level, compact = false }: { level: number; compact?: boolean }) {
  return (
    <span
      className={`pixel-label inline-flex shrink-0 items-center border-2 border-[#1b0d06] text-[#2b1606] ${
        compact ? "px-1 text-[11px] leading-tight" : "px-2 py-0.5 text-[13px]"
      }`}
      style={{
        background: "linear-gradient(180deg, #fde68a 0%, #f59e0b 55%, #b45309 100%)",
        boxShadow: "2px 2px 0 #1b0d06",
      }}
    >
      NV. {level}
    </span>
  );
}

/** Barra de XP pixel art: quanto já foi conquistado do nível atual. */
export function XpBar({ currentXp, nextXp, className = "" }: { currentXp: number; nextXp: number; className?: string }) {
  const ratio = nextXp > 0 ? Math.min(1, Math.max(0, currentXp / nextXp)) : 0;
  return (
    <div
      className={`pixel-bar-track h-[10px] w-full ${className}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={nextXp}
      aria-valuenow={currentXp}
    >
      <div
        className="pixel-bar-fill"
        style={{ width: `${ratio * 100}%`, background: "linear-gradient(180deg, #bae6fd 0%, #38bdf8 50%, #0369a1 100%)" }}
      />
    </div>
  );
}

const ANIMATION_MS = 1400;

/**
 * Progresso de XP da partida: a barra anima do XP antes ao XP novo e, se o nível subiu, mostra o selo
 * LEVEL UP e toca o som de conquista uma vez.
 */
export function LevelProgressPanel({ entry }: { entry: MatchProgressEntry }) {
  const { previousXp, newXp, previousLevel, newLevel, xpEarned } = entry;
  const [shownXp, setShownXp] = useState(previousXp);

  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ANIMATION_MS);
      // Desaceleração suave: começa rápido e termina devagar.
      setShownXp(Math.round(previousXp + (newXp - previousXp) * (1 - (1 - t) ** 3)));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [previousXp, newXp]);

  const levelUp = newLevel > previousLevel;
  useEffect(() => {
    if (levelUp) playLevelUp();
  }, [levelUp]);

  const progress = computeLevelProgress(shownXp);

  return (
    <section className="flex flex-col gap-2 rounded-lg border-2 border-[#8a5a2b] bg-[#fffaf0] p-3 text-[#3b2314]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p className="pixel-label text-[13px] uppercase tracking-wider text-[#8a5a2b]">Progressão</p>
          <LevelBadge level={progress.level} />
        </div>
        <p className="pixel-font text-[11px] text-emerald-800">+{xpEarned} XP</p>
      </div>
      <XpBar currentXp={progress.currentLevelXp} nextXp={progress.nextLevelXp} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#5b3a1f]">
        <span>
          {progress.currentLevelXp} / {progress.nextLevelXp} XP para o próximo nível
        </span>
        <span>XP total: {progress.totalXp}</span>
      </div>
      {levelUp && (
        <p className="pixel-font animate-pulse self-center border-2 border-[#1b0d06] bg-[#fde047] px-3 py-1 text-[12px] text-[#2b1606] shadow-[3px_3px_0_#1b0d06]">
          LEVEL UP! NV. {previousLevel} → NV. {newLevel}
        </p>
      )}
    </section>
  );
}
