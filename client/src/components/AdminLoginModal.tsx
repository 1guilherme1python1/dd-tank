import { useState, type FormEvent } from "react";
import { Button } from "./ui";

interface Props {
  /** Retorna o erro (ou null se a senha foi aceita). */
  onSubmit(password: string): Promise<string | null>;
  onClose(): void;
}

export default function AdminLoginModal({ onSubmit, onClose }: Props) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const err = await onSubmit(password);
    setBusy(false);
    if (err) {
      setError(err);
      setPassword("");
    } else {
      onClose();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <form onSubmit={handleSubmit} className="w-full max-w-sm rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
        <h2 className="text-lg font-semibold">Modo Admin</h2>
        <p className="mt-1 text-sm text-slate-400">Digite a senha de administrador.</p>
        <input
          type="password"
          autoFocus
          autoComplete="off"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-4 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 outline-none focus:border-amber-500"
        />
        {error && <p className="mt-2 text-sm text-rose-300">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={busy || password.length === 0}>
            {busy ? "Verificando..." : "Entrar"}
          </Button>
        </div>
      </form>
    </div>
  );
}
