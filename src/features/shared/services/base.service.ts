/**
 * BaseService — abstract service class for feature domains.
 *
 * Usage:
 *   class UserService extends BaseService<User> {
 *     readonly resourcePath = "/users";
 *     readonly listSchema    = UserSchema.array();
 *     readonly itemSchema    = UserSchema;
 *
 *     getActiveUsers() {
 *       return this.getMany({ params: { active: true } });
 *     }
 *   }
 *
 *   const userService = new UserService(apiClient, {
 *     revalidate: 60,  // default revalidate seconds for GET requests
 *   });
 */

import { z, type ZodType } from "zod";

import { type ApiClient } from "@/lib/api-client";
import type {
  ApiResponse,
  CacheOptions,
  HttpMethod,
  RequestConfig,
} from "@/types";

// ─── Default request options ────────────────────────────────────────────────

export interface BaseServiceOptions {
  revalidate?: number;
  tags?: string[];
}

// ─── Pagination helpers ─────────────────────────────────────────────────────

export interface PaginatedParams {
  page?: number;
  perPage?: number;
  sort?: string;
  order?: "asc" | "desc";
}

export interface PaginatedMeta {
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginatedMeta;
}

export const PaginatedMetaSchema = z.object({
  page: z.number(),
  perPage: z.number(),
  total: z.number(),
  totalPages: z.number(),
});

// ─── CRUD list options ──────────────────────────────────────────────────────

export interface ListOptions extends CacheOptions {
  params?: Record<string, string | number | boolean | undefined | null>;
}

// ─── Abstract BaseService ────────────────────────────────────────────────────

export abstract class BaseService<T extends Record<string, unknown>> {
  protected readonly api: ApiClient;
  protected readonly defaultRevalidate?: number;
  protected readonly defaultTags?: string[];

  abstract readonly resourcePath: string;
  abstract readonly itemSchema: ZodType<T>;

  readonly listSchema?: ZodType<T[]>;
  readonly responseSchema?: ZodType<ApiResponse<T>>;

  constructor(api: ApiClient, options: BaseServiceOptions = {}) {
    this.api = api;
    this.defaultRevalidate = options.revalidate;
    this.defaultTags = options.tags;
  }

  // ── Read ────────────────────────────────────────────────────────────────

  /**
   * Fetch a single resource by ID.
   * Uses Next.js `tags` cache when provided, falling back to `revalidate`.
   */
  async getById(
    id: string | number,
    config: RequestConfig = {},
  ): Promise<T> {
    const cache = this.buildCacheConfig(config);
    const response = await this.api.get<T>(
      `${this.resourcePath}/${id}`,
      { ...config, ...cache },
    );
    return this.validateItem(response);
  }

  /**
   * Fetch a paginated list of resources.
   */
  async getMany<R = PaginatedResponse<T>>(
    config: ListOptions = {},
  ): Promise<R> {
    const cache = this.buildCacheConfig(config);
    return this.api.get<R>(this.resourcePath, {
      ...config,
      ...cache,
    } as RequestConfig);
  }

  /**
   * Convenience wrapper that returns just the `data` array from a paginated response.
   */
  async   list<R>(
    config: ListOptions = {},
  ): Promise<R> {
    const paginated = await this.getMany<
      PaginatedResponse<T>
    >(config as ListOptions);

    if (config.params?.page != null || config.params?.perPage != null) {
      return paginated as unknown as R;
    }

    return paginated.data as unknown as R;
  }

  // ── Write ───────────────────────────────────────────────────────────────

  /**
   * Create a new resource.
   */
  async create<R = T>(
    payload: unknown,
    config: RequestConfig = {},
  ): Promise<R> {
    const response = await this.api.post<T>(
      this.resourcePath,
      payload,
      config,
    );
    return this.validateItem(response) as unknown as R;
  }

  /**
   * Update an existing resource fully (PUT).
   */
  async update<R = T>(
    id: string | number,
    payload: unknown,
    config: RequestConfig = {},
  ): Promise<R> {
    const response = await this.api.put<T>(
      `${this.resourcePath}/${id}`,
      payload,
      config,
    );
    return this.validateItem(response) as unknown as R;
  }

  /**
   * Partially update a resource (PATCH).
   */
  async patch<R = T>(
    id: string | number,
    payload: unknown,
    config: RequestConfig = {},
  ): Promise<R> {
    const response = await this.api.patch<T>(
      `${this.resourcePath}/${id}`,
      payload,
      config,
    );
    return this.validateItem(response) as unknown as R;
  }

  /**
   * Delete a resource.
   */
  async delete<R = unknown>(
    id: string | number,
    config: RequestConfig = {},
  ): Promise<R> {
    return this.api.delete<R>(
      `${this.resourcePath}/${id}`,
      config,
    );
  }

  // ── Custom request helper ───────────────────────────────────────────────

  /**
   * Perform a raw typed request against any path.
   * Useful for non-CRUD operations inside a feature domain.
   */
  request<R>(
    method: HttpMethod,
    path: string,
    body?: unknown,
    config: RequestConfig = {},
  ): Promise<R> {
    return this.api.request<R>(method, path, {
      ...config,
      ...(body !== undefined
        ? { body: JSON.stringify(body) }
        : {}),
    });
  }

  // ── Validation ─────────────────────────────────────────────────────────

  protected validateItem(data: unknown): T {
    if (!this.itemSchema) {
      return data as T;
    }
    return this.itemSchema.parse(data) as T;
  }

  protected validateList(data: unknown): T[] {
    if (!this.listSchema) {
      return (data as { data?: T[] })?.data ?? (data as T[]);
    }
    return this.listSchema.parse(data) as T[];
  }

  // ── Cache config builder ────────────────────────────────────────────────

  private buildCacheConfig(
    config: RequestConfig,
  ): { revalidate?: number; tags?: string[] } {
    if (config.revalidate !== undefined && config.revalidate !== false) {
      return { revalidate: config.revalidate };
    }
    if (config.tags !== undefined) {
      return { tags: config.tags };
    }
    if (this.defaultRevalidate !== undefined) {
      return { revalidate: this.defaultRevalidate };
    }
    if (this.defaultTags !== undefined) {
      return { tags: this.defaultTags };
    }
    return {};
  }
}
