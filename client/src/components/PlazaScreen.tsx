import ShopModal from "./ShopModal";
import TrainingArena from "./TrainingArena";
import { ExperienceBar } from "./Level";
import { lazy, Suspense, useEffect, useState } from "react";
import type { EquippedLoadout, HealthResponse } from "@ddtank/shared";
import { ApiError, authApi } from "../lib/authApi";
import type { StoredAccount } from "../lib/session";
import AuthModal from "./AuthModal";
import BackpackModal from "./BackpackModal";
import { GameButton, Plaque } from "./gameTheme";
import PixelPortrait from "./PixelPortrait";
import ProfileRankingModal from "./ProfileRankingModal";
import SoundControl from "./SoundControl";

const Expedition = lazy(() => import("./Expedition"));
const Forge = lazy(()=>import("./Forge"));
const Spa = lazy(() => import("./Spa"));

interface Props {
  connected: boolean;
  restoring: boolean;
  notice: string | null;
  health: HealthResponse | null;
  account: StoredAccount | null;
  onDismissNotice(): void;
  onAuthenticated(account: StoredAccount): void;
  onLogout(): void;
  /** Entra no Salão com a conta desta aba. Retorna a mensagem de erro, ou null. */
  onJoin(): Promise<string | null>;
}

/** Prédios decorativos da arte (posição em % da imagem). Ainda não são clicáveis. */
const DECOR = [
  { name: "Capela", left: 15, top: 40 },
  { name: "Escola", left: 82, top: 50 },
];

interface Scoreline {
  experience: number;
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
  onJoin,
}: Props) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forge,setForge]=useState(false);
  const [spa, setSpa] = useState(false);
  const [pve, setPve] = useState(false);
  const [training, setTraining] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [backpackOpen, setBackpackOpen] = useState(false);
  const [gear,setGear] = useState<EquippedLoadout>();
  const [record, setRecord] = useState<Scoreline | null>(null);
  // Muda ao fechar o modal de perfil: recarrega o placar da barra superior.
  const [refreshKey, setRefreshKey] = useState(0);

  const token = account?.token ?? null;

  // Placar resumido: carregado ao entrar na Praça (inclusive ao voltar de uma partida) e após o perfil.
  useEffect(() => {
    if (!token) return;
    let alive = true;
    authApi.backpack(token).then(data=>{if(alive)setGear(data.equipped)}).catch(()=>{if(alive)setGear(undefined)});
    authApi
      .me(token)
      .then((me) => {
        if (alive) setRecord(me.stats);
      })
      .catch((err: unknown) => {
        // Sessão expirada no meio do caminho: volta para o login.
        if (alive && err instanceof ApiError && err.status === 401) onLogout();
      });
    return () => {
      alive = false;
    };
  }, [token, refreshKey, onLogout]);

  async function enterHall() {
    if (!connected) {
      setError("Sem conexão com o servidor.");
      return;
    }
    setBusy(true);
    setError(null);
    const err = await onJoin();
    setBusy(false);
    if (err) setError(err);
  }

  async function logout() {
    if (token) await authApi.logout(token).catch(() => undefined);
    onLogout();
  }

  if (pve && account) {
    return <Suspense fallback={<div className="plaza-stage grid place-items-center text-amber-100">Preparando a expedição…</div>}>
      <Expedition token={account.token} onExit={() => {setPve(false); setRefreshKey(k=>k+1)}} />
    </Suspense>;
  }

  if (spa && account) {
    return <Suspense fallback={<div className="plaza-stage grid place-items-center text-amber-100">Preparando as águas termais…</div>}>
      <Spa avatarId={account.user.avatarId} equipped={gear} onExit={() => setSpa(false)} />
    </Suspense>;
  }

  if (training && account) {
    return <TrainingArena user={account.user} equipped={gear ?? {}} xp={record?.experience ?? 0} onExit={()=>setTraining(false)} />;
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
            onClick={() => void enterHall()}
            disabled={busy || restoring}
            className="group absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 transition duration-200 hover:scale-105 hover:drop-shadow-[0_0_18px_rgba(251,191,36,0.9)] disabled:opacity-80"
            style={{ left: "50%", top: "47%", width: "30%" }}
          >
            <Plaque className="text-2xl md:text-3xl">{busy ? "Entrando..." : "Salão de Jogos"}</Plaque>
            <span className="rounded-full bg-[#24140b]/85 px-3 py-1 text-sm font-bold text-amber-200 ring-1 ring-[#c8963e]">
              {health ? `${health.connectedClients} online` : "— online"}
            </span>
          </button>
        )}
      </div>

      {account && (
        <div className="absolute left-1/2 top-[61%] flex -translate-x-1/2 flex-col items-center gap-1">
          <GameButton disabled={busy || restoring} onClick={() => setTraining(true)} tone="green" className="text-xl">
            <span aria-hidden="true" className="mr-2 inline-block h-5 w-5 rounded-full border-2 border-white align-middle bg-[radial-gradient(circle,#facc15_20%,#dc2626_22%_43%,white_45%_63%,#dc2626_65%)]" />
            Treinamento
          </GameButton>
          <span className="whitespace-nowrap rounded-full bg-[#24140b]/90 px-3 py-1 text-xs font-bold text-amber-100">Solo · Sem XP ou baús</span>
        </div>
      )}

      {account && (
        <div className="absolute left-[calc(50%-max(4vw,7.11vh))] top-[min(91%,calc(50%+max(32vh,18vw)))] -translate-x-1/2 -translate-y-1/2">
          <GameButton onClick={() => setShopOpen(true)} className="flex items-center gap-2">
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" stroke="#602e0a" strokeWidth="1.5" strokeLinejoin="round">
              <path fill="#fff1bc" d="M3 9h18v12H3z" />
              <path fill="#974417" d="M9 21v-7h6v7" />
              <path fill="#ed5d2d" d="M4 3h16l3 6q-2 5-6 1-2 4-5 0-3 4-5 0-4 4-6-1z" />
              <path fill="#fff1bc" d="M9 3h6l2 7q-2 4-5 0-3 4-5 0z" />
            </svg>
            Loja
          </GameButton>
        </div>
      )}

      {account && (
        <GameButton tone="royal" className="absolute left-[max(16%,calc(50%-max(30vw,53.33vh)))] top-[71%] -translate-x-1/2" onClick={() => setSpa(true)}>
          <span aria-hidden="true" className="mr-1">♨</span> Spa
        </GameButton>
      )}

      {account && (
        <GameButton tone="ruby" disabled={restoring||busy} className="absolute right-[max(16%,calc(50%-max(30vw,53.33vh)))] top-[68%] translate-x-1/2 flex items-center gap-2 max-sm:top-[77%]" onClick={()=>setPve(true)}>
          <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="#692814" stroke="#ffd164" strokeWidth="2"/><path d="M25 6L19 19 7 26 13 13Z" fill="#ffdf75"/><path d="M25 6L16 16 13 13Z" fill="white"/><circle cx="16" cy="16" r="2" fill="#cd3e26"/></svg>
          PvE Solo
        </GameButton>
      )}

      {/* Barra superior (fixa na janela): identidade, placar e ações da conta */}
      {account && (
        <div className="absolute left-4 top-4 flex flex-wrap items-center gap-2">
          <PixelPortrait avatarId={account.user.avatarId} equipped={gear} color="#fbbf24" size={52} />
          <Plaque className="text-base">{account.user.displayName}</Plaque>
          {record && <ExperienceBar xp={record.experience} />}
          <span className="rounded-full bg-[#24140b]/85 px-3 py-1 text-sm font-bold text-amber-200 ring-1 ring-[#c8963e]">
            {record ? `${record.wins} V / ${record.losses} D` : "— V / — D"}
          </span>
          <GameButton
            tone="gold"
            small
            onClick={() => setBackpackOpen(true)}
          >
            🎒 Mochila
          </GameButton>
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

      {account && <GameButton className="absolute left-[33%] top-[17%] -translate-x-1/2 -translate-y-1/2 max-sm:top-[23%]" onClick={()=>setForge(true)}>Ferreiro</GameButton>}
      {forge&&account&&<Suspense fallback={<div className="fixed inset-0 z-50 grid place-items-center bg-black/75 text-amber-100">Preparando a forja…</div>}><Forge token={account.token} onGear={setGear} onClose={()=>setForge(false)}/></Suspense>}
      {shopOpen && account && (
        <ShopModal token={account.token} avatarId={account.user.avatarId} equipped={gear} onClose={() => setShopOpen(false)} />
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

      {backpackOpen && account && (
        <BackpackModal
          account={account}
          onClose={() => setBackpackOpen(false)}
          onEquippedChanged={setGear}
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
