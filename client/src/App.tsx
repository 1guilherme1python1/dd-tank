import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Card, StatusBadge } from "./components/ui";
import PlazaScreen from "./components/PlazaScreen";
import LobbyScreen from "./components/LobbyScreen";
import GameArena from "./components/GameArena";
import AdminLoginModal from "./components/AdminLoginModal";
import BackpackModal from "./components/BackpackModal";
import SoundControl from "./components/SoundControl";
import { installSoundHooks } from "./lib/soundEngine";
import { ApiError, authApi } from "./lib/authApi";
import { clearAccount, loadAccount, saveAccount, type StoredAccount } from "./lib/session";
import { useMatchState } from "./lib/useMatchState";
import { useRoom } from "./lib/useRoom";
import { useServerHealth } from "./lib/useServerHealth";

export default function App() {
  // Conta desta aba (sessionStorage). Só vale depois de o servidor confirmar o token.
  const [account, setAccount] = useState<StoredAccount | null>(() => loadAccount());
  const room = useRoom(account?.token ?? null);
  const match = useMatchState();
  const { health, error: healthError } = useServerHealth();
  const [adminOpen, setAdminOpen] = useState(false);
  const [backpackOpen, setBackpackOpen] = useState(false);

  // Sons globais: desbloqueio no primeiro gesto, hover e clique em botões, silêncio em aba oculta.
  useEffect(() => installSoundHooks(), []);

  // Ao abrir a página: confere o token guardado no servidor. Sessão expirada ou revogada volta ao login.
  useEffect(() => {
    const stored = loadAccount();
    if (!stored) return;
    let alive = true;
    authApi
      .me(stored.token)
      .then((me) => {
        if (alive) saveAccount({ token: stored.token, user: me.user });
      })
      .catch((err: unknown) => {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 401) {
          clearAccount();
          setAccount(null);
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  const onAuthenticated = useCallback((next: StoredAccount) => {
    saveAccount(next);
    setAccount(next);
  }, []);

  const onLogout = useCallback(() => {
    clearAccount();
    setAccount(null);
  }, []);

  const { me, room: state } = room;
  // Praça: tela cheia, sem cabeçalho nem rodapé (ela já mostra conexão e jogadores online).
  // A checagem direta estreita me e state para o restante do componente.
  if (!me || !state) {
    return (
      <main className="fixed inset-0 bg-[#140a05]">
        <PlazaScreen
          connected={room.connected}
          restoring={room.restoring}
          notice={room.notice}
          health={health}
          account={account}
          onDismissNotice={room.dismissNotice}
          onAuthenticated={onAuthenticated}
          onLogout={onLogout}
          onJoin={room.join}
        />
      </main>
    );
  }

  // Arena: palco 16:9 em tela cheia, sem cabeçalho (o próprio HUD traz som e saída).
  if (state.phase !== "LOBBY" && match.snapshot) {
    return (
      <main className="arena-backdrop fixed inset-0 flex items-center justify-center">
        <GameArena
          token={account?.token}
          room={state}
          me={me}
          snapshot={match.snapshot}
          actions={match.actions}
          effects={match.effects}
          onReturnToLobby={() => void room.returnToLobby()}
          onRematch={() => void room.rematch()}
          onLeave={() => void room.leave()}
        />
      </main>
    );
  }

  const inLobby = state?.phase === "LOBBY";
  let content: ReactNode;
  if (state.phase === "LOBBY") {
    content = (
      <LobbyScreen
        room={state}
        me={me}
        connected={room.connected}
        flash={room.flash}
        onLeave={room.leave}
        onOpenAdmin={() => setAdminOpen(true)}
        onOpenBackpack={() => setBackpackOpen(true)}
        onToggleReady={() => room.setReady(!me.isReady)}
        onSelectTeam={(team) => room.selectTeam(team)}
        onMovePlayer={(id, team) => room.movePlayerTeam(id, team)}
        onKick={(id) => room.kickPlayer(id)}
        onUpdateConfig={(patch) => room.updateConfig(patch)}
        onStartMatch={() => room.startMatch()}
      />
    );
  } else {
    content = (
      <Card title="Partida">
        <p className="text-sm text-slate-400">Carregando a arena...</p>
      </Card>
    );
  }

  return (
    <main
      className={
        inLobby
          ? "lobby-screen min-h-screen px-4 py-4 text-amber-50"
          : "min-h-screen bg-[radial-gradient(ellipse_at_top,#3b2314_0%,#1a0e06_60%,#0c0603_100%)] px-4 py-6 text-amber-50"
      }
    >
      <div className={`mx-auto flex max-w-[min(94vw,1720px)] flex-col ${inLobby ? "gap-4" : "gap-5"}`}>
        {inLobby ? (
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="pixel-font pixel-text-shadow text-[22px] leading-none text-amber-300">DDTank</h1>
              <p className="font-label mt-2 text-[14px] text-amber-100/85">ARTILHARIA 2D EM TURNOS</p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <SoundControl />
              <span className="font-label flex items-center gap-2 text-[14px] text-amber-100">
                <span className={`pixel-led ${room.connected ? "pixel-led--on" : ""}`} aria-hidden="true" />
                {room.connected ? "CONECTADO" : "DESCONECTADO"}
              </span>
            </div>
          </header>
        ) : (
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-4xl font-bold tracking-tight text-amber-300 drop-shadow-[0_3px_0_#5b2f0c]">
                DDTank
              </h1>
              <p className="mt-1 text-sm text-amber-100/70">Artilharia 2D em turnos</p>
            </div>
            <div className="flex flex-col items-end gap-2 text-xs text-amber-100/70">
              <SoundControl />
              <StatusBadge ok={room.connected} labelOk="Conectado" labelFail="Desconectado" />
              <span>
                socket.id: <code className="font-mono text-amber-100">{room.socketId ?? "—"}</code>
              </span>
            </div>
          </header>
        )}

        {content}

        <footer className="text-xs text-amber-100/50">
          {healthError && !health
            ? `API indisponível: ${healthError}`
            : `API: ${health?.status ?? "—"} · maxPlayers ${health?.maxPlayers ?? "—"} · conectados ${health?.connectedClients ?? "—"}`}
          {inLobby && <span> · socket.id: {room.socketId ?? "—"}</span>}
        </footer>
      </div>

      {adminOpen && !me.isAdmin && (
        <AdminLoginModal
          onSubmit={room.adminAuth}
          onClose={() => setAdminOpen(false)}
        />
      )}

      {backpackOpen && account && (
        <BackpackModal
          account={account}
          onClose={() => setBackpackOpen(false)}
          onAvatarChanged={(user) => onAuthenticated({ token: account.token, user })}
        />
      )}
    </main>
  );
}
