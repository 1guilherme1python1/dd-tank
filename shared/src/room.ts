import type { AvatarId } from "./avatars.js";
import type { EquippedLoadout } from "./backpack.js";

/** Fase da sala. FINISHED fica reservado para a Task 3 (fim de partida). */
export type RoomPhase = "LOBBY" | "PLAYING" | "FINISHED";

/** "2v2": times vermelho/azul. "ffa": todos contra todos (sem times). */
export type GameMode = "2v2" | "ffa";

export type TeamColor = "RED" | "BLUE";

export type MapId = "meadow" | "canyon" | "islands";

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
  monster?: import("./pve.js").MonsterId;
  experience?: number;
  xpReward?: { matchId: string; gained: number };
  id: string;
  nickname: string;
  /** Sprite do jogador (vem da conta). */
  avatarId: AvatarId;
  /** Equipamentos vestidos na mochila (vazio = personagem só de cueca). */
  equipped?: EquippedLoadout;
  team: TeamColor | null;
  isAdmin: boolean;
  isReady: boolean;
  connected: boolean;
}

/** Estado público da sala, enviado via `room:state`. */
export interface RoomState {
  phase: RoomPhase;
  config: MatchConfig;
  players: Player[];
  maxPlayers: number;
}
