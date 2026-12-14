import { useState, type FormEvent } from "react";
import { GameButton, GoldFrame, Plaque } from "./gameTheme";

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4" role="dialog" aria-modal="true">
      <GoldFrame className="w-full max-w-sm">
        <form onSubmit={handleSubmit} className="parchment flex flex-col gap-4 p-6">
          <Plaque className="self-start">👑 Modo Admin</Plaque>
          <p className="text-sm font-semibold text-[#5b3a1f]">Digite a senha do administrador.</p>
          <input
            type="password"
            autoFocus
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-lg border-2 border-[#8a5a2b] bg-[#fffaf0] px-3 py-2 font-semibold text-[#3b2314] outline-none focus:border-amber-500"
          />
          {error && <p className="text-sm font-bold text-rose-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <GameButton tone="royal" onClick={onClose}>
              Cancelar
            </GameButton>
            <GameButton type="submit" tone="gold" disabled={busy || password.length === 0}>
              {busy ? "Verificando..." : "Entrar"}
            </GameButton>
          </div>
        </form>
      </GoldFrame>
    </div>
  );
}
