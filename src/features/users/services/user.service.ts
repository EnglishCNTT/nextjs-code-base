/**
 * User Service — CRUD operations for the /users domain.
 *
 * Demonstrates BaseService inheritance with:
 *  - Typed Zod schemas
 *  - Next.js 15 cache tags
 *  - Pagination support
 *  - Domain-specific query methods
 */

import { z } from "zod";
import { getApiClient } from "@/lib/api-client";
import { BaseService } from "@/features/shared/services/base.service";
import type { ApiClient } from "@/lib/api-client";

// ─── Schemas ────────────────────────────────────────────────────────────────

export const UserSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(100),
  email: z.string().email(),
  role: z.enum(["admin", "editor", "viewer"]),
  avatarUrl: z.string().url().nullable(),
  isActive: z.boolean(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type User = z.infer<typeof UserSchema>;

// ─── Filter & Sort params ───────────────────────────────────────────────────

export interface UserListParams extends Record<string, string | number | boolean | undefined | null> {
  page?: number;
  perPage?: number;
  sort?: string;
  order?: "asc" | "desc";
  role?: User["role"];
  isActive?: boolean;
  search?: string;
}

// ─── User Service ──────────────────────────────────────────────────────────

export class UserService extends BaseService<User> {
  readonly resourcePath = "/users";
  readonly itemSchema = UserSchema;
  readonly listSchema = UserSchema.array();

  constructor(api?: ApiClient) {
    super(api ?? getApiClient(), {
      revalidate: 60,
      tags: ["users"],
    });
  }

  // ── Domain-specific queries ────────────────────────────────────────────

  /**
   * List users with optional filters.
   * Revalidated every 60 seconds (inherited from constructor).
   */
  listUsers<R = User[]>(
    params?: UserListParams,
  ): Promise<R> {
    return this.list<R>({ params });
  }

  /**
   * Active users only — short TTL for freshness.
   */
  getActiveUsers<R = User[]>(
    params?: Omit<UserListParams, "isActive">,
  ): Promise<R> {
    return this.list<R>({
      params: { ...params, isActive: true },
      revalidate: 30,
      tags: ["users", "users:active"],
    });
  }

  /**
   * Single user — cached with tag so it can be revalidated via revalidateTag().
   */
  getUserById(id: string): Promise<User> {
    return this.getById(id, {
      tags: [`users:${id}`],
    });
  }

  // ── Write operations ────────────────────────────────────────────────────

  createUser<R = User>(
    payload: Omit<User, "id" | "createdAt" | "updatedAt">,
  ): Promise<R> {
    return this.create<R>(payload);
  }

  updateUser<R = User>(
    id: string,
    payload: Partial<Omit<User, "id" | "createdAt" | "updatedAt">>,
  ): Promise<R> {
    return this.patch<R>(id, payload);
  }

  deactivateUser(id: string): Promise<User> {
    return this.patch<User>(id, { isActive: false });
  }

  deleteUser(id: string): Promise<void> {
    return this.delete<void>(id);
  }

  // ── Bulk operations ────────────────────────────────────────────────────

  async deactivateBulk(ids: string[]): Promise<{ deactivated: number }> {
    return this.request<{ deactivated: number }>(
      "POST",
      `${this.resourcePath}/bulk/deactivate`,
      { ids },
    );
  }
}

// ─── Singleton ─────────────────────────────────────────────────────────────

let userServiceInstance: UserService | null = null;

export const getUserService = (): UserService => {
  if (!userServiceInstance) {
    userServiceInstance = new UserService();
  }
  return userServiceInstance;
};
