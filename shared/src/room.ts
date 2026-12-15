import type { AvatarId } from "./avatars.js";

/** Fase da sala. FINISHED fica reservado para a Task 3 (fim de partida). */
export type RoomPhase = "LOBBY" | "PLAYING" | "FINISHED";

/** "2v2": times vermelho/azul. "ffa": todos contra todos (sem times). */
export type GameMode = "2v2" | "ffa";

export type TeamColor = "RED" | "BLUE";

export type MapId = "meadow" | "canyon" | "islands" | "fortress" | "skyruins" | "volcano";

export type TurnTimeSeconds = 15 | 20 | 30;

export interface MapInfo {
  id: MapId;
  name: string;
  description: string;
}

export const AVAILABLE_MAPS: readonly MapInfo[] = [
  { id: "meadow", name: "Campo Verde", description: "Terreno plano com colinas suaves." },
  { id: "canyon", name: "Cânion", description: "Vales profundos e paredes altas." },
  { id: "islands", name: "Ilhas", description: "Ilhas separadas por água e vento forte." },
  { id: "fortress", name: "Fortaleza", description: "Plataformas laterais e uma torre central no meio." },
  { id: "skyruins", name: "Ruínas Celestes", description: "Ilhas de pedra com um monólito flutuante no centro." },
  { id: "volcano", name: "Caldeira Vulcânica", description: "Bordas altas, vale de basalto e dois pilares no meio." },
];

export const GAME_MODES: readonly GameMode[] = ["2v2", "ffa"];

export const TURN_TIME_OPTIONS: readonly TurnTimeSeconds[] = [15, 20, 30];

export interface MatchConfig {
  mode: GameMode;
  mapId: MapId;
  turnTimeSeconds: TurnTimeSeconds;
  windEnabled: boolean;
  friendlyFire: boolean;
}

export const DEFAULT_MATCH_CONFIG: MatchConfig = {
  mode: "2v2",
  mapId: "meadow",
  turnTimeSeconds: 20,
  windEnabled: true,
  friendlyFire: false,
};

/** Jogador como visto por todos. Nunca contém sessionToken ou qualquer segredo. */
export interface Player {
  id: string;
  nickname: string;
  /** Sprite do jogador (vem da conta). */
  avatarId: AvatarId;
  team: TeamColor | null;
  /** Dono da sala: quem criou a sala, ou o próximo jogador conectado quando o dono sai. */
  isAdmin: boolean;
  isReady: boolean;
  connected: boolean;
  /** Nível da conta (1 para quem não tem conta). */
  level: number;
}

/** Estado público da sala, enviado via `room:state`. */
export interface RoomState {
  /** Id estável da sala (usado no canal Socket.IO e no sessionStorage). */
  roomId: string;
  /** Número exibido na sala (#1, #2, ...). Reaproveitado quando a sala some. */
  roomNumber: number;
  /** Nome escolhido pelo criador (até 24 caracteres). */
  roomName: string;
  phase: RoomPhase;
  config: MatchConfig;
  players: Player[];
  maxPlayers: number;
}

/** Resumo de uma sala para a lista do Hub (`hub:rooms`). */
export interface RoomSummary {
  id: string;
  number: number;
  name: string;
  phase: RoomPhase;
  mapId: MapId;
  mode: GameMode;
  playerCount: number;
  maxPlayers: number;
  /** Apelido do dono atual; vazio se a sala não tem jogadores. */
  hostName: string;
}
