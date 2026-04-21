/**
 * Auth Service — domain-specific auth operations backed by the ApiClient.
 *
 * Features:
 *  - Sign in / sign up / sign out
 *  - Token refresh
 *  - Cookie-based session management (Next.js server-safe)
 */

import { z } from "zod";
import { getApiClient } from "@/lib/api-client";
import type { ApiClient } from "@/lib/api-client";
import type { ApiError, RefreshTokenResult } from "@/types";

// ─── Schemas ────────────────────────────────────────────────────────────────

export const SignInSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export const SignUpSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

export const RefreshSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string().optional(),
});

export const UserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().email(),
  role: z.enum(["admin", "user", "guest"]),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type SignInPayload = z.infer<typeof SignInSchema>;
export type SignUpPayload = z.infer<typeof SignUpSchema>;
export type AuthTokens = z.infer<typeof RefreshSchema>;
export type AuthUser = z.infer<typeof UserSchema>;

// ─── Auth Service ───────────────────────────────────────────────────────────

export class AuthService {
  private readonly api: ApiClient;

  constructor(api?: ApiClient) {
    this.api = api ?? getApiClient();
  }

  async signIn(
    credentials: SignInPayload,
  ): Promise<{ user: AuthUser; tokens: AuthTokens }> {
    const result = SignInSchema.safeParse(credentials);
    if (!result.success) {
      throw this.buildValidationError(result.error);
    }

    const response = await this.api.post<{
      user: AuthUser;
      tokens: AuthTokens;
    }>("/auth/sign-in", credentials);

    const { user, tokens } = response;

    if (tokens.accessToken && tokens.refreshToken) {
      this.api.setTokens(tokens.accessToken, tokens.refreshToken);
    }

    return { user, tokens };
  }

  async signUp(
    payload: SignUpPayload,
  ): Promise<{ user: AuthUser; tokens: AuthTokens }> {
    const validated = SignUpSchema.parse(payload);

    const response = await this.api.post<{
      user: AuthUser;
      tokens: AuthTokens;
    }>("/auth/sign-up", validated);

    const { user, tokens } = response;

    if (tokens.accessToken && tokens.refreshToken) {
      this.api.setTokens(tokens.accessToken, tokens.refreshToken);
    }

    return { user, tokens };
  }

  async signOut(): Promise<void> {
    try {
      await this.api.post("/auth/sign-out");
    } finally {
      this.api.clearTokens();
    }
  }

  async refreshSession(): Promise<RefreshTokenResult> {
    return this.api.request<RefreshTokenResult>(
      "POST",
      "/auth/refresh",
    );
  }

  async getCurrentUser(): Promise<AuthUser> {
    return this.api.get<AuthUser>("/auth/me");
  }

  private buildValidationError(error: unknown): ApiError {
    return {
      message: "Validation failed",
      code: "VALIDATION_ERROR",
      status: 422,
      details: error,
    };
  }
}

// ─── Singleton ───────────────────────────────────────────────────────────────

let authServiceInstance: AuthService | null = null;

export const getAuthService = (): AuthService => {
  if (!authServiceInstance) {
    authServiceInstance = new AuthService();
  }
  return authServiceInstance;
};
