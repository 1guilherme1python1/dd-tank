import type {
  ApiErrorResponse,
  ProductId,
  AuthSessionResponse,
  BackpackResponse,
  ChestResponse,
  ForgeRequest,
  ForgeResponse,
  LeaderboardResponse,
  LoginRequest,
  MatchHistoryResponse,
  MeResponse,
  RegisterRequest,
  UpdateAvatarRequest,
  UpdateAvatarResponse,
  UpdateEquipmentRequest,
} from "@ddtank/shared";

/** Erro de uma chamada à API, com o status HTTP (401 = sessão inválida). */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      headers: { "content-type": "application/json", ...(init.headers ?? {}) },
    });
  } catch {
    throw new ApiError("Sem conexão com o servidor.", 0);
  }
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => null)) as Partial<ApiErrorResponse> | T | null;
  if (!res.ok) {
    const message = (body as Partial<ApiErrorResponse> | null)?.error ?? "Não foi possível concluir a ação.";
    throw new ApiError(message, res.status);
  }
  return body as T;
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

/** Rotas de conta, ranking e histórico. Todas lançam ApiError em falha. */
export const authApi = {
  register: (body: RegisterRequest) =>
    call<AuthSessionResponse>("/auth/register", { method: "POST", body: JSON.stringify(body) }),

  login: (body: LoginRequest) =>
    call<AuthSessionResponse>("/auth/login", { method: "POST", body: JSON.stringify(body) }),

  /** Troca o avatar da conta logada. Devolve o usuário atualizado. */
  updateAvatar: (token: string, body: UpdateAvatarRequest) =>
    call<UpdateAvatarResponse>("/auth/avatar", { method: "PATCH", headers: bearer(token), body: JSON.stringify(body) }),

  logout: (token: string) => call<void>("/auth/logout", { method: "POST", headers: bearer(token) }),

  me: (token: string) => call<MeResponse>("/auth/me", { headers: bearer(token) }),

  backpack: (token: string) => call<BackpackResponse>("/backpack", { headers: bearer(token) }),

  buy: (token: string, product: ProductId, serial: number) =>
    call<BackpackResponse>("/shop/buy", {
      method: "POST",
      headers: bearer(token),
      body: JSON.stringify({ product, serial }),
    }),
  openChest: (token: string, matchId: string) =>
    call<ChestResponse>("/backpack/chests/open", {
      method: "POST",
      headers: bearer(token),
      body: JSON.stringify({ matchId }),
    }),

  strengthen: (token: string, body: ForgeRequest) =>
    call<ForgeResponse>("/backpack/strengthen", { method: "POST", headers: bearer(token), body: JSON.stringify(body) }),
  recycle: (token: string, uid: string) =>
    call<BackpackResponse>("/backpack/recycle", {
      method: "POST",
      headers: bearer(token),
      body: JSON.stringify({ uid }),
    }),
  equipItem: (token: string, body: UpdateEquipmentRequest) =>
    call<BackpackResponse>("/backpack/equip", {
      method: "PATCH",
      headers: bearer(token),
      body: JSON.stringify(body),
    }),

  leaderboard: () => call<LeaderboardResponse>("/leaderboard"),

  history: (token?: string) =>
    call<MatchHistoryResponse>(token ? "/matches/history?mine=true" : "/matches/history", {
      headers: token ? bearer(token) : {},
    }),
};
