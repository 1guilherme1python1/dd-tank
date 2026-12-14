import { useState, type ReactNode } from "react";
import { Card, StatusBadge } from "./components/ui";
import JoinScreen from "./components/JoinScreen";
import LobbyScreen from "./components/LobbyScreen";
import GameArena from "./components/GameArena";
import AdminLoginModal from "./components/AdminLoginModal";
import { useMatchState } from "./lib/useMatchState";
import { useRoom } from "./lib/useRoom";
import { useServerHealth } from "./lib/useServerHealth";

export default function App() {
  const room = useRoom();
  const match = useMatchState();
  const { health, error: healthError } = useServerHealth();
  const [adminOpen, setAdminOpen] = useState(false);

  const { me, room: state } = room;

  let content: ReactNode;
  if (!me || !state) {
    content = (
      <JoinScreen
        connected={room.connected}
        restoring={room.restoring}
        notice={room.notice}
        onDismissNotice={room.dismissNotice}
        onJoin={room.join}
      />
    );
  } else if (state.phase === "LOBBY") {
    content = (
      <LobbyScreen
        room={state}
        me={me}
        connected={room.connected}
        flash={room.flash}
        onLeave={room.leave}
        onOpenAdmin={() => setAdminOpen(true)}
        onToggleReady={() => room.setReady(!me.isReady)}
        onSelectTeam={(team) => room.selectTeam(team)}
        onMovePlayer={(id, team) => room.movePlayerTeam(id, team)}
        onKick={(id) => room.kickPlayer(id)}
        onUpdateConfig={(patch) => room.updateConfig(patch)}
        onStartMatch={() => room.startMatch()}
      />
    );
  } else if (match.snapshot) {
    content = (
      <GameArena
        room={state}
        me={me}
        snapshot={match.snapshot}
        actions={match.actions}
        effects={match.effects}
        onReturnToLobby={() => void room.returnToLobby()}
        onLeave={() => void room.leave()}
      />
    );
  } else {
    content = (
      <Card title="Partida">
        <p className="text-sm text-slate-400">Carregando a arena...</p>
      </Card>
    );
  }

  // A arena precisa de mais largura que o lobby.
  const wide = state?.phase === "PLAYING" && match.snapshot !== null;

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-slate-100">
      <div className={`mx-auto flex flex-col gap-6 ${wide ? "max-w-6xl" : "max-w-3xl"}`}>
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-4xl font-bold tracking-tight">DDTank</h1>
            <p className="mt-1 text-sm text-slate-400">Artilharia 2D em turnos · título provisório</p>
          </div>
          <div className="flex flex-col items-end gap-2 text-xs text-slate-400">
            <StatusBadge ok={room.connected} labelOk="Conectado" labelFail="Desconectado" />
            <span>
              socket.id: <code className="font-mono text-slate-300">{room.socketId ?? "—"}</code>
            </span>
          </div>
        </header>

        {content}

        <footer className="text-xs text-slate-500">
          {healthError && !health
            ? `API indisponível: ${healthError}`
            : `API: ${health?.status ?? "—"} · maxPlayers ${health?.maxPlayers ?? "—"} · conectados ${health?.connectedClients ?? "—"}`}
        </footer>
      </div>

      {adminOpen && me && !me.isAdmin && (
        <AdminLoginModal
          onSubmit={room.adminAuth}
          onClose={() => setAdminOpen(false)}
        />
      )}
    </main>
  );
}
