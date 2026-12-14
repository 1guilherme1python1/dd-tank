/** Resposta de GET /api/health. Nunca inclua segredos aqui. */
export interface HealthResponse {
  /** "degraded" (HTTP 503) quando o PostgreSQL não responde ao SELECT 1. */
  status: "ok" | "degraded";
  maxPlayers: number;
  connectedClients: number;
  /** ISO 8601 de quando este processo do servidor subiu. Diferencia instâncias antigas das novas. */
  startedAt: string;
  database: "ok" | "unavailable";
}
