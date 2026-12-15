import { useState, type FormEvent } from "react";
import { AVAILABLE_MAPS, type GameMode, type RoomSummary } from "@ddtank/shared";
import { PixelButton, Plaque } from "./gameTheme";

/** Limite do nome da sala (espelha ROOM_NAME_MAX do servidor). */
const ROOM_NAME_MAX_LENGTH = 24;

interface Props {
  rooms: RoomSummary[];
  error: string | null;
  connected: boolean;
  onCreate(name: string, mode: GameMode): Promise<string | null>;
  onJoin(roomId: string): Promise<string | null>;
  onBack(): void;
}

const MODE_LABEL: Record<GameMode, string> = { "2v2": "2 CONTRA 2", ffa: "TODOS CONTRA TODOS" };

/** Salão de Jogos (Hub): lista de salas abertas, criação e entrada. */
export default function RoomHubScreen({ rooms, error, connected, onCreate, onJoin, onBack }: Props) {
  const [creating, setCreating] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [busyRoomId, setBusyRoomId] = useState<string | null>(null);

  async function enter(roomId: string) {
    setBusyRoomId(roomId);
    setFlash(null);
    const err = await onJoin(roomId);
    setBusyRoomId(null);
    if (err) setFlash(err);
  }

  /** Entrar rápido: a primeira sala aguardando jogadores com vaga. */
  function quickJoin() {
    const target = rooms.find((r) => r.phase === "LOBBY" && r.playerCount < r.maxPlayers);
    if (!target) {
      setFlash("Nenhuma sala aguardando jogadores. Crie uma nova!");
      return;
    }
    void enter(target.id);
  }

  const message = flash ?? error;

  return (
    <div className="flex flex-col gap-4 pb-10">
      <section className="pixel-panel lobby-panel flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <img src="/assets/icon-battle.png" alt="" width={24} height={24} style={{ imageRendering: "pixelated" }} />
          <span className="pixel-font text-[10px] text-[#fde68a]" style={{ textShadow: "1px 1px 0 #1b0d06" }}>
            Salão de Jogos
          </span>
          <span className="pixel-font text-[10px] text-amber-300">{rooms.length} SALAS ABERTAS</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PixelButton tone="gold" small onClick={() => setCreating(true)} disabled={!connected}>
            + Criar Sala
          </PixelButton>
          <PixelButton tone="emerald" small onClick={quickJoin} disabled={!connected || busyRoomId !== null}>
            Entrar Rápido
          </PixelButton>
          <PixelButton tone="ruby" small onClick={onBack}>
            Voltar à Praça
          </PixelButton>
        </div>
      </section>

      {message && (
        <div role="alert" className="self-center">
          <Plaque className="text-sm text-rose-100">{message}</Plaque>
        </div>
      )}

      {rooms.length === 0 ? (
        <section className="pixel-panel lobby-panel flex flex-col items-center gap-4 px-6 py-12">
          <p className="font-label text-center text-[16px] text-amber-100/85">
            Nenhuma sala aberta no momento. Quem cria a sala vira o dono e escolhe o mapa.
          </p>
          <PixelButton tone="gold" onClick={() => setCreating(true)} disabled={!connected}>
            CRIAR PRIMEIRA SALA
          </PixelButton>
        </section>
      ) : (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rooms.map((room) => (
            <RoomCard
              key={room.id}
              room={room}
              disabled={!connected || busyRoomId !== null}
              busy={busyRoomId === room.id}
              onEnter={() => void enter(room.id)}
            />
          ))}
        </section>
      )}

      {creating && (
        <CreateRoomModal
          onClose={() => setCreating(false)}
          onCreate={async (name, mode) => {
            const err = await onCreate(name, mode);
            if (!err) setCreating(false);
            return err;
          }}
        />
      )}
    </div>
  );
}

function RoomCard({
  room,
  disabled,
  busy,
  onEnter,
}: {
  room: RoomSummary;
  disabled: boolean;
  busy: boolean;
  onEnter(): void;
}) {
  const map = AVAILABLE_MAPS.find((m) => m.id === room.mapId);
  const waiting = room.phase === "LOBBY";
  const full = room.playerCount >= room.maxPlayers;
  return (
    <article className="pixel-panel lobby-panel flex flex-col gap-3 p-4">
      <header className="flex items-start justify-between gap-2">
        <span className="pixel-font text-[11px] text-[#fde68a]">Sala #{room.number}</span>
        <span className={`pixel-tag ${waiting ? "" : "opacity-80"}`}>{waiting ? "AGUARDANDO" : "EM PARTIDA"}</span>
      </header>
      <h3 className="font-label truncate text-[18px] text-amber-100" title={room.name}>
        {room.name}
      </h3>
      <dl className="font-label grid grid-cols-2 gap-x-3 gap-y-1 text-[14px] text-amber-100/85">
        <dt className="text-amber-100/60">Dono</dt>
        <dd className="truncate">{room.hostName}</dd>
        <dt className="text-amber-100/60">Mapa</dt>
        <dd className="truncate">{map?.name ?? room.mapId}</dd>
        <dt className="text-amber-100/60">Modo</dt>
        <dd>{MODE_LABEL[room.mode]}</dd>
        <dt className="text-amber-100/60">Jogadores</dt>
        <dd>
          {room.playerCount} / {room.maxPlayers}
          {full && " · CHEIA"}
        </dd>
      </dl>
      <div className="mt-auto flex justify-end">
        <PixelButton tone="emerald" small onClick={onEnter} disabled={disabled || full || !waiting}>
          {busy ? "Entrando..." : "ENTRAR"}
        </PixelButton>
      </div>
    </article>
  );
}

function CreateRoomModal({
  onClose,
  onCreate,
}: {
  onClose(): void;
  onCreate(name: string, mode: GameMode): Promise<string | null>;
}) {
  const [name, setName] = useState("");
  const [mode, setMode] = useState<GameMode>("2v2");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const err = await onCreate(name.trim(), mode);
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" role="dialog" aria-modal="true">
      <form onSubmit={submit} className="pixel-panel lobby-panel flex w-full max-w-md flex-col gap-4 p-5">
        <Plaque className="self-start">+ Criar Sala</Plaque>

        <label className="font-label flex flex-col gap-1 text-[15px] text-amber-100">
          Nome da sala (opcional)
          <input
            value={name}
            maxLength={ROOM_NAME_MAX_LENGTH}
            onChange={(e) => setName(e.target.value)}
            placeholder="Sala #N"
            className="font-label rounded border-2 border-[#1b0d06] bg-[#24140b] px-3 py-2 text-[16px] text-amber-50"
          />
          <span className="text-right text-[12px] text-amber-100/60">
            {name.length}/{ROOM_NAME_MAX_LENGTH}
          </span>
        </label>

        <fieldset className="font-label flex flex-col gap-2 text-[15px] text-amber-100">
          <legend className="mb-1">Modo</legend>
          {(Object.keys(MODE_LABEL) as GameMode[]).map((option) => (
            <label key={option} className="flex items-center gap-2">
              <input type="radio" name="mode" checked={mode === option} onChange={() => setMode(option)} />
              {MODE_LABEL[option]}
            </label>
          ))}
        </fieldset>

        {error && (
          <p role="alert" className="font-label text-[14px] text-rose-200">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <PixelButton tone="ruby" small type="button" onClick={onClose}>
            Cancelar
          </PixelButton>
          <PixelButton tone="gold" small type="submit" disabled={busy}>
            {busy ? "Criando..." : "Criar"}
          </PixelButton>
        </div>
      </form>
    </div>
  );
}
