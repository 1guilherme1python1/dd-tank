import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Card, StatusBadge } from "./components/ui";
import PlazaScreen from "./components/PlazaScreen";
import LobbyScreen from "./components/LobbyScreen";
import GameArena from "./components/GameArena";
import RoomHubScreen from "./components/RoomHubScreen";
import SoundControl from "./components/SoundControl";
import { installSoundHooks } from "./lib/soundEngine";
import { ApiError, authApi } from "./lib/authApi";
import { clearAccount, loadAccount, saveAccount, type StoredAccount } from "./lib/session";
import { useMatchState } from "./lib/useMatchState";
import { useQuickChat } from "./lib/quickChat";
import { useHub } from "./lib/useHub";
import { useRoom } from "./lib/useRoom";
import { useServerHealth } from "./lib/useServerHealth";

export default function App() {
  // Conta desta aba (sessionStorage). Só vale depois de o servidor confirmar o token.
  const [account, setAccount] = useState<StoredAccount | null>(() => loadAccount());
  const room = useRoom(account?.token ?? null);
  const match = useMatchState();
  const quickChat = useQuickChat();
  const { health, error: healthError } = useServerHealth();
  // Tela fora da sala: a Praça ou o Salão de Jogos (Hub) com a lista de salas.
  const [view, setView] = useState<"plaza" | "hub">("plaza");
  const hub = useHub(view === "hub");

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

  /** Sai da sala e volta ao Salão de Jogos (Hub). */
  const leaveToHub = useCallback(async () => {
    await room.leave();
    setView("hub");
  }, [room.leave]);

  // Ao sair da sala (volta para a Praça), recarrega a conta: o nível e o XP podem ter mudado na partida.
  const wasInRoomRef = useRef(false);
  useEffect(() => {
    if (me) {
      wasInRoomRef.current = true;
      return;
    }
    if (!wasInRoomRef.current) return;
    wasInRoomRef.current = false;
    const stored = loadAccount();
    if (!stored) return;
    let alive = true;
    authApi
      .me(stored.token)
      .then((res) => {
        if (!alive) return;
        saveAccount({ token: stored.token, user: res.user });
        setAccount({ token: stored.token, user: res.user });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [me]);
  // Praça: tela cheia, sem cabeçalho nem rodapé (ela já mostra conexão e jogadores online).
  // A checagem direta estreita me e state para o restante do componente.
  if (!me || !state) {
    if (view === "hub") {
      return (
        <main className="lobby-screen min-h-screen px-4 py-4 text-amber-50">
          <div className="mx-auto flex max-w-[min(94vw,1720px)] flex-col gap-4">
            <RoomHubScreen
              rooms={hub.rooms}
              error={hub.error ?? room.notice}
              connected={room.connected}
              onCreate={room.createRoom}
              onJoin={room.join}
              onBack={() => setView("plaza")}
            />
          </div>
        </main>
      );
    }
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
          onOpenHub={() => setView("hub")}
        />
      </main>
    );
  }

  // Arena: palco 16:9 em tela cheia, sem cabeçalho (o próprio HUD traz som e saída).
  if (state.phase !== "LOBBY" && match.snapshot) {
    return (
      <main className="arena-backdrop fixed inset-0 flex items-center justify-center">
        <GameArena
          room={state}
          me={me}
          snapshot={match.snapshot}
          actions={match.actions}
          effects={match.effects}
          onReturnToLobby={() => void room.returnToLobby()}
          onRematch={() => void room.rematch()}
          onLeave={() => void leaveToHub()}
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
        onLeave={() => void leaveToHub()}
        onToggleReady={() => room.setReady(!me.isReady)}
        onSelectTeam={(team) => room.selectTeam(team)}
        onMovePlayer={(id, team) => room.movePlayerTeam(id, team)}
        onKick={(id) => room.kickPlayer(id)}
        onUpdateConfig={(patch) => room.updateConfig(patch)}
        onStartMatch={() => room.startMatch()}
        bubbles={quickChat.bubbles}
        onQuickChat={(phraseId) => void quickChat.send(phraseId)}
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
    </main>
  );
}
