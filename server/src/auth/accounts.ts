import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import {
  AVATAR_IDS,
  DEFAULT_AVATAR_ID,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  SESSION_TTL_DAYS,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  USERNAME_PATTERN,
  START_LEVEL,
  isAvatarId,
  type AuthSessionResponse,
  type AuthUser,
  type AvatarId,
} from "@ddtank/shared";
import type { AppRepository } from "../db/types.js";
import { UsernameTakenError } from "../db/types.js";
import { validateNickname } from "../room/validation.js";
import { FailureRateLimiter } from "./rateLimiter.js";

const scryptAsync = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;

const SCRYPT_KEYLEN = 64;
const SALT_BYTES = 16;
const SESSION_TTL_MS = SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;

export const sha256Hex = (value: string): string => createHash("sha256").update(value, "utf8").digest("hex");

// ---------------------------------------------------------------------------
// Senha: scrypt + salt aleatório. Formato guardado: scrypt$<salt hex>$<hash hex>.
// ---------------------------------------------------------------------------

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

/** Compara com timingSafeEqual. Formato inválido vira falso, sem lançar. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = Buffer.from(parts[1]!, "hex");
  const expected = Buffer.from(parts[2]!, "hex");
  if (salt.length !== SALT_BYTES || expected.length !== SCRYPT_KEYLEN) return false;
  const actual = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  return timingSafeEqual(actual, expected);
}

// ---------------------------------------------------------------------------
// Validação de cadastro
// ---------------------------------------------------------------------------

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

/** Login: 3 a 16 caracteres de [a-zA-Z0-9._-]. Devolve em minúsculo (chave única). */
export function validateUsername(raw: unknown): Validation<string> {
  if (typeof raw !== "string") return { ok: false, error: "Informe o usuário." };
  const value = raw.trim();
  if (value.length < USERNAME_MIN_LENGTH || value.length > USERNAME_MAX_LENGTH) {
    return { ok: false, error: `O usuário deve ter entre ${USERNAME_MIN_LENGTH} e ${USERNAME_MAX_LENGTH} caracteres.` };
  }
  if (!USERNAME_PATTERN.test(value)) {
    return { ok: false, error: "O usuário aceita apenas letras, números, '.', '_' e '-'." };
  }
  return { ok: true, value: value.toLowerCase() };
}

/** Apelido no jogo: as mesmas regras do apelido antigo (2 a 16 caracteres). */
export function validateDisplayName(raw: unknown): Validation<string> {
  return validateNickname(raw);
}

export function validatePassword(raw: unknown): Validation<string> {
  if (typeof raw !== "string") return { ok: false, error: "Informe a senha." };
  const length = [...raw].length;
  if (length < PASSWORD_MIN_LENGTH) {
    return { ok: false, error: `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.` };
  }
  if (length > PASSWORD_MAX_LENGTH) {
    return { ok: false, error: `A senha deve ter no máximo ${PASSWORD_MAX_LENGTH} caracteres.` };
  }
  return { ok: true, value: raw };
}

// ---------------------------------------------------------------------------
// Serviço de contas
// ---------------------------------------------------------------------------

/** Avatar informado: ausente vira o padrão; presente tem que estar em AVATAR_IDS. */
export function validateAvatar(raw: unknown): Validation<AvatarId> {
  if (raw === undefined || raw === null) return { ok: true, value: DEFAULT_AVATAR_ID };
  if (!isAvatarId(raw)) return { ok: false, error: `Avatar inválido. Escolha um de: ${AVATAR_IDS.join(", ")}.` };
  return { ok: true, value: raw };
}

export type AccountResult<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

export interface AccountServiceOptions {
  repo: AppRepository;
  /** Limite de tentativas de login falhas por IP. */
  loginLimiter: FailureRateLimiter;
  now?: () => Date;
}

export class AccountService {
  private readonly repo: AppRepository;
  private readonly loginLimiter: FailureRateLimiter;
  private readonly now: () => Date;
  /** Hash de referência: login de usuário inexistente gasta o mesmo tempo de um login real. */
  private readonly dummyHash: Promise<string>;

  constructor(options: AccountServiceOptions) {
    this.repo = options.repo;
    this.loginLimiter = options.loginLimiter;
    this.now = options.now ?? (() => new Date());
    this.dummyHash = hashPassword(randomUUID());
  }

  private async openSession(userId: string): Promise<AuthSessionResponse | null> {
    const token = randomBytes(32).toString("base64url");
    const createdAt = this.now();
    await this.repo.createSession({
      tokenHash: sha256Hex(token),
      userId,
      createdAt,
      expiresAt: new Date(createdAt.getTime() + SESSION_TTL_MS),
    });
    const user = await this.repo.findUserById(userId);
    return user ? { token, user } : null;
  }

  async register(input: Record<string, unknown>): Promise<AccountResult<AuthSessionResponse>> {
    const username = validateUsername(input.username);
    if (!username.ok) return { ok: false, status: 400, error: username.error };
    const displayName = validateDisplayName(input.displayName);
    if (!displayName.ok) return { ok: false, status: 400, error: displayName.error };
    const password = validatePassword(input.password);
    if (!password.ok) return { ok: false, status: 400, error: password.error };
    // Confirmação é opcional na API, mas quando vem tem que bater exatamente com a senha.
    if (input.confirmPassword !== undefined && input.confirmPassword !== input.password) {
      return { ok: false, status: 400, error: "As senhas não coincidem." };
    }
    const avatar = validateAvatar(input.avatarId);
    if (!avatar.ok) return { ok: false, status: 400, error: avatar.error };

    if (await this.repo.findUserByUsername(username.value)) {
      return { ok: false, status: 409, error: "Este usuário já existe. Escolha outro." };
    }

    const user = {
      id: randomUUID(),
      username: username.value,
      displayName: displayName.value,
      avatarId: avatar.value,
      passwordHash: await hashPassword(password.value),
      createdAt: this.now().toISOString(),
      xp: 0,
      level: START_LEVEL,
    };
    try {
      await this.repo.createUser(user);
    } catch (err) {
      if (err instanceof UsernameTakenError) {
        return { ok: false, status: 409, error: "Este usuário já existe. Escolha outro." };
      }
      throw err;
    }

    const session = await this.openSession(user.id);
    if (!session) throw new Error("Usuário recém-criado não encontrado.");
    return { ok: true, value: session };
  }

  async login(input: Record<string, unknown>, clientKey: string): Promise<AccountResult<AuthSessionResponse>> {
    const waitMs = this.loginLimiter.retryAfterMs(clientKey);
    if (waitMs > 0) {
      return {
        ok: false,
        status: 429,
        error: `Muitas tentativas falhas. Tente novamente em ${Math.ceil(waitMs / 1000)} s.`,
      };
    }

    const username = typeof input.username === "string" ? input.username.trim().toLowerCase() : "";
    const password = typeof input.password === "string" ? input.password : "";
    const record = username ? await this.repo.findUserByUsername(username) : null;
    let matches = false;
    if (record) {
      matches = await verifyPassword(password, record.passwordHash);
    } else {
      // Usuário inexistente gasta o mesmo tempo de um login real (não revela quais contas existem).
      await verifyPassword(password, await this.dummyHash);
    }

    if (!record || !matches) {
      this.loginLimiter.recordFailure(clientKey);
      return { ok: false, status: 401, error: "Usuário ou senha inválidos." };
    }

    this.loginLimiter.reset(clientKey);
    const session = await this.openSession(record.id);
    if (!session) throw new Error("Usuário do login não encontrado.");
    return { ok: true, value: session };
  }

  /** Troca o avatar da conta dona do token. Devolve o usuário já atualizado. */
  async setAvatar(token: string | null | undefined, input: Record<string, unknown>): Promise<AccountResult<AuthUser>> {
    const user = await this.authenticate(token);
    if (!user) return { ok: false, status: 401, error: "Sessão inválida ou expirada. Entre novamente." };
    const avatar = validateAvatar(input.avatarId);
    if (!avatar.ok || input.avatarId === undefined || input.avatarId === null) {
      return { ok: false, status: 400, error: avatar.ok ? "Escolha um avatar." : avatar.error };
    }
    await this.repo.updateUserAvatar(user.id, avatar.value);
    const updated = await this.repo.findUserById(user.id);
    if (!updated) throw new Error("Usuário do avatar não encontrado.");
    return { ok: true, value: updated };
  }

  async logout(token: string): Promise<void> {
    await this.repo.deleteSession(sha256Hex(token));
  }

  /** Usuário dono do token, se a sessão existir e não tiver expirado. */
  async authenticate(token: string | null | undefined): Promise<AuthUser | null> {
    if (!token) return null;
    return this.repo.findSessionUser(sha256Hex(token), this.now());
  }
}
