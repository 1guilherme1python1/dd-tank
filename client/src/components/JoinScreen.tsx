import { useState, type FormEvent } from "react";
import { NICKNAME_MAX_LENGTH, NICKNAME_MIN_LENGTH } from "@ddtank/shared";
import { Button, Card } from "./ui";

interface Props {
  connected: boolean;
  restoring: boolean;
  notice: string | null;
  onDismissNotice(): void;
  onJoin(nickname: string): Promise<string | null>;
}

export default function JoinScreen({ connected, restoring, notice, onDismissNotice, onJoin }: Props) {
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const trimmedLength = nickname.trim().length;
  const invalidLength = trimmedLength < NICKNAME_MIN_LENGTH || trimmedLength > NICKNAME_MAX_LENGTH;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!connected) {
      setError("Sem conexão com o servidor.");
      return;
    }
    if (invalidLength) {
      setError(`O apelido deve ter entre ${NICKNAME_MIN_LENGTH} e ${NICKNAME_MAX_LENGTH} caracteres.`);
      return;
    }
    setBusy(true);
    setError(null);
    const err = await onJoin(nickname);
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4">
      {notice && (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-lg bg-amber-500/15 px-4 py-3 text-sm text-amber-200">
          <span>{notice}</span>
          <button type="button" onClick={onDismissNotice} className="text-amber-300 hover:text-amber-100" aria-label="Fechar aviso">
            ✕
          </button>
        </div>
      )}

      <Card title="Entrar na sala">
        {restoring ? (
          <p className="text-sm text-slate-400">Restaurando sessão anterior...</p>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <label className="flex flex-col gap-2">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500">Apelido</span>
              <input
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                maxLength={NICKNAME_MAX_LENGTH + 4}
                placeholder={`Entre ${NICKNAME_MIN_LENGTH} e ${NICKNAME_MAX_LENGTH} caracteres`}
                autoFocus
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 outline-none focus:border-amber-500"
              />
            </label>
            {error && <p className="text-sm text-rose-300">{error}</p>}
            <Button type="submit" disabled={!connected || busy || invalidLength}>
              {busy ? "Entrando..." : "Entrar na Sala"}
            </Button>
            {!connected && <p className="text-xs text-slate-500">Aguardando conexão com o servidor...</p>}
          </form>
        )}
      </Card>
    </div>
  );
}
