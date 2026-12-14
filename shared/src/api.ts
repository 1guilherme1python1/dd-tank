/** Resposta de GET /api/health. Nunca inclua segredos aqui. */
export interface HealthResponse {
  status: "ok";
  maxPlayers: number;
  connectedClients: number;
}
