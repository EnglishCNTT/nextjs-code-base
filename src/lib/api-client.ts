/**
 * API Client — a typed, Next.js 15-ready fetch wrapper.
 *
 * Design goals:
 *  - Native `fetch` only (no Axios), leveraging Next.js cache/revalidation.
 *  - Full TypeScript generics — no `any`.
 *  - Singleton default instance with factory for custom instances.
 *  - Request interceptor → auth headers, Response interceptor → 401 refresh queue.
 *  - Zod validation layer (optional, opt-in per-request).
 *  - AbortController timeout per-request.
 */

import type {
  ApiClientConfig,
  ApiError,
  CacheOptions,
  HttpMethod,
  PendingRequest,
  RefreshTokenResult,
  RequestConfig,
  ZodValidation,
} from "@/types/api";

// ─── Error Factory ──────────────────────────────────────────────────────────

const toApiError = (
  response: Response,
  body: unknown,
): ApiError => {
  const raw = body as Record<string, unknown>;
  return {
    message:
      typeof raw?.message === "string"
        ? raw.message
        : response.statusText || `HTTP ${response.status}`,
    code: typeof raw?.code === "string" ? raw.code : undefined,
    status: response.status,
    details: raw?.details ?? raw,
  };
};

// ─── Token Refresh Queue ───────────────────────────────────────────────────

class RefreshQueue {
  private refreshing = false;
  private pending: PendingRequest[] = [];

  async withRefresh(
    doRefresh: () => Promise<RefreshTokenResult>,
  ): Promise<string> {
    if (this.pending.length > 0) {
      return new Promise<string>((resolve, reject) => {
        this.pending.push({ resolve, reject });
      });
    }

    this.refreshing = true;

    try {
      const result = await doRefresh();

      if (result.ok) {
        const token = result.accessToken;
        this.pending.forEach((p) => p.resolve(token));
        return token;
      }

      this.pending.forEach((p) => p.reject(result.error));
      return Promise.reject(result.error);
    } finally {
      this.pending = [];
      this.refreshing = false;
    }
  }

  get isRefreshing(): boolean {
    return this.refreshing;
  }
}

// ─── API Client ─────────────────────────────────────────────────────────────

export class ApiClient {
  private readonly baseUrl: string;
  private readonly defaultHeaders: Record<string, string>;
  private readonly storage: NonNullable<ApiClientConfig["storage"]>;
  private readonly onRefreshSuccess?: (
    token: string,
  ) => void;
  private readonly onRefreshFailure?: (
    error: ApiError,
  ) => void;
  private readonly onUnauthorized?: (
    error: ApiError,
  ) => void;
  private readonly refreshQueue = new RefreshQueue();
  private readonly refreshEndpoint: string;
  private readonly refreshMethod: HttpMethod;

  constructor(config: ApiClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, "");
    this.refreshEndpoint =
      config.refreshEndpoint ?? "/auth/refresh";
    this.refreshMethod =
      config.refreshMethod ?? "POST";

    this.defaultHeaders = {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...config.defaultHeaders,
    } as Record<string, string>;

    this.storage = config.storage ?? {
      getAccessToken: config.getAccessToken ?? (() => null),
      getRefreshToken: config.getRefreshToken ?? (() => null),
      setTokens: () => {},
      clearTokens: () => {},
    };

    this.onRefreshSuccess = config.onRefreshSuccess;
    this.onRefreshFailure = config.onRefreshFailure;
    this.onUnauthorized = config.onUnauthorized;
  }

  // ── Public request API ──────────────────────────────────────────────────

  async get<T>(
    url: string,
    config?: RequestConfig,
  ): Promise<T> {
    return this.request<T>("GET", url, { ...config, method: "GET" });
  }

  async post<T>(
    url: string,
    body?: unknown,
    config?: RequestConfig,
  ): Promise<T> {
    return this.request<T>("POST", url, {
      ...config,
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  async put<T>(
    url: string,
    body?: unknown,
    config?: RequestConfig,
  ): Promise<T> {
    return this.request<T>("PUT", url, {
      ...config,
      method: "PUT",
      body: JSON.stringify(body),
    });
  }

  async patch<T>(
    url: string,
    body?: unknown,
    config?: RequestConfig,
  ): Promise<T> {
    return this.request<T>("PATCH", url, {
      ...config,
      method: "PATCH",
      body: JSON.stringify(body),
    });
  }

  async delete<T>(
    url: string,
    config?: RequestConfig,
  ): Promise<T> {
    return this.request<T>("DELETE", url, {
      ...config,
      method: "DELETE",
    });
  }

  // ── Core request ────────────────────────────────────────────────────────

  async request<T>(
    method: HttpMethod,
    url: string,
    config: RequestConfig = {},
  ): Promise<T> {
    const {
      params,
      timeout = 10_000,
      baseUrl,
      headers,
      ...fetchOptions
    } = config;

    const endpoint = baseUrl
      ? baseUrl.replace(/\/$/, "") + url
      : this.baseUrl + url;

    const finalUrl = this.buildUrl(endpoint, params);

    // ── Abort controller for timeout ─────────────────────────────────────
    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      timeout,
    );

    try {
      // ── Request interceptor: attach auth ──────────────────────────────
      const authToken = this.storage.getAccessToken();
      const requestHeaders = this.buildHeaders(
        this.defaultHeaders,
        headers as Record<string, string>,
      );

      if (authToken) {
        requestHeaders["Authorization"] = `Bearer ${authToken}`;
      }

      // ── Build Next.js cache headers from config ─────────────────────
      if (fetchOptions.revalidate !== undefined && fetchOptions.revalidate !== false) {
        (fetchOptions as RequestInit & CacheOptions).cache =
          "force-cache";
        (fetchOptions as RequestInit & CacheOptions).next = {
          ...(fetchOptions as RequestInit & CacheOptions).next ?? {},
          revalidate: fetchOptions.revalidate,
          ...(fetchOptions.tags
            ? { tags: fetchOptions.tags }
            : {}),
        };
      }

      const response = await fetch(finalUrl, {
        ...fetchOptions,
        signal: controller.signal,
        headers: requestHeaders,
      } as RequestInit);

      clearTimeout(timeoutId);

      // ── Response interceptor: handle errors ─────────────────────────
      return await this.handleResponse(response, method, url, config);
    } catch (err) {
      clearTimeout(timeoutId);

      if (err instanceof Error && err.name === "AbortError") {
        const timeoutError: ApiError = {
          message: `Request timed out after ${timeout}ms`,
          code: "REQUEST_TIMEOUT",
          status: 0,
        };
        throw timeoutError;
      }
      throw err;
    }
  }

  // ── Zod validation helper ───────────────────────────────────────────────

  async requestWithValidation<T>(
    method: HttpMethod,
    url: string,
    schema: ZodValidation<T>,
    config?: RequestConfig,
  ): Promise<T> {
    const data = await this.request<T>(method, url, config);

    if (schema.safeParse) {
      const result = schema.safeParse(data);
      if (!result.success) {
        const validationError: ApiError = {
          message: "Response validation failed",
          code: "VALIDATION_ERROR",
          status: 422,
          details: result.error,
        };
        throw validationError;
      }
      return result.data;
    }

    return schema.parse(data);
  }

  // ── Token management ────────────────────────────────────────────────────

  setTokens(accessToken: string, refreshToken: string): void {
    this.storage.setTokens(accessToken, refreshToken);
  }

  clearTokens(): void {
    this.storage.clearTokens();
  }

  // ── Factory: clone with overrides ──────────────────────────────────────

  extend(overrides: Partial<ApiClientConfig>): ApiClient {
    return new ApiClient({
      baseUrl: this.baseUrl,
      ...overrides,
    } as ApiClientConfig);
  }

  // ── Private helpers ─────────────────────────────────────────────────────

  private buildHeaders(
    ...sources: (Record<string, string> | undefined)[]
  ): Record<string, string> {
    const result: Record<string, string> = {};
    for (const source of sources) {
      if (!source) continue;
      for (const [key, value] of Object.entries(source)) {
        result[key] = value;
      }
    }
    return result;
  }

  private buildUrl(
    endpoint: string,
    params?: Record<string, string | number | boolean | undefined | null>,
  ): string {
    if (!params) return endpoint;

    const searchParams = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value != null) {
        searchParams.set(key, String(value));
      }
    }

    const qs = searchParams.toString();
    return qs ? `${endpoint}?${qs}` : endpoint;
  }

  private async handleResponse<T>(
    response: Response,
    method: HttpMethod,
    originalUrl: string,
    config: RequestConfig,
  ): Promise<T> {
    const body = await this.parseBody(response);

    // ── 2xx ─────────────────────────────────────────────────────────────
    if (response.ok) {
      return body as T;
    }

    // ── 401 Unauthorized → token refresh ───────────────────────────────
    if (response.status === 401) {
      return this.handleUnauthorized(
        response,
        body,
        method,
        originalUrl,
        config,
      );
    }

    // ── 4xx / 5xx → centralized error ─────────────────────────────────
    throw toApiError(response, body);
  }

  private async handleUnauthorized<T>(
    response: Response,
    body: unknown,
    method: HttpMethod,
    originalUrl: string,
    config: RequestConfig,
  ): Promise<T> {
    const apiError = toApiError(response, body);
    this.onUnauthorized?.(apiError);

    // Refresh is only attempted on non-refresh endpoints
    // and only when a refresh token is available.
    const isRefreshEndpoint = originalUrl.includes(
      this.refreshEndpoint,
    );

    if (isRefreshEndpoint || !this.storage.getRefreshToken()) {
      this.onRefreshFailure?.(apiError);
      this.clearTokens();
      throw apiError;
    }

    // ── Refresh queue: deduplicate concurrent 401s ────────────────────
    if (this.refreshQueue.isRefreshing) {
      try {
        const token = await this.refreshQueue.withRefresh(
          () => this.refreshTokens(),
        );
        return this.request<T>(method, originalUrl, {
          ...config,
          headers: {
            ...(config.headers as Record<string, string>),
            Authorization: `Bearer ${token}`,
          },
        });
      } catch {
        throw apiError;
      }
    }

    try {
      const result = await this.refreshTokens();

      if (result.ok) {
        this.onRefreshSuccess?.(result.accessToken);
        return this.request<T>(method, originalUrl, config);
      }

      this.onRefreshFailure?.(result.error);
      this.clearTokens();
      throw result.error;
    } catch (err) {
      if ((err as ApiError).status === 401) {
        this.clearTokens();
      }
      throw err;
    }
  }

  private async refreshTokens(): Promise<RefreshTokenResult> {
    try {
      const refreshToken = this.storage.getRefreshToken();
      if (!refreshToken) {
        return {
          ok: false as const,
          error: {
            message: "No refresh token available",
            code: "NO_REFRESH_TOKEN",
            status: 401,
          },
        };
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(
        () => controller.abort(),
        10_000,
      );

      const response = await fetch(
        `${this.baseUrl}${this.refreshEndpoint}`,
        {
          method: this.refreshMethod,
          signal: controller.signal,
          headers: {
            ...this.defaultHeaders,
            Authorization: `Bearer ${refreshToken}`,
          },
          credentials: "include",
        },
      );

      clearTimeout(timeoutId);

      if (!response.ok) {
        const body = await this.parseBody(response);
        return {
          ok: false as const,
          error: toApiError(response, body),
        };
      }

      const data = (await this.parseBody(
        response,
      )) as Record<string, unknown>;

      const newAccessToken = String(
        data?.accessToken ?? data?.access_token ?? "",
      );
      const newRefreshToken = String(
        data?.refreshToken ?? data?.refresh_token ?? "",
      );

      if (!newAccessToken) {
        return {
          ok: false as const,
          error: {
            message: "Refresh response missing access token",
            code: "INVALID_REFRESH_RESPONSE",
            status: 401,
          },
        };
      }

      this.setTokens(newAccessToken, newRefreshToken || refreshToken);

      return { ok: true as const, accessToken: newAccessToken };
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return {
          ok: false as const,
          error: {
            message: "Token refresh timed out",
            code: "REFRESH_TIMEOUT",
            status: 401,
          },
        };
      }
      return {
        ok: false as const,
        error: {
          message:
            err instanceof Error ? err.message : "Token refresh failed",
          code: "REFRESH_FAILED",
          status: 401,
        },
      };
    }
  }

  private async parseBody(
    response: Response,
  ): Promise<unknown> {
    const contentType = response.headers.get("content-type") ?? "";

    if (contentType.includes("application/json")) {
      const text = await response.text();
      return text ? JSON.parse(text) : null;
    }

    if (contentType.includes("text/")) {
      return await response.text();
    }

    return await response.blob();
  }
}

// ─── Singleton Default Instance ────────────────────────────────────────────

let defaultClientInstance: ApiClient | null = null;

/**
 * Initialize (or re-initialize) the default singleton client.
 * Call this once in your app bootstrap (e.g. a lib function called from layout.tsx).
 */
export const initApiClient = (config: ApiClientConfig): ApiClient => {
  defaultClientInstance = new ApiClient(config);
  return defaultClientInstance;
};

/**
 * Access the singleton client. Throws if not yet initialized.
 */
export const getApiClient = (): ApiClient => {
  if (!defaultClientInstance) {
    throw new Error(
      "[ApiClient] Default client not initialized. Call initApiClient() first.",
    );
  }
  return defaultClientInstance;
};

/**
 * Factory: create a new independent ApiClient instance.
 * Use for domain-specific clients with different base URLs or configs.
 */
export const createApiClient = (config: ApiClientConfig): ApiClient => {
  return new ApiClient(config);
};
