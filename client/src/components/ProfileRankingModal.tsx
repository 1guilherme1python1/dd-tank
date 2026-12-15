import { useEffect, useState, type ReactNode } from "react";
import {
  AVAILABLE_MAPS,
  computeLevelProgress,
  type AuthUser,
  type AvatarId,
  type MatchHistoryEntry,
  type MeResponse,
  type PlayerProfileStats,
} from "@ddtank/shared";
import { authApi, ApiError } from "../lib/authApi";
import type { StoredAccount } from "../lib/session";
import AvatarPicker from "./AvatarPicker";
import PixelPortrait from "./PixelPortrait";
import { LevelBadge, XpBar } from "./LevelProgress";
import { GameButton, GoldFrame, Plaque } from "./gameTheme";

type Tab = "profile" | "ranking" | "history";

interface Props {
  account: StoredAccount;
  onClose(): void;
  /** Avatar trocado com sucesso: quem chama atualiza a conta guardada na sessão. */
  onAvatarChanged(user: AuthUser): void;
}

const MAP_NAME = Object.fromEntries(AVAILABLE_MAPS.map((m) => [m.id, m.name]));
const MODE_NAME = { "2v2": "2 contra 2", ffa: "Todos contra Todos" } as const;

/** Mensagem de erro para a aba, sem quebrar o modal. */
const errorText = (err: unknown) => (err instanceof ApiError ? err.message : "Não foi possível carregar agora.");

/** Modal "Hall da Fama & Histórico": perfil, ranking e partidas recentes. */
export default function ProfileRankingModal({ account, onClose, onAvatarChanged }: Props) {
  const [tab, setTab] = useState<Tab>("profile");

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <GoldFrame className="w-full max-w-3xl">
        <div className="wood-panel flex max-h-[85vh] flex-col gap-4 overflow-hidden p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Plaque className="text-lg">🏆 Hall da Fama &amp; Histórico</Plaque>
            <GameButton tone="royal" small onClick={onClose}>
              Fechar
            </GameButton>
          </div>

          <div className="flex gap-2" role="tablist">
            <TabButton active={tab === "profile"} onClick={() => setTab("profile")}>
              Meu Perfil
            </TabButton>
            <TabButton active={tab === "ranking"} onClick={() => setTab("ranking")}>
              Ranking
            </TabButton>
            <TabButton active={tab === "history"} onClick={() => setTab("history")}>
              Histórico
            </TabButton>
          </div>

          <div className="parchment min-h-[320px] overflow-y-auto p-5 text-[#3b2314]">
            {tab === "profile" && (
              <ProfileTab token={account.token} avatarId={account.user.avatarId} onAvatarChanged={onAvatarChanged} />
            )}
            {tab === "ranking" && <RankingTab selfId={account.user.id} />}
            {tab === "history" && <HistoryTab token={account.token} selfId={account.user.id} />}
          </div>
        </div>
      </GoldFrame>
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`rounded-lg border-2 px-4 py-2 text-sm font-black uppercase tracking-wider ${
        active ? "border-amber-300 bg-amber-400 text-[#2b1606]" : "border-[#8a5a2b] bg-[#24140b]/70 text-amber-200"
      }`}
    >
      {children}
    </button>
  );
}

/** Carrega um recurso da API; mostra o estado de carregamento e o erro. */
function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setData(null);
    setError(null);
    load()
      .then((value) => alive && setData(value))
      .catch((err: unknown) => alive && setError(errorText(err)));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error };
}

function ProfileTab({
  token,
  avatarId,
  onAvatarChanged,
}: {
  token: string;
  avatarId: AvatarId;
  onAvatarChanged(user: AuthUser): void;
}) {
  const { data, error } = useLoad<MeResponse>(() => authApi.me(token), [token]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function changeAvatar(next: AvatarId) {
    if (next === avatarId || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await authApi.updateAvatar(token, { avatarId: next });
      onAvatarChanged(res.user);
    } catch (err) {
      setSaveError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  if (error) return <p className="font-bold text-rose-700">{error}</p>;
  if (!data) return <p className="font-semibold text-[#5b3a1f]">Carregando perfil...</p>;

  const s = data.stats;
  const levelProgress = computeLevelProgress(s.xp);
  const cards: [string, string | number][] = [
    ["Vitórias", s.wins],
    ["Derrotas", s.losses],
    ["Empates", s.draws],
    ["Taxa de vitória", `${s.winRate.toFixed(1)}%`],
    ["Abates", s.totalKills],
    ["Dano total", s.totalDamage],
    ["MVPs", s.mvpCount],
    ["Precisão", `${s.accuracy.toFixed(1)}%`],
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-4">
        <PixelPortrait avatarId={avatarId} color="#fbbf24" size={96} />
        <div className="flex min-w-[220px] flex-1 flex-col gap-2">
          <p className="text-lg font-black">
            {data.user.displayName} <span className="text-sm font-semibold text-[#8a5a2b]">@{data.user.username}</span>
          </p>
          <p className="font-label text-[13px] text-[#8a5a2b]">Trocar personagem:</p>
          <div className="max-w-[260px]">
            <AvatarPicker value={avatarId} onChange={changeAvatar} disabled={saving} />
          </div>
          {saveError && <p className="text-sm font-bold text-rose-700">{saveError}</p>}
        </div>
      </div>
      <div className="flex flex-col gap-2 rounded-lg border-2 border-[#8a5a2b] bg-[#fffaf0] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <p className="pixel-label text-[13px] uppercase tracking-wider text-[#8a5a2b]">Nível</p>
            <LevelBadge level={levelProgress.level} />
          </div>
          <p className="text-xs font-bold text-[#5b3a1f]">XP total: {s.xp}</p>
        </div>
        <XpBar currentXp={levelProgress.currentLevelXp} nextXp={levelProgress.nextLevelXp} />
        <p className="text-xs font-semibold text-[#5b3a1f]">
          {levelProgress.currentLevelXp} / {levelProgress.nextLevelXp} XP para o nível {levelProgress.level + 1}
        </p>
      </div>
      {s.matchesPlayed === 0 && (
        <p className="text-sm font-semibold text-[#5b3a1f]">Nenhuma partida ainda. Entre no Salão e comece a jogar!</p>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-lg border-2 border-[#8a5a2b] bg-[#fffaf0] p-3 text-center">
            <p className="text-xs font-bold uppercase tracking-wider text-[#8a5a2b]">{label}</p>
            <p className="text-2xl font-black">{value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function RankingTab({ selfId }: { selfId: string }) {
  const { data, error } = useLoad(() => authApi.leaderboard(), [selfId]);
  if (error) return <p className="font-bold text-rose-700">{error}</p>;
  if (!data) return <p className="font-semibold text-[#5b3a1f]">Carregando ranking...</p>;
  if (data.players.length === 0) {
    return <p className="font-semibold text-[#5b3a1f]">Ninguém jogou ainda. Seja o primeiro no topo!</p>;
  }

  const medal = ["🥇", "🥈", "🥉"];
  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr className="border-b-2 border-[#8a5a2b] text-left text-xs uppercase tracking-wider text-[#8a5a2b]">
          <th className="py-2">#</th>
          <th>Jogador</th>
          <th className="text-right">Nível</th>
          <th className="text-right">Vitórias</th>
          <th className="text-right">Abates</th>
          <th className="text-right">Dano</th>
          <th className="text-right">Taxa</th>
        </tr>
      </thead>
      <tbody>
        {data.players.map((p: PlayerProfileStats, i) => {
          const isMe = p.userId === selfId;
          return (
            <tr
              key={p.userId}
              className={`border-b border-[#c8963e]/40 ${i < 3 ? "font-black" : "font-semibold"} ${
                isMe ? "bg-amber-200/70" : ""
              }`}
            >
              <td className="py-2">{i < 3 ? medal[i] : i + 1}</td>
              <td>
                {p.displayName} <span className="text-xs text-[#8a5a2b]">@{p.username}</span>
              </td>
              <td className="text-right">NV. {p.level}</td>
              <td className="text-right">{p.wins}</td>
              <td className="text-right">{p.totalKills}</td>
              <td className="text-right">{p.totalDamage}</td>
              <td className="text-right">{p.winRate.toFixed(1)}%</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function HistoryTab({ token, selfId }: { token: string; selfId: string }) {
  const [onlyMine, setOnlyMine] = useState(true);
  const { data, error } = useLoad(() => authApi.history(onlyMine ? token : undefined), [token, onlyMine]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <GameButton tone={onlyMine ? "gold" : "royal"} small onClick={() => setOnlyMine(true)}>
          Minhas partidas
        </GameButton>
        <GameButton tone={onlyMine ? "royal" : "gold"} small onClick={() => setOnlyMine(false)}>
          Todas as partidas
        </GameButton>
      </div>
      {error && <p className="font-bold text-rose-700">{error}</p>}
      {!error && !data && <p className="font-semibold text-[#5b3a1f]">Carregando histórico...</p>}
      {data && data.matches.length === 0 && (
        <p className="font-semibold text-[#5b3a1f]">Nenhuma partida registrada.</p>
      )}
      {data?.matches.map((m) => <MatchRow key={m.id} match={m} selfId={selfId} />)}
    </div>
  );
}

function MatchRow({ match, selfId }: { match: MatchHistoryEntry; selfId: string }) {
  const mine = match.participants.find((p) => p.userId === selfId);
  return (
    <article className="rounded-lg border-2 border-[#8a5a2b] bg-[#fffaf0] p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-black">
          🏁 {MAP_NAME[match.mapId] ?? match.mapId} · {MODE_NAME[match.mode]} · {match.turnsCount} turnos
        </p>
        <p className="text-xs font-semibold text-[#8a5a2b]">{new Date(match.finishedAt).toLocaleString("pt-BR")}</p>
      </div>
      <p className="text-sm font-bold">
        Vencedor: <span className="text-emerald-800">{match.winnerLabel}</span>
        {match.mvpName && <span className="ml-3">· MVP: {match.mvpName}</span>}
        {mine && (
          <span className={`ml-3 ${mine.outcome === "WIN" ? "text-emerald-800" : mine.outcome === "LOSS" ? "text-rose-700" : ""}`}>
            · Você: {mine.outcome === "WIN" ? "vitória" : mine.outcome === "LOSS" ? "derrota" : "empate"}
          </span>
        )}
      </p>
      <ul className="mt-2 grid gap-1 text-xs font-semibold text-[#5b3a1f] md:grid-cols-2">
        {match.participants.map((p) => (
          <li key={p.userId}>
            {p.nickname}
            {p.isMvp ? " ⭐" : ""}: {p.damageDealt} de dano, {p.kills} abates ·{" "}
            <span className="text-emerald-800">+{p.xpEarned} XP</span>
          </li>
        ))}
      </ul>
    </article>
  );
}
