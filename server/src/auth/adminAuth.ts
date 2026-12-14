import { createHash, timingSafeEqual } from "node:crypto";

export interface FailureRateLimiterOptions {
  /** Número de falhas dentro da janela que bloqueia o cliente. */
  maxFailures: number;
  windowMs: number;
  /** Injetável para testes. */
  now?: () => number;
}

/** Rate limit em memória por chave (aqui: IP). Janela deslizante simples. */
export class FailureRateLimiter {
  private readonly failures = new Map<string, number[]>();

  constructor(private readonly options: FailureRateLimiterOptions) {}

  private now(): number {
    return this.options.now ? this.options.now() : Date.now();
  }

  /** Timestamps de falhas ainda dentro da janela (e limpa o resto). */
  private recent(key: string): number[] {
    const cutoff = this.now() - this.options.windowMs;
    const list = (this.failures.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length > 0) this.failures.set(key, list);
    else this.failures.delete(key);
    return list;
  }

  /** 0 se a chave pode tentar; caso contrário, ms até voltar a poder tentar. */
  retryAfterMs(key: string): number {
    const list = this.recent(key);
    const { maxFailures, windowMs } = this.options;
    if (list.length < maxFailures) return 0;
    // Bloqueio termina quando a falha que faz o total cair abaixo do máximo expirar.
    const releasingFailure = list[list.length - maxFailures];
    return Math.max(0, releasingFailure + windowMs - this.now());
  }

  recordFailure(key: string): void {
    const list = this.recent(key);
    list.push(this.now());
    this.failures.set(key, list);
  }

  reset(key: string): void {
    this.failures.delete(key);
  }
}

export type AuthResult = { ok: true } | { ok: false; error: string };

const sha256 = (value: string): Buffer => createHash("sha256").update(value, "utf8").digest();

/**
 * Verifica a senha de admin. A senha esperada fica guardada só como hash SHA-256.
 * A comparação usa timingSafeEqual sobre digests de tamanho fixo (32 bytes), então
 * não vaza nem o conteúdo nem o tamanho da senha.
 */
export class AdminAuth {
  private readonly expectedDigest: Buffer;

  constructor(
    expectedPassword: string,
    private readonly limiter: FailureRateLimiter,
  ) {
    this.expectedDigest = sha256(expectedPassword);
  }

  verify(password: string, clientKey: string): AuthResult {
    const waitMs = this.limiter.retryAfterMs(clientKey);
    if (waitMs > 0) {
      return {
        ok: false,
        error: `Muitas tentativas falhas. Tente novamente em ${Math.ceil(waitMs / 1000)} s.`,
      };
    }

    if (timingSafeEqual(sha256(password), this.expectedDigest)) {
      this.limiter.reset(clientKey);
      return { ok: true };
    }

    this.limiter.recordFailure(clientKey);
    return { ok: false, error: "Senha de administrador incorreta." };
  }
}
