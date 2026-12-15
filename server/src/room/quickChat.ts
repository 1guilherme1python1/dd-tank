import { quickChatText, type QuickChatBubblePayload } from "@ddtank/shared";
import type { Outcome, RoomManager } from "./RoomManager.js";

/**
 * Valida uma fala rápida: quem envia precisa estar na sala e o id precisa existir no catálogo.
 * Qualquer outro valor (texto livre, objeto, id inventado) é recusado. Pura: não emite nada.
 */
export function buildQuickChatBubble(
  room: RoomManager,
  socketId: string,
  phraseId: unknown,
): Outcome<QuickChatBubblePayload> {
  const who = room.memberOf(socketId);
  if (!who.ok) return { ok: false, error: who.error };
  const text = quickChatText(phraseId);
  if (text === null) return { ok: false, error: "Frase inválida." };
  return { ok: true, playerId: who.playerId, text };
}
