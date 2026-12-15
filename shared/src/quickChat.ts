// ---------------------------------------------------------------------------
// Falas rápidas da sala de espera. Só frases pré-definidas: o cliente envia um id, nunca texto livre.
// ---------------------------------------------------------------------------

export const QUICK_CHAT_PHRASES = [
  { id: "start", text: "Bora começar!" },
  { id: "ready", text: "Tô pronto!" },
  { id: "switch", text: "Troca de time!" },
  { id: "luck", text: "Boa sorte!" },
  { id: "duel", text: "Vem pro x1!" },
  { id: "wait", text: "Só mais um seg!" },
] as const;

export type QuickChatId = (typeof QUICK_CHAT_PHRASES)[number]["id"];

/** Texto da frase pelo id, ou null se o id não estiver no catálogo (inclui qualquer valor fora do tipo). */
export function quickChatText(id: unknown): string | null {
  const found = QUICK_CHAT_PHRASES.find((p) => p.id === id);
  return found ? found.text : null;
}

/** Tempo que o balão fica visível na sala. */
export const QUICK_CHAT_BUBBLE_MS = 4000;
