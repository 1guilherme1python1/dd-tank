import { useEffect, useState } from "react";
import { SOCKET_EVENTS, type HubSubscribeAckResponse, type RoomSummary } from "@ddtank/shared";
import { socket } from "./socket";

/**
 * Lista de salas do Hub. Enquanto `open` for true, o socket assina a lista e recebe cada mudança;
 * ao fechar, cancela a assinatura. Ao reconectar, assina de novo.
 */
export function useHub(open: boolean) {
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;

    const subscribe = () => {
      socket.emit(SOCKET_EVENTS.HUB_SUBSCRIBE, (res: HubSubscribeAckResponse) => {
        if (!active) return;
        if (res.ok) {
          setRooms(res.rooms ?? []);
          setError(null);
        } else {
          setError(res.error ?? "Não foi possível carregar o Salão.");
        }
      });
    };
    const onRooms = (list: RoomSummary[]) => {
      if (active) setRooms(list);
    };

    socket.on("connect", subscribe);
    socket.on(SOCKET_EVENTS.HUB_ROOMS, onRooms);
    if (socket.connected) subscribe();

    return () => {
      active = false;
      socket.off("connect", subscribe);
      socket.off(SOCKET_EVENTS.HUB_ROOMS, onRooms);
      if (socket.connected) socket.emit(SOCKET_EVENTS.HUB_UNSUBSCRIBE, () => undefined);
    };
  }, [open]);

  return { rooms, error };
}
