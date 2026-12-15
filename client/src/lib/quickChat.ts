import { useCallback, useEffect, useRef, useState } from "react";
import { QUICK_CHAT_BUBBLE_MS, SOCKET_EVENTS, type AckResponse, type QuickChatBubblePayload, type QuickChatId } from "@ddtank/shared";
import { socket } from "./socket";
import { playQuickChatPop } from "./soundEngine";

export interface QuickChatBubble {
  text: string;
  /** Muda a cada balão novo, mesmo do mesmo jogador: a animação reinicia. */
  key: number;
}

/**
 * Balões de fala da sala, por jogador. Cada balão some sozinho depois de QUICK_CHAT_BUBBLE_MS.
 * `send` envia só o id da frase; o servidor valida e devolve o erro, se houver.
 */
export function useQuickChat() {
  const [bubbles, setBubbles] = useState<Record<string, QuickChatBubble>>({});
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const onBubble = ({ playerId, text }: QuickChatBubblePayload) => {
      const key = Date.now() + Math.random();
      setBubbles((prev) => ({ ...prev, [playerId]: { text, key } }));
      playQuickChatPop();
      const timer = setTimeout(() => {
        timers.current.delete(timer);
        setBubbles((prev) => {
          if (prev[playerId]?.key !== key) return prev;
          const next = { ...prev };
          delete next[playerId];
          return next;
        });
      }, QUICK_CHAT_BUBBLE_MS);
      timers.current.add(timer);
    };
    socket.on(SOCKET_EVENTS.LOBBY_QUICK_CHAT_BUBBLE, onBubble);
    const pending = timers.current;
    return () => {
      socket.off(SOCKET_EVENTS.LOBBY_QUICK_CHAT_BUBBLE, onBubble);
      for (const timer of pending) clearTimeout(timer);
      pending.clear();
    };
  }, []);

  const send = useCallback(
    (phraseId: QuickChatId): Promise<string | null> =>
      new Promise((resolve) => {
        socket.emit(SOCKET_EVENTS.LOBBY_QUICK_CHAT, { phraseId }, (res: AckResponse) =>
          resolve(res.ok ? null : (res.error ?? "Não foi possível enviar a frase.")),
        );
      }),
    [],
  );

  return { bubbles, send };
}
