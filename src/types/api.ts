// ─── Core Response / Error ──────────────────────────────────────────────────

export interface ApiError {
  message: string;
  code?: string;
  status: number;
  details?: unknown;
}

export interface ApiResponse<T> {
  data: T;
  message?: string;
  status: number;
}

// ─── Next.js 15 Cache / Revalidation ──────────────────────────────────────

export interface CacheOptions {
  revalidate?: number | false;
  tags?: string[];
}

// ─── HTTP Methods ───────────────────────────────────────────────────────────

export type HttpMethod =
  | "GET"
  | "POST"
  | "PUT"
  | "PATCH"
  | "DELETE"
  | "HEAD"
  | "OPTIONS";

export interface RequestConfig
  extends RequestInit,
    CacheOptions {
  params?: Record<string, string | number | boolean | undefined | null>;
  timeout?: number;
  baseUrl?: string;
}

// ─── Token Refresh ──────────────────────────────────────────────────────────

export type RefreshTokenResult =
  | { ok: true; accessToken: string }
  | { ok: false; error: ApiError };

// ─── Client Configuration ───────────────────────────────────────────────────

export interface ApiClientConfig {
  baseUrl: string;
  defaultHeaders?: Record<string, string>;
  refreshEndpoint?: string;
  refreshMethod?: HttpMethod;
  getAccessToken?: () => string | null;
  getRefreshToken?: () => string | null;
  onRefreshSuccess?: (accessToken: string) => void;
  onRefreshFailure?: (error: ApiError) => void;
  onUnauthorized?: (error: ApiError) => void;
  storage?: TokenStorage;
}

export interface TokenStorage {
  getAccessToken: () => string | null;
  getRefreshToken: () => string | null;
  setTokens: (accessToken: string, refreshToken: string) => void;
  clearTokens: () => void;
}

export const defaultTokenStorage: TokenStorage = {
  getAccessToken: () => null,
  getRefreshToken: () => null,
  setTokens: () => {},
  clearTokens: () => {},
};

// ─── Internal ───────────────────────────────────────────────────────────────

export interface PendingRequest {
  resolve: (token: string) => void;
  reject: (error: ApiError) => void;
}

// ─── Zod Schemas (optional, opt-in via validate option) ─────────────────────

export interface ZodValidation<T> {
  parse: (data: unknown) => T;
  safeParse?: (data: unknown) => { success: true; data: T } | { success: false; error: unknown };
}
