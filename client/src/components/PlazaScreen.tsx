import { useEffect, useState } from "react";
import { computeLevelProgress, type HealthResponse } from "@ddtank/shared";
import { ApiError, authApi } from "../lib/authApi";
import type { StoredAccount } from "../lib/session";
import AuthModal from "./AuthModal";
import { LevelBadge, XpBar } from "./LevelProgress";
import { GameButton, Plaque } from "./gameTheme";
import PixelPortrait from "./PixelPortrait";
import ProfileRankingModal from "./ProfileRankingModal";
import SoundControl from "./SoundControl";

interface Props {
  connected: boolean;
  restoring: boolean;
  notice: string | null;
  health: HealthResponse | null;
  account: StoredAccount | null;
  onDismissNotice(): void;
  onAuthenticated(account: StoredAccount): void;
  onLogout(): void;
  /** Abre o Salão de Jogos (lista de salas). */
  onOpenHub(): void;
}

/** Prédios decorativos da arte (posição em % da imagem). Ainda não são clicáveis. */
const DECOR = [
  { name: "Capela", left: 15, top: 40 },
  { name: "Ferreiro", left: 33, top: 17 },
  { name: "Loja", left: 46, top: 82 },
  { name: "Escola", left: 82, top: 50 },
];

interface Scoreline {
  wins: number;
  losses: number;
}

/** Praça principal em tela cheia: login/cadastro, identidade e entrada no Salão de Jogos. */
export default function PlazaScreen({
  connected,
  restoring,
  notice,
  health,
  account,
  onDismissNotice,
  onAuthenticated,
  onLogout,
  onOpenHub,
}: Props) {
  const [error, setError] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [record, setRecord] = useState<Scoreline | null>(null);
  // Muda ao fechar o modal de perfil: recarrega o placar da barra superior.
  const [refreshKey, setRefreshKey] = useState(0);

  const token = account?.token ?? null;
  const levelProgress = computeLevelProgress(account?.user.xp ?? 0);

  // Placar resumido: carregado ao entrar na Praça (inclusive ao voltar de uma partida) e após o perfil.
  useEffect(() => {
    if (!token) return;
    let alive = true;
    authApi
      .me(token)
      .then((me) => {
        if (alive) setRecord({ wins: me.stats.wins, losses: me.stats.losses });
      })
      .catch((err: unknown) => {
        // Sessão expirada no meio do caminho: volta para o login.
        if (alive && err instanceof ApiError && err.status === 401) onLogout();
      });
    return () => {
      alive = false;
    };
  }, [token, refreshKey, onLogout]);

  function enterHall() {
    if (!connected) {
      setError("Sem conexão com o servidor.");
      return;
    }
    setError(null);
    onOpenHub();
  }

  async function logout() {
    if (token) await authApi.logout(token).catch(() => undefined);
    onLogout();
  }

  const banner = error ?? (notice && !restoring ? notice : null);

  return (
    <div className="plaza-stage">
      {/* Mundo 16:9 que cobre a tela: arte e overlays compartilham o mesmo sistema de coordenadas. */}
      <div className="plaza-world">
        <img
          src="/assets/plaza-bg.jpg"
          alt="Praça da cidade"
          className="absolute inset-0 h-full w-full select-none object-cover"
          draggable={false}
        />

        {DECOR.map((b) => (
          <div
            key={b.name}
            className="group absolute -translate-x-1/2 -translate-y-1/2 cursor-not-allowed"
            style={{ left: `${b.left}%`, top: `${b.top}%` }}
            aria-disabled="true"
          >
            <Plaque className="text-sm opacity-85">{b.name}</Plaque>
            <span className="pointer-events-none absolute -bottom-7 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-[#24140b] px-2 py-0.5 text-xs text-amber-200 group-hover:block">
              Em breve
            </span>
          </div>
        ))}

        {/* Coliseu central: Salão de Jogos (só com conta entrada) */}
        {account && (
          <button
            type="button"
            onClick={enterHall}
            disabled={restoring}
            className="group absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 transition duration-200 hover:scale-105 hover:drop-shadow-[0_0_18px_rgba(251,191,36,0.9)] disabled:opacity-80"
            style={{ left: "50%", top: "47%", width: "30%" }}
          >
            <Plaque className="text-2xl md:text-3xl">Salão de Jogos</Plaque>
            <span className="rounded-full bg-[#24140b]/85 px-3 py-1 text-sm font-bold text-amber-200 ring-1 ring-[#c8963e]">
              {health ? `${health.connectedClients} online` : "— online"}
            </span>
          </button>
        )}
      </div>

      {/* Barra superior (fixa na janela): identidade, placar e ações da conta */}
      {account && (
        <div className="absolute left-4 top-4 flex flex-wrap items-center gap-2">
          <PixelPortrait avatarId={account.user.avatarId} color="#fbbf24" size={52} />
          <Plaque className="text-base">{account.user.displayName}</Plaque>
          <div className="flex flex-col items-start gap-1">
            <LevelBadge level={levelProgress.level} />
            <div className="w-[140px]" title={`${levelProgress.currentLevelXp} / ${levelProgress.nextLevelXp} XP`}>
              <XpBar currentXp={levelProgress.currentLevelXp} nextXp={levelProgress.nextLevelXp} />
            </div>
          </div>
          <span className="rounded-full bg-[#24140b]/85 px-3 py-1 text-sm font-bold text-amber-200 ring-1 ring-[#c8963e]">
            {record ? `${record.wins} V / ${record.losses} D` : "— V / — D"}
          </span>
          <GameButton
            tone="royal"
            small
            onClick={() => setProfileOpen(true)}
          >
            Perfil &amp; Ranking
          </GameButton>
          <GameButton tone="royal" small onClick={() => void logout()}>
            Sair da Conta
          </GameButton>
        </div>
      )}
      <span
        className={`absolute right-4 top-4 rounded-full px-3 py-1 text-xs font-bold ${
          connected ? "bg-emerald-600/90 text-white" : "bg-rose-600/90 text-white"
        }`}
      >
        {connected ? "Conectado" : "Desconectado"}
      </span>
      <div className="absolute right-4 top-14">
        <SoundControl />
      </div>

      {!account && (
        <AuthModal
          onAuthenticated={(session) => {
            setError(null);
            onAuthenticated(session);
          }}
        />
      )}

      {profileOpen && account && (
        <ProfileRankingModal
          account={account}
          onClose={() => {
            setProfileOpen(false);
            setRefreshKey((k) => k + 1);
          }}
          onAvatarChanged={(user) => onAuthenticated({ token: account.token, user })}
        />
      )}

      {banner && (
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-3">
          <Plaque className="text-sm text-rose-100">{banner}</Plaque>
          {notice && !error && (
            <button type="button" onClick={onDismissNotice} aria-label="Fechar aviso" className="text-amber-200">
              ✕
            </button>
          )}
        </div>
      )}
    </div>
  );
}
