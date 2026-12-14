import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@ddtank/shared";

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** Socket único da aba. Sem URL: conecta na mesma origem (proxy do Vite em dev, o próprio servidor em prod). */
export const socket: AppSocket = io();
