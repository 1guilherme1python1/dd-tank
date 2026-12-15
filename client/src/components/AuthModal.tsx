import { useState, type FormEvent } from "react";
import {
  DEFAULT_AVATAR_ID,
  NICKNAME_MAX_LENGTH,
  NICKNAME_MIN_LENGTH,
  PASSWORD_MIN_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  type AvatarId,
} from "@ddtank/shared";
import { authApi, ApiError } from "../lib/authApi";
import type { StoredAccount } from "../lib/session";
import AvatarPicker from "./AvatarPicker";
import { GameButton, GoldFrame, Plaque } from "./gameTheme";

type Mode = "login" | "register";

interface Props {
  /** Conta autenticada: quem chama guarda o token e fecha o modal. */
  onAuthenticated(account: StoredAccount): void;
}

const FIELD =
  "rounded-lg border-2 border-[#8a5a2b] bg-[#fffaf0] px-3 py-2 font-semibold text-[#3b2314] outline-none focus:border-amber-500";

export const PASSWORDS_MISMATCH = "As senhas não coincidem.";

/** Pergaminho de entrada na Praça: abas "Entrar" e "Criar Conta". */
export default function AuthModal({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [avatarId, setAvatarId] = useState<AvatarId>(DEFAULT_AVATAR_ID);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const user = username.trim();
  const game = displayName.trim();
  // Confirmação só aparece no cadastro; o erro de divergência é mostrado já ao digitar.
  const mismatch = mode === "register" && confirmPassword.length > 0 && confirmPassword !== password;

  /** Validação rápida no cliente; o servidor confere de novo e é a palavra final. */
  function validate(): string | null {
    if (user.length < USERNAME_MIN_LENGTH || user.length > USERNAME_MAX_LENGTH) {
      return `O usuário deve ter entre ${USERNAME_MIN_LENGTH} e ${USERNAME_MAX_LENGTH} caracteres.`;
    }
    if (password.length < PASSWORD_MIN_LENGTH) {
      return `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`;
    }
    if (mode === "register") {
      if (game.length < NICKNAME_MIN_LENGTH || game.length > NICKNAME_MAX_LENGTH) {
        return `O apelido no jogo deve ter entre ${NICKNAME_MIN_LENGTH} e ${NICKNAME_MAX_LENGTH} caracteres.`;
      }
      if (confirmPassword !== password) return PASSWORDS_MISMATCH;
    }
    return null;
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const session =
        mode === "login"
          ? await authApi.login({ username: user, password })
          : await authApi.register({
              username: user,
              displayName: game,
              password,
              confirmPassword,
              avatarId,
            });
      onAuthenticated({ token: session.token, user: session.user });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Não foi possível entrar agora.");
      setPassword("");
      setConfirmPassword("");
    } finally {
      setBusy(false);
    }
  }

  const tab = (value: Mode, label: string) => (
    <button
      type="button"
      onClick={() => {
        setMode(value);
        setError(null);
      }}
      aria-pressed={mode === value}
      className={`flex-1 rounded-t-lg border-2 border-b-0 px-3 py-2 text-sm font-black uppercase tracking-wider ${
        mode === value ? "border-[#8a5a2b] bg-[#fffaf0] text-[#3b2314]" : "border-transparent text-[#8a5a2b]/70"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true">
      <GoldFrame className="w-full max-w-md">
        <form onSubmit={submit} className="parchment flex max-h-[90vh] flex-col gap-4 overflow-y-auto p-6">
          <Plaque className="self-start">📜 Entrada no Reino</Plaque>

          <div className="flex gap-1" role="tablist">
            {tab("login", "Entrar")}
            {tab("register", "Criar Conta")}
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#8a5a2b]">Usuário</span>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoFocus
              maxLength={USERNAME_MAX_LENGTH + 4}
              className={FIELD}
            />
          </label>

          {mode === "register" && (
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold uppercase tracking-wider text-[#8a5a2b]">Apelido no jogo</span>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                autoComplete="nickname"
                maxLength={NICKNAME_MAX_LENGTH + 4}
                className={FIELD}
              />
            </label>
          )}

          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#8a5a2b]">Senha</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              className={FIELD}
            />
          </label>

          {mode === "register" && (
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold uppercase tracking-wider text-[#8a5a2b]">Confirmar senha</span>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                aria-invalid={mismatch}
                aria-describedby={mismatch ? "confirm-error" : undefined}
                className={`${FIELD} ${mismatch ? "border-rose-600" : ""}`}
              />
              {mismatch && (
                <span id="confirm-error" className="text-xs font-bold text-rose-700">
                  {PASSWORDS_MISMATCH}
                </span>
              )}
            </label>
          )}

          {mode === "register" && (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#8a5a2b]">Seu personagem</span>
              <AvatarPicker value={avatarId} onChange={setAvatarId} disabled={busy} />
            </div>
          )}

          {error && <p className="text-sm font-bold text-rose-700">{error}</p>}

          <GameButton type="submit" tone="gold" disabled={busy || mismatch}>
            {busy ? "Aguarde..." : mode === "login" ? "Entrar" : "Criar conta"}
          </GameButton>
        </form>
      </GoldFrame>
    </div>
  );
}
