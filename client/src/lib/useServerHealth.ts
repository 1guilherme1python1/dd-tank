import { useEffect, useState } from "react";
import { HEALTH_PATH, type HealthResponse } from "@ddtank/shared";

const HEALTH_POLL_MS = 5000;

/** Consulta GET /api/health periodicamente (rodapé informativo). */
export function useServerHealth() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const res = await fetch(HEALTH_PATH);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as HealthResponse;
        if (active) {
          setHealth(body);
          setError(null);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "erro desconhecido");
      }
    };
    void refresh();
    const id = window.setInterval(() => void refresh(), HEALTH_POLL_MS);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, []);

  return { health, error };
}
