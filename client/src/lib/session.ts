import { avatarOrDefault, type AuthUser } from "@ddtank/shared";

/**
 * Conta guardada em sessionStorage (por aba). Assim é possível abrir 2 a 4 abas no mesmo navegador,
 * cada uma com uma conta, e cada uma reentra na sala no F5.
 */
const ACCOUNT_KEY = "ddtank.account";
const ROOM_KEY = "ddtank.roomId";

export interface StoredAccount {
  token: string;
  user: AuthUser;
}

export function loadAccount(): StoredAccount | null {
  try {
    const raw = window.sessionStorage.getItem(ACCOUNT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAccount>;
    const user = parsed.user;
    if (
      typeof parsed.token === "string" &&
      user &&
      typeof user.id === "string" &&
      typeof user.username === "string" &&
      typeof user.displayName === "string"
    ) {
      // Contas guardadas antes do avatar ganham o padrão (sem precisar relogar).
      return { token: parsed.token, user: { ...user, avatarId: avatarOrDefault(user.avatarId) } };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveAccount(account: StoredAccount): void {
  window.sessionStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
}

/** Sai da conta nesta aba: apaga também a marca de "estava na sala". */
export function clearAccount(): void {
  window.sessionStorage.removeItem(ACCOUNT_KEY);
  window.sessionStorage.removeItem(ROOM_KEY);
}

/** Sala em que esta aba está: ao reconectar (F5) ela volta para a mesma sala. */
export function setRoomId(roomId: string | null): void {
  if (roomId) window.sessionStorage.setItem(ROOM_KEY, roomId);
  else window.sessionStorage.removeItem(ROOM_KEY);
}

export function loadRoomId(): string | null {
  return window.sessionStorage.getItem(ROOM_KEY);
}
