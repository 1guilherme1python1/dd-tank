/**
 * Sessão guardada em sessionStorage (por aba). Assim é possível abrir 4 abas
 * no mesmo navegador, cada uma com um jogador, e cada uma reconecta no F5.
 */
const KEY = "ddtank.session";

export interface StoredSession {
  playerId: string;
  sessionToken: string;
  nickname: string;
}

export function loadSession(): StoredSession | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed.playerId === "string" &&
      typeof parsed.sessionToken === "string" &&
      typeof parsed.nickname === "string"
    ) {
      return { playerId: parsed.playerId, sessionToken: parsed.sessionToken, nickname: parsed.nickname };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSession(session: StoredSession): void {
  window.sessionStorage.setItem(KEY, JSON.stringify(session));
}

export function clearSession(): void {
  window.sessionStorage.removeItem(KEY);
}
