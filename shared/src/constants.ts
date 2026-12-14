/** Máximo de jogadores por partida (padrão; o servidor pode sobrescrever via MAX_PLAYERS). */
export const MAX_PLAYERS = 4;

/** Porta padrão do servidor HTTP + Socket.IO. */
export const DEFAULT_PORT = 3000;

/** Rota de healthcheck da API. */
export const HEALTH_PATH = "/api/health";

/** Limites do apelido (validados no servidor; o cliente usa os mesmos valores). */
export const NICKNAME_MIN_LENGTH = 2;
export const NICKNAME_MAX_LENGTH = 16;

/** Tempo que um jogador desconectado no LOBBY mantém a vaga. */
export const RECONNECT_GRACE_MS = 15_000;

/** Rate limit de tentativas de senha de admin, por IP. */
export const ADMIN_MAX_FAILED_ATTEMPTS = 5;
export const ADMIN_ATTEMPT_WINDOW_MS = 60_000;

/** Tentativas de login de conta: falhas por IP dentro da janela bloqueiam novas tentativas. */
export const LOGIN_MAX_FAILED_ATTEMPTS = 5;
export const LOGIN_ATTEMPT_WINDOW_MS = 15 * 60_000;
